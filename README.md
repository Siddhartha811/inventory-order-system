# Inventory & Order Management System

![CI](https://github.com/Siddhartha811/inventory-order-system/actions/workflows/ci.yml/badge.svg)

A TypeScript MERN application for managing products, stock and orders, built around correctness under concurrency:

- Atomic order creation with MongoDB transactions
- Idempotency keys so retried requests never create duplicate orders
- An append-only audit log recording before and after values
- A stock ledger with a reconciliation report
- Role-based access control (admin, manager, staff)

Full documentation (architecture, API reference and design decisions) is coming soon.
