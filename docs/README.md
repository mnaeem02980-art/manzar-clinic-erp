# Manzar Clinic ERP — Documentation Index

> Har role ka har output isi `docs/` folder mein save hota hai. Ye file tamam documents ki fehrist hai.

## Documents

| # | Document | Role | Status | Tareekh |
|---|---|---|---|---|
| 1 | [TEAM_ROLES.md](./TEAM_ROLES.md) | — | ✅ | 24 Dec 2026 |
| 2 | [CLIENT_DATA_ANALYSIS.md](./02-analysis/CLIENT_DATA_ANALYSIS.md) | R02 Analyst | ✅ (incl. 3 videos) | 24 Dec 2026 |
| 3 | [SYSTEM_DESIGN_REVIEW.md](./04-architecture/SYSTEM_DESIGN_REVIEW.md) | R07 Architect | ✅ | 24 Dec 2026 |
| 4 | [SOLUTIONS.md](./04-architecture/SOLUTIONS.md) | R07 Architect | ✅ Updated | 24 Dec 2026 |
| 5 | [TECH_STACK.md](./04-architecture/TECH_STACK.md) | R07 Architect | ✅ | 24 Dec 2026 |
| 6 | [ERD.md](./05-database/ERD.md) | R08 DB Engineer | ✅ | 24 Dec 2026 |
| 7 | [OPEN_QUESTIONS.md](./02-analysis/OPEN_QUESTIONS.md) | Saare roles (R01–R17) | ✅ Updated | 24 Dec 2026 |
| 8 | [RISKS_5_YEAR.md](./01-product/RISKS_5_YEAR.md) | R07, R12, R11, R01, R17 | ✅ | 24 Dec 2026 |
| 9 | [TESTING_POLICY.md](./09-qa/TESTING_POLICY.md) | R13 QA | ✅ Lazmi usool | 24 Dec 2026 |
| 10 | [DEPLOYMENT_GUIDE.md](./08-devops/DEPLOYMENT_GUIDE.md) | R12 DevOps | ✅ Live on Firebase | 24 Dec 2026 |

## Folder Structure

```
docs/
├── README.md                 ← ye file
├── TEAM_ROLES.md
├── 01-product/               ← R01, R04 (Roadmap, Scope, Timeline)
├── 02-analysis/              ← R02, R03 (SRS, Business Rules)
├── 03-design/                ← R05, R06 (Screens, Wireframes)
├── 04-architecture/          ← R07 (Architecture, Review, Solutions)
├── 05-database/              ← R08 (ERD, Data Dictionary)
├── 06-api/                   ← R09
├── 07-security/              ← R11
├── 08-devops/                ← R12
├── 09-qa/                    ← R13
├── 10-migration/             ← R14
├── 11-user-guide/            ← R15
└── 12-support/               ← R16, R17
```

## Decisions Log

| # | Faisla | Status | Tareekh |
|---|---|---|---|
| D-001 | Phase 1 = Core + Pharmacy only | ✅ Client ki darkhwast | 24 Dec 2026 |
| D-002 | Demo HTML ka code istemal nahi hoga — sirf UI reference | ✅ | 24 Dec 2026 |
| D-003 | Core + Modules architecture | ✅ | 24 Dec 2026 |
| D-004 | Medicine Master + Batch + Stock Ledger design | ✅ | 24 Dec 2026 |
| D-005 | Udhaar Phase 1 mein | 🟨 Client se poochna | — |
| D-006 | Hosting (Cloud / Local / Hybrid) | 🟨 Client se poochna | — |
| D-007 | Supplier ledger Phase 1 mein | 🟨 Client se poochna | — |
| D-008 | **Har cheez ka test DOM Snapshot + Screenshot ke saath lazmi** | ✅ | 24 Dec 2026 |
| D-009 | 5-saala risks ke 10 design faisle Phase 1 mein shamil (branch_id, backups, merge tool waghaira) | ✅ Implemented | 24 Dec 2026 |
| D-010 | **10 Eye-Comfort Color Themes (Light + Dark)** Phase 1 mein confirmed (demo video waada) | ✅ Confirmed | 24 Dec 2026 |
| D-011 | **Dual Invoice Print (Thermal 80mm + A4)** + **Owner Approval (C4/C5)** + **Owner Daily Staff Count Summary** confirmed from client videos | ✅ Confirmed | 24 Dec 2026 |
| D-012 | **Tech Stack:** Node.js v26 + Express 5 + SQLite WAL (`node:sqlite`, PostgreSQL-ready) + React 19 + Vite + Tailwind + ExcelJS + PDFKit | ✅ Approved for Localhost Build | 24 Dec 2026 |
| D-013 | **Firebase Live Deployment:** `https://manzar-clinic-erp-pk.web.app` (Firebase Hosting + Cloud Firestore Offline-Persistent + Tamper-Proof Security Rules) | ✅ Deployed & Verified | 24 Dec 2026 |
