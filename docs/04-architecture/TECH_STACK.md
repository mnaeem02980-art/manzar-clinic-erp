# Tech Stack & Modular Architecture — Manzar Clinic ERP

> **Role:** R07 — Tech Lead / Solution Architect
> **Tareekh:** 24 Dec 2026 · **Version:** 1.0 (Finalized for Localhost + Clinic Local/Hybrid + Cloud Upgrade Path)

---

## 1. Selected Production Tech Stack

| Layer | Technology | Why Best for Manzar Clinic ERP |
|---|---|---|
| **Runtime** | Node.js v26 LTS (TypeScript) | Single language across full stack; fast, reliable on Windows clinic PCs |
| **Backend API** | Express 5 (Modular Core + Plug-in Modules) | Clean separation: `backend/src/core/` + `backend/src/modules/pharmacy/` (future `opd/`, `lab/`, `maternity/`) |
| **Database** | SQLite WAL (`node:sqlite` native) — PostgreSQL-ready ANSI SQL schema | Zero-install local clinic resilience (works during internet outage), ACID `BEGIN IMMEDIATE` transactions (safe against load shedding), instant single-file backup, `BEFORE UPDATE/DELETE` triggers for tamper-proof audit logs; clean migration path to PostgreSQL for cloud/multi-branch |
| **Frontend** | React 19 + TypeScript + Vite 6 + Tailwind CSS v3 + Lucide Icons | Fast POS keyboard UX, responsive Owner mobile dashboard, lightweight **10 Eye-Comfort Color Themes** via CSS custom properties (`data-theme`) |
| **Auth & Security** | Salted `scrypt` password hashing (`node:crypto`) + HMAC-SHA256 signed JWT tokens + RBAC middleware | Individual staff logins, 5-attempt lockout, inactivity auto-logout, server-side permission checks (staff cannot delete or view cost/profit) |
| **Exports** | `exceljs` (`.xlsx`) + `pdfkit` (`.pdf`) + Thermal 80mm / A4 print layouts | True server-generated Excel workbooks and formatted Clinic PDF reports & invoices |
| **QA & Verification** | Playwright (Chrome) + Node Integration Tests | Automated DOM Snapshot + ARIA Snapshot + Desktop (`1366×768`) & Mobile (`390×844`) Screenshots + Data Checks |

---

## 2. Modular Folder Structure (Core + Plug-in Modules)

```text
manzar-clinic-erp/
├── docs/                           # Complete multi-role documentation
├── database/
│   └── migrations/                 # Numbered SQL schema migrations
├── backend/
│   └── src/
│       ├── core/                   # Shared Core Layer (NEVER depends on Pharmacy)
│       │   ├── db/                 # SQLite WAL adapter + transaction helper + seed
│       │   ├── auth/               # Login, scrypt, JWT, lockout, RBAC middleware
│       │   ├── audit/              # Immutable append-only audit logger + query API
│       │   ├── users/              # Staff accounts management (Owner only)
│       │   ├── patients/           # Unified patient/customer registry (Phase 1+)
│       │   ├── modules/            # Module registry & licensing (PHARMACY=ON, OPD/LAB/MAT=OFF)
│       │   ├── settings/           # Clinic profile, 10 themes preference, near-expiry days
│       │   └── backup/             # Live SQLite & JSON backup download
│       ├── modules/
│       │   └── pharmacy/           # Phase 1 Active Module
│       │       ├── companies/      # Manufacturers (GSK, Getz, Searle...)
│       │       ├── suppliers/      # Distributors + Supplier Ledger & Payments
│       │       ├── medicines/      # Medicine Master (A-Z, duplicate check, merge, bulk price, Excel import)
│       │       ├── batches/        # Batch inventory + Stock Movement Ledger + Stock Audit
│       │       ├── purchases/      # Multi-item purchases + Bonus/Free qty + Trade discount
│       │       ├── sales/          # POS FEFO engine + Hold bills + Today's Sold + Udhaar + Internal use
│       │       ├── approvals/      # Owner approval queue (Returns, Cancellations, Stock Adjustments)
│       │       └── reports/        # Dashboard, Daily/Weekly/Monthly/Custom, Cash Closing, Excel & PDF exports
│       └── server.ts               # Serves API + Built Frontend on single localhost port (4100)
├── frontend/                       # React 19 + Vite + Tailwind + 10 Color Themes UI
└── tests/
    ├── api/                        # Automated backend business-rule tests
    ├── e2e/                        # Playwright visual + DOM + ARIA + Data Check tests
    └── evidence/v1.0.0/            # Mandatory screenshots, DOM HTML, ARIA YAML, JSON proofs
```
