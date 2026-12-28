# Manzar General Clinic & Maternity Home — Complete Medical & Pharmacy ERP (Phase 1 + Phase 2)

Production-ready modular **Clinic, Maternity Home & Pharmacy ERP** built for **Manzar General Clinic & Maternity Home (Ahmedpur Sial, Dist. Jhang)**, pre-attached to **Firebase Hosting + Cloud Firestore** for live real-time cloud, PWA mobile-app & offline-persistent operation, plus a dual **Express 5 + SQLite WAL** backend for local/on-premise clinic deployment.

## Live Production Deployment (Firebase + Cloud Firestore)
- **Primary Live URL**: https://manzar-clinic-erp-pk.web.app
- **Alternate Firebase URL**: https://manzar-clinic-erp-pk.firebaseapp.com
- **Firebase Project ID**: `manzar-clinic-erp-pk`
- **Database Engine (Cloud)**: Google Cloud Firestore (`persistentLocalCache` + multi-tab IndexedDB sync + atomic `writeBatch` + live `onSnapshot` store)
- **Database Engine (Local On-Prem)**: Native `node:sqlite` WAL (`ACID BEGIN IMMEDIATE` + tamper-proof SQL triggers)

---

## Complete Clinic & Maternity Modules (Phase 2 Active!)
- **Unified Patient History / Complete Patient Record (`PATIENTS`)**: Instant search by Mobile Number, Name, or CNIC — chronological **Visit Timeline** linking **OPD, Laboratory, Ultrasound, Operation/Surgery, Normal Delivery (SVD), Nebulization & Pharmacy** in one profile, plus **Returning Patient Auto-Lookup** on every new visit form!
- **OPD Management (`OPD`)**: Outpatient Parchi, vitals, chief complaint, diagnosis, structured Rx (`Medicine Name`, `Dose`, `Duration`), follow-up date & printable prescription.
- **Laboratory Management (`LAB`)**: Multi-test selection with per-test charges, individual test results & normal ranges, Daily/Weekly/Monthly Lab reports & monthly revenue.
- **Ultrasound Management (`ULTRASOUND`)**: Scan types, findings, clinical impression, per-scan fees, received/due & daily/monthly reports.
- **Operation / Surgery Management (`OPERATION`)**: CNIC, operation type, surgeon/anesthesia notes, agreed charges, paid, remaining Udhaar & surgical history.
- **Normal Delivery / SVD Management (`SVD`)**: Dedicated Spontaneous Vaginal Delivery module with mother CNIC, husband name, baby gender/weight/APGAR, daily/weekly/monthly count & revenue.
- **Nebulization Management (`NEBULIZATION`)**: Solution used, session count, per-session fee & daily/monthly reports.
- **Dedicated Credit / Udhaar Khata (`UDHAAR`)**: Centralized multi-department receivable ledger showing grand total outstanding, per-person breakdown, manual Udhaar entry, FIFO installment recovery with complete later-payment history & individual statements.
- **Department Expenses & Business Partner Net Profit (`EXPENSES`)**: Record expenses per department, view **Combined Multi-Department Financial Report** (Daily/Weekly/Monthly/Custom), true Net Profit, and configurable **Owner vs Business Partner Profit Split**.
- **Granular RBAC, Business Partner Login & CNIC Privacy**: Individual logins for Owner, Business Partner (`PARTNER`), Clinic Reception (`RECEPTION_CLINIC`), Pharmacist, and Purchase Staff — per-user module access checkboxes, CNIC masking for unauthorized staff, tamper-proof `Before -> After` Audit Trail, and PWA Mobile App installability.

## Core Pharmacy Module (Phase 1 Active!)
- **1-Click Complete Color Display Mode (10 Light & Dark Eye-Comfort Themes)**: Instant theme switching (`Medical Teal`, `Sage Green`, `Warm Paper`, `Hospital Sky`, `Soft Sand`, `Clinical Navy`, `Royal Indigo`, `Night Obsidian`, `Slate Dark`, `Forest Dark`) persisted per staff user.
- **Available Medicine Stock (A–Z Master Control)**:
  - 1-click `By Name (A–Z)` | `By Entry Date` | `By Expiry` sorting & `Entered By (Staff)` accountability filter.
  - 3-Slot Add New Medicine form with live Duplicate Guard, Box/Strip/Tablet unit conversion calculator, Controlled/Fridge/Surgical tags, and auto-batch generation.
  - Multi-batch FEFO drawer, Safe Soft-Delete & Owner Recover Bin, Stock Movement Ledger, Physical Stock Audit, Medicine Merge, and Excel Opening Stock Import.
- **True FEFO Pharmacy POS Counter**:
  - Instant barcode/name search, earliest non-expired batch auto-selection & cross-batch auto-split, strict expired/oversell block, Strip vs Loose Tablet billing, Express Cash Tender & Change calculator, Hold/Resume Bills, Clinic Internal Use (`Rs. 0` cost-tracked), and Customer Udhaar (Khata).
- **Today's Sold Medicines & Safe Returns**:
  - Live medicine-wise & invoice-wise sales breakdown with `Sold By (Staff)` filter, historical date lookup, and mandatory-reason Partial Return / Full Bill Cancel restoring stock to original batches.
- **Purchases, Bonus Schemes & Suppliers Ledger**:
  - Multi-item distributor purchase invoices with `10 + 1` free bonus & trade discount support, Supplier Payable Khata, and supplier payment vouchers.
- **Universal Editable Print & PDF Studio (14 Connected Prints)**:
  - `Thermal 80mm`, `A5 Half-Page`, `A4 Portrait`, and `A4 Landscape` live preview with inline header, custom fields, row editing, and direct PDF download.
- **Staff Logins, RBAC & Tamper-Proof Owner Audit**:
  - Individual staff logins with 5-attempt lockout, WhatsApp 1-click login share card, strict RBAC (Pharmacist blocked from buy cost, net profit, delete, and audit), Owner Approval Queue, Daily Cash Closing, DRAP Controlled Drugs Register, and immutable `Before -> After` Audit Trail enforced by both **Cloud Firestore Security Rules** (`firestore.rules`) and **SQLite Triggers**.

---

## Seeded Test Accounts
| Role | Username | Password | Permissions |
|---|---|---|---|
| **Owner / Admin** | `owner` | `Owner@123` | Full ERP, All 7 Depts, Net Profit, Partner Split, Staff/Partner Logins, Approvals, Recover Bin, Audit Trail, Backups, Full CNIC |
| **Business Partner** | `partner` | `Partner@123` | Monitor All 7 Depts, Combined Financial Report, Net Profit & Partner Share, Udhaar, Patient History, Full CNIC (No Delete / No Owner Settings) |
| **Clinic Reception** | `reception` | `Reception@123` | OPD, Lab, Ultrasound, Surgery, SVD, Nebulization, Patient History, Udhaar, Full CNIC (No Profit / No Delete / No Audit) |
| **Pharmacist** | `bilal` | `Bilal@123` | POS Billing, Today's Sold, Stock Check/Add, Patient Lookup (Buy Cost, Profit, Delete, Audit hidden; CNIC masked), max 5% discount |
| **Purchase Staff** | `ahmed` | `Ahmed@123` | Purchases, Suppliers Ledger, Stock & Buy Cost, Excel Opening Import (Delete & Audit hidden; CNIC masked) |

---

## Quick Start (Local Development)

Requires **Node.js 22.15+** (uses native `node:sqlite`).

```bash
npm install
npm run typecheck
npm run build
npm start
# Open http://localhost:4100
```

## Deploy to Firebase Hosting & Cloud Firestore

```bash
# Deploys compiled dist/ to Firebase Hosting AND firestore.rules + firestore.indexes.json to Cloud Firestore
npm run deploy:firebase
```

## Automated Verification & Live Cloud E2E QA

```bash
# 1. Run 12 API & Business Rules Test Groups (FEFO, RBAC, Lockout, Triggers, Exports)
npm run test:api

# 2. Verify Live Firebase Hosting + Cloud Firestore End-to-End across 6 Viewports
npm run test:live
```
