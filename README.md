# Manzar General Clinic & Maternity Home — Medical ERP (Phase 1: Core + Pharmacy)

Production-ready modular Medical & Pharmacy ERP built for **Manzar General Clinic & Maternity Home (Ahmedpur Sial, Dist. Jhang)**, pre-attached to **Firebase Hosting + Cloud Firestore** for live real-time cloud & offline-persistent operation, plus a dual **Express 5 + SQLite WAL** backend for local/on-premise clinic deployment.

## Live Production Deployment (Firebase + Cloud Firestore)
- **Primary Live URL**: https://manzar-clinic-erp-pk.web.app
- **Alternate Firebase URL**: https://manzar-clinic-erp-pk.firebaseapp.com
- **Firebase Project ID**: `manzar-clinic-erp-pk`
- **Database Engine (Cloud)**: Google Cloud Firestore (`persistentLocalCache` + multi-tab IndexedDB sync + atomic `writeBatch` + live `onSnapshot` store)
- **Database Engine (Local On-Prem)**: Native `node:sqlite` WAL (`ACID BEGIN IMMEDIATE` + tamper-proof SQL triggers)

---

## Core Modules & Capabilities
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
| **Owner / Admin** | `owner` | `Owner@123` | Full ERP, Net Profit, Staff Logins, Approvals, Recover Bin, Audit Trail, Backups |
| **Pharmacist** | `bilal` | `Bilal@123` | POS Billing, Today's Sold, Stock Check/Add (Buy Cost, Profit, Delete & Audit hidden), max 5% discount |
| **Purchase Staff** | `ahmed` | `Ahmed@123` | Purchases, Suppliers Ledger, Stock & Buy Cost, Excel Opening Import (Delete & Audit hidden) |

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
