# Client Data Analysis — Manzar General Clinic & Maternity Home

> **Role:** R02 — Business / Domain Analyst
> **Tareekh:** 24 Dec 2026 · **Version:** 1.1 (Updated after reviewing all 3 WhatsApp videos)
> **Sources Reviewed:**
> 1. `whatsapp chat.txt` — Client's written Phase 1 Pharmacy requirements
> 2. `manzar_general_clinic_maternity_home_medical_erp.html` — Interactive UI Demo (10 Eye-Comfort Themes)
> 3. `WhatsApp Image 2026-12-24 at 3.31.29 PM.jpeg` — Patient visit history & mobile search spec
> 4. `WhatsApp Video 2026-12-24 at 3.31.33 PM.mp4` — Developer demo walkthrough (05:58)
> 5. `WhatsApp Video 2026-12-24 at 3.31.33 PM (1).mp4` — Client's Owner Control & Staff Audit requirements (00:28)
> 6. `WhatsApp Video 2026-12-24 at 3.32.03 PM.mp4` — Client's future Laboratory module & budget notes (00:58)

---

## 1. Confirmed Phase 1 Scope (Core + Pharmacy Module)

| # | Requirement | Source | Status |
|---|---|---|---|
| 1 | **Phase-wise modular build** — Phase 1 = Core + Pharmacy only; OPD, Lab, Maternity baad mein bina rebuild jurenge | WhatsApp Chat + Video 3 | ✅ Locked |
| 2 | **10 Eye-Comfort Multiple Color Themes (Light + Dark)** — Teal, Sage, Paper, Sky, Sand, Navy, Indigo, Obsidian Dark, Slate Dark, Forest Dark; per-user preference saved | Demo HTML + Video 1 (00:20–00:38) | ✅ Locked |
| 3 | **Available Medicine Stock (Separate Section, A–Z)** — Name, Generic/Formula, Company, Purchase Price (Owner only), Sale Price, Remaining Qty, Batch #, Expiry, Low/Out/Near-Expiry/Expired filters, Search, Duplicate prevention | WhatsApp Chat | ✅ Locked |
| 4 | **Today's Sold Medicines (Completely Separate Section)** — Auto-updates live after every sale; Medicine Name, Qty Sold, Sale Price, Item Total, Total Qty Sold Today, Total Daily Sales Amount; previous dates viewable | WhatsApp Chat | ✅ Locked |
| 5 | **Sales History Preserved Forever** — Even when stock becomes 0 or medicine is deactivated/archived | WhatsApp Chat | ✅ Locked |
| 6 | **Pharmacy POS (FEFO + Multi-Unit)** — Auto earliest-expiry batch selection + auto batch split, expired block, oversell block, Box/Strip/Tablet unit conversion, Hold Bill, Clinic Internal Use, Optional Customer/Patient link, Udhaar (Paid/Partial/Unpaid) | WhatsApp Chat + Demo + Video 1 | ✅ Locked |
| 7 | **Dual Invoice Print (Thermal 80mm + A4)** — Professional printable receipt/invoice in both formats | Video 1 (02:45–02:55) | ✅ Locked |
| 8 | **Purchases & Suppliers** — Multi-item purchase invoices, Bonus/Free qty (`10+1`), Trade discount, Dynamic supplier master, Supplier ledger | WhatsApp Chat + Demo | ✅ Locked |
| 9 | **Owner Control & Staff Activity Tracking (Audit Trail)** — Individual logins (no shared accounts), Staff cannot permanently delete records, Previous → Updated values recorded with exact timestamp, Tamper-proof permanent audit log | WhatsApp Chat + Video 2 (Points 1–8) | ✅ Locked |
| 10 | **Owner Approval Workflow** — Only Owner/Admin approves stock adjustments, returns, cancellations, and important record corrections | Video 2 (Point 6) | ✅ Locked |
| 11 | **Owner Daily Mobile Staff Summary** — Per-staff daily count of Sales, Purchase Entries, and New Medicines added + Sales total | Video 2 (00:25) | ✅ Locked |
| 12 | **Reports + Excel (.xlsx) & PDF Export** — Daily, Weekly, Monthly, Yearly, Custom date range, Medicine-wise history, Staff-wise sales, Stock Ledger, Profit (Owner only), Daily Cash Closing, Opening Stock Excel Import | WhatsApp Chat + Video 1 | ✅ Locked |

---

## 2. Future Modules Context (From Videos & Screenshot — Ready in Core Schema)

- **Patient Registry (`patients` table in Phase 1 Core):** Mobile number lookup (supports shared family mobile numbers), visit timeline ready for OPD/Lab/Maternity.
- **Laboratory Module (Future Phase):** Multi-test invoices (`LAB-001`), individual test pricing, discount, paid/partial/unpaid, PDF test report, test-wise sales report, daily lab cash closing, refund/cancel audit.
- **Combined Owner Dashboard (Future Phase):** Single login + single DB showing Separate Pharmacy Sales, Separate Lab Sales, Separate OPD/Maternity, Combined Revenue, Total Expenses, Net Profit.
- **Budget Reference (Video 3):** Client initially discussed ~PKR 1.8–3.0 lakh context before deciding to phase out Pharmacy first and pay per additional module.
