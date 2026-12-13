# API Documentation

Base URL: `/api` (development: `http://localhost:5050/api`; Docker: same origin through Nginx).
All requests and responses are JSON unless noted. Authentication uses the `dukaflow_session`
HttpOnly cookie set by `POST /auth/login`. Bearer tokens are also accepted for API clients.

## Response envelope

Success:

```json
{
  "data": [{ "id": "…", "name": "Sugar 2kg" }],
  "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 }
}
```

`meta` only appears on paginated collections. Errors:

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Only 3 pcs available; 4 requested.",
    "details": { "available": 3, "requested": 4 }
  }
}
```

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Zod validation failed (details list field paths) |
| `UNAUTHORIZED` | 401 | Missing/expired session, wrong credentials, inactive account |
| `FORBIDDEN` | 403 | Role not permitted |
| `CSRF_REJECTED` | 403 | Origin not in the allow-list |
| `NOT_FOUND` | 404 | Resource or route does not exist |
| `DUPLICATE_SKU` / `CATEGORY_EXISTS` / `EMAIL_IN_USE` | 409 | Natural-key conflict |
| `CATEGORY_IN_USE` | 409 | Category still has products |
| `INSUFFICIENT_STOCK` | 409 | Stock-out exceeds available quantity |
| `PRODUCT_ARCHIVED` | 409 | Movements blocked for archived product |
| `CONCURRENT_UPDATE` | 409 | Transaction retried and still conflicted |
| `LAST_ADMIN` | 409 | Operation would leave no active administrator |
| `INVALID_OPERATION` | 400 | Business rule (e.g. changing your own role) |
| `ADJUSTMENT_NO_CHANGE` | 400 | Counted quantity equals recorded stock |
| `RATE_LIMITED` | 429 | Too many requests |
| `DATABASE_UNAVAILABLE` | 503 | Database unreachable or credentials rejected |
| `INTERNAL_ERROR` | 500 | Unexpected failure (details are logged, not returned) |

## Authentication

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/login` | public (rate limited) | `{ email, password }` → sets cookie, returns user |
| POST | `/auth/logout` | public | Clears the session cookie (204) |
| GET | `/auth/me` | authenticated | Current user |

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "admin@dukaflow.local", "password": "…" }
```

```json
{ "data": { "user": { "id": "…", "name": "Grace Wanjiku", "email": "admin@dukaflow.local", "role": "ADMIN", "isActive": true, "createdAt": "…", "updatedAt": "…" } } }
```

## Products

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/products` | authenticated | List with `page`, `pageSize` (≤100), `search`, `categoryId`, `status`, `includeArchived`, `sortBy`, `sortDir` |
| GET | `/products/:id` | authenticated | Single product |
| POST | `/products` | ADMIN | Create; `quantity > 0` creates an opening `STOCK_IN` movement |
| PATCH | `/products/:id` | ADMIN | Update catalogue fields (quantity is ignored by design) |
| DELETE | `/products/:id` | ADMIN | Archive (soft delete) |

```json
{
  "name": "Pembe Maize Flour 2kg",
  "sku": "GRA-MAI-2K",
  "categoryId": "6f1a…",
  "purchasePrice": 165,
  "sellingPrice": 205,
  "quantity": 40,
  "reorderLevel": 20,
  "unit": "packet",
  "imageUrl": null
}
```

Product representation includes `stockStatus`, `stockValue` and money values as strings
(`"205.00"`) to avoid floating-point drift in clients.

## Categories

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/categories` | authenticated | List with `search`, pagination; includes `productCount` |
| GET | `/categories/:id` | authenticated | Single category |
| POST | `/categories` | ADMIN | Create (name unique, case-insensitive) |
| PATCH | `/categories/:id` | ADMIN | Update name/description |
| DELETE | `/categories/:id` | ADMIN | Delete only when no products reference it |

## Inventory and stock movements

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/inventory/stock-in` | authenticated | Receive stock |
| POST | `/inventory/stock-out` | authenticated | Issue stock (rejected if insufficient) |
| POST | `/inventory/adjustment` | authenticated | Set an absolute counted quantity (stored as a signed delta) |
| GET | `/inventory/movements` | authenticated | History with `page`, `pageSize`, `productId`, `movementType`, `from`, `to`, `search` |
| GET | `/inventory/movements/:id` | authenticated | Single movement |

```json
{ "productId": "6f1a…", "quantity": 12, "referenceNumber": "GRN-1042", "notes": "Supplier delivery" }
```

```json
{
  "productId": "6f1a…",
  "newQuantity": 37,
  "notes": "Monthly stock count",
  "referenceNumber": "ADJ-3007"
}
```

Each successful operation returns the movement:

```json
{
  "data": {
    "id": "…",
    "productId": "6f1a…",
    "productName": "Pembe Maize Flour 2kg",
    "productSku": "GRA-MAI-2K",
    "unit": "packet",
    "movementType": "STOCK_OUT",
    "quantity": 4,
    "previousQuantity": 40,
    "newQuantity": 36,
    "referenceNumber": "INV-2051",
    "notes": "Walk-in customer",
    "recordedBy": { "id": "…", "name": "Peter Otieno" },
    "createdAt": "2026-12-13T08:12:44.000Z"
  }
}
```

Rules enforced regardless of client behaviour:

1. Stock can never become negative (service check + guarded UPDATE + SQL CHECK).
2. Quantity and movement are written atomically (Serializable transaction).
3. Adjustment `quantity` is the signed difference (`-3` means three units fewer).
4. Archived products reject new movements.
5. There is no endpoint that edits or deletes a historical movement.

## Dashboard

| Method | Path | Query | Description |
| --- | --- | --- | --- |
| GET | `/dashboard/overview` | — | KPIs, inventory/retail value, recent movements, recent products, low-stock preview |
| GET | `/dashboard/stock-movements` | `days` (1–90, default 14) | Zero-filled daily stock-in/out/adjustment totals |
| GET | `/dashboard/category-distribution` | — | Product count and stock units per category |
| GET | `/dashboard/low-stock` | — | Up to ten low-stock products |

Overview example (abridged):

```json
{
  "data": {
    "totalProducts": 28,
    "totalCategories": 8,
    "totalStockUnits": 941,
    "lowStockProducts": 6,
    "outOfStockProducts": 2,
    "inventoryValue": "218940.00",
    "retailValue": "287410.00",
    "recentMovements": [],
    "recentProducts": [],
    "lowStockPreview": []
  }
}
```

## Alerts

| Method | Path | Query | Description |
| --- | --- | --- | --- |
| GET | `/alerts/low-stock` | `page`, `pageSize`, `search`, `categoryId` | In stock but at/below reorder level |
| GET | `/alerts/out-of-stock` | same | Quantity equals zero |

## Reports (ADMIN)

| Method | Path | Query | Description |
| --- | --- | --- | --- |
| GET | `/reports/inventory` | `search`, `categoryId` | Products with quantities and values + totals |
| GET | `/reports/valuation` | — | Cost/retail value grouped by category + totals |
| GET | `/reports/stock-movements` | `from`, `to`, `search` | Movements (default last 30 days) + summary by type |
| GET | `/reports/export` | `type`, `from`, `to` | CSV download (`inventory`, `valuation`, `low-stock`, `out-of-stock`, `movements`) |

CSV responses use `Content-Type: text/csv; charset=utf-8` and
`Content-Disposition: attachment; filename="dukaflow-…csv"` with RFC 4180 quoting.

## Users (ADMIN)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/users` | List with `search`, `role`, pagination |
| POST | `/users` | Create `{ name, email, password ≥10 chars, role }` |
| PATCH | `/users/:id` | Update `name`, `role`, `isActive` |
| DELETE | `/users/:id` | Delete, or deactivate when movements exist |

Guards: you cannot change your own role, deactivate your own account or delete yourself, and the
last active administrator cannot be demoted, deactivated or deleted.

## Health

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | `200` when the database responds, `503` otherwise; no credentials or hostnames |

```json
{ "data": { "status": "ok", "uptimeSeconds": 41, "database": "up", "databaseLatencyMs": 3 } }
```
