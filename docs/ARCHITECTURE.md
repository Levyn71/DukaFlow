# Architecture

## Shape

DukaFlow is a **modular monolith** with three deployable pieces:

```
Browser ──▶ Nginx (SPA + /api reverse proxy) ──▶ Express API ──▶ PostgreSQL 19
```

- **Frontend** — React SPA built by Vite. In development, Vite proxies `/api` to the backend; in
  Docker, Nginx serves the built assets and proxies `/api`. In both cases the browser sees a single
  origin, so the HttpOnly session cookie works without cross-site configuration.
- **Backend** — Express 5, organised by module (auth, products, categories, inventory, dashboard,
  alerts, reports, users). Routes → controllers → services; services own the business rules.
- **Database** — PostgreSQL, accessed through Prisma 7 with the `pg` driver adapter. Schema changes
  are migrations; business-critical invariants are also enforced by SQL CHECK constraints.

## Backend layers

| Layer | Responsibility |
| --- | --- |
| `routes/` | Path, HTTP method, middleware chain (auth, role, validation) |
| `controllers/` | Read validated input from `res.locals`, call a service, send the envelope |
| `services/` | Business rules and database access (Prisma) |
| `validators/` | Zod schemas — the server is the source of truth |
| `middleware/` | Auth/RBAC, validation, origin check, rate limits, error handling, 404 |
| `utils/` | JWT/cookies, pagination, serialisers, CSV, typed errors |

**Why no separate repository layer?** For four entities in a monolith, a repository layer would add
indirection without improving testability (services are integration-tested through HTTP). If the
data access grew more complex or multiple stores appeared, splitting queries into repositories would
be the next refactor. This trade-off is deliberate, not an oversight.

## Request lifecycle (write example: stock-out)

1. `verifyRequestOrigin` rejects writes whose `Origin` is not the configured frontend URL.
2. `requireAuth` verifies the JWT from the `dukaflow_session` cookie (or a Bearer token) and loads
   the user; deactivated accounts are rejected immediately, not when the token expires.
3. `validateBody(stockOutSchema)` parses and normalises the input.
4. `inventoryService.recordStockOut` opens a **Serializable** transaction:
   reads the product, rejects archived products, compares quantity, performs a guarded
   `updateMany` (`quantity >= requested`), then inserts the movement with previous/new quantities.
5. The controller returns `201` with the serialised movement.
6. Any failure rolls the transaction back — stock and history can never disagree.

Concurrent stock-outs on the same product produce a serialisation failure in one transaction; the
service retries up to three times and then returns `409 CONCURRENT_UPDATE` or
`409 INSUFFICIENT_STOCK`, depending on the fresh data.

## Authentication and authorization

- Passwords hashed with bcrypt (cost 12); the hash never leaves the database.
- Login returns a JWT signed HS256 with issuer/audience claims, valid 8 hours by default, stored in
  an **HttpOnly, SameSite=Lax** cookie (`Secure` when `COOKIE_SECURE=true`).
- The same generic message is returned for unknown email and wrong password, so accounts cannot be
  enumerated.
- Role checks live in `requireRole('ADMIN')` on the router. Staff requests to administrative
  endpoints fail with `403` even if the UI is bypassed.
- CSRF: SameSite=Lax cookie plus an Origin allow-list on mutating requests.

## Frontend layers

| Folder | Responsibility |
| --- | --- |
| `pages/` | One component per route, composed from shared UI |
| `components/ui/` | shadcn/ui primitives (generated, project-owned source) |
| `components/common/` | QueryBoundary, EmptyState, badges, dialogs, pagination, stat cards |
| `components/layout/` | Sidebar, top bar, shell, route guards |
| `services/` | Typed API functions, one module per resource |
| `schemas/` | Zod schemas for form validation (mirrors the API, not a security boundary) |
| `contexts/` | Auth context (session query + login/logout mutations) |
| `lib/api.ts` | Single fetch wrapper: credentials, envelope parsing, ApiError, CSV download |

**Data flow** — TanStack Query owns server state. Query keys are resource-oriented
(`['products', filters]`, `['dashboard','overview']`), and every mutation invalidates the affected
keys so the dashboard, lists and alert badges stay consistent without manual refreshes.

**Design system** — Tailwind v4 CSS-first tokens (deep navy primary `oklch(0.208 0.042 265.755)`,
emerald accent `oklch(0.696 0.17 162.48)`), Inter self-hosted via `@fontsource-variable/inter`.
Layout is a fixed navy sidebar (collapsible into a sheet on mobile), sticky top bar with breadcrumbs,
search, alert notifications and account menu. Tables scroll horizontally on small screens.

## Cross-cutting concerns

- **Validation** — Zod at the HTTP boundary; database CHECK constraints as the last line of defence.
- **Errors** — one envelope, stable codes, no stack traces or database details in responses; full
  detail only in structured logs.
- **Logging** — Pino with redaction of cookies, authorization headers and password fields.
- **Health** — `GET /api/health` reports process uptime and a sanitised database probe
  (`up`/`down` plus a coarse reason such as `authentication failed`), used by Docker health checks.
- **Configuration** — `src/config/env.ts` validates every variable at boot and fails fast on a weak
  or missing `JWT_SECRET`.

## Scaling notes (why this is enough for an MVP)

The API is stateless (the session lives in the JWT), so it can be replicated behind a load balancer.
PostgreSQL is the only stateful component. Nothing here requires Redis, queues or microservices at
the target scale; those would add operational cost without solving a current problem.
