# Project Overview

## The problem

Small and medium retailers in Kenya and similar markets typically track stock in notebooks, memory
or spreadsheets. The consequences are familiar: stock-outs on fast-moving items, over-ordering of
slow movers, no reliable stock value, and no way to know who changed a quantity or why. When a
discrepancy appears, there is no audit trail to investigate it.

## Target users

Retail shops, mini-supermarkets, electronics shops, clothing boutiques, wholesalers and general
merchandise businesses — typically one to twenty staff, one location, with an owner who needs a
clear picture of stock and value.

## Product goals

1. **Visibility** — know what is in stock, what is running low, and what it is worth.
2. **Integrity** — no negative stock, no silent quantity edits, every change recorded.
3. **Simplicity** — an interface a shop assistant can use after a short walkthrough.
4. **Auditability** — every movement names the product, the person, the time and the reference.
5. **Deployability** — a conventional Node/PostgreSQL stack that can be containerised and run on a
   single AWS EC2 instance without exotic infrastructure.

## Modules

| Module | What it does | Roles |
| --- | --- | --- |
| Authentication | Cookie-based JWT sessions, bcrypt hashing, login rate limiting | everyone |
| Dashboard | Live KPIs, movement chart, category chart, recent activity, quick actions | everyone |
| Products | Catalogue CRUD, search/filter/sort/paginate, archive, opening stock movement | read: everyone; write: ADMIN |
| Categories | Grouping, unique names, product counts, safe deletion | read: everyone; write: ADMIN |
| Inventory | Stock-in, stock-out, signed adjustments, transactional stock updates | everyone |
| Stock movements | Immutable audit trail with filters and detail view | everyone |
| Low-stock alerts | Derived low/out-of-stock lists linked to products | everyone |
| Reports | Inventory summary, valuation, movement report, CSV export | ADMIN |
| Users | Account creation, role changes, deactivation | ADMIN |

## Business rules that drive the design

- **Status is derived, never stored.** In stock = quantity above reorder level; low stock =
  quantity between 1 and the reorder level inclusive; out of stock = zero. A stored flag would
  drift from the quantity after any failed write.
- **Stock changes only through movements.** The product endpoint cannot set `quantity`; the
  inventory service is the only writer, and it always writes the movement in the same transaction.
- **Nothing with history is destroyed.** Products are archived, users with movements are
  deactivated, categories with products cannot be deleted.
- **Movement history is immutable.** No update or delete endpoint exists; corrections are new
  adjustment movements.

## Roles

- **ADMIN** — everything, including products, categories, users and cost-based reports.
- **STAFF** — view products, categories, inventory and movements; record stock-in, stock-out and
  adjustments; view the dashboard and alerts. Mutations that change the catalogue or access
  administrative data are blocked by the API, not only hidden in the UI.

## What this MVP deliberately does not include

Multi-location stock, purchase orders, suppliers, sales/POS integration, barcode scanning, password
self-service, refresh-token rotation, file uploads (only image URLs), and per-user audit of admin
edits. These are natural next increments and are listed in `DEVOPS_DEPLOYMENT.md` and the README
status section where relevant.
