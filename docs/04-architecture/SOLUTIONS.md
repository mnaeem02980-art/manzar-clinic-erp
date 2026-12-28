# Solutions Document — Design Issues ka Hal

> **Role:** R07 — Tech Lead / Solution Architect
> **Reference:** [SYSTEM_DESIGN_REVIEW.md](./SYSTEM_DESIGN_REVIEW.md)
> **Date:** 24 Dec 2026 · **Version:** 1.0
> **Status:** 🟨 Proposed — Client approval baqi (khaas tor par Section C)

---

## 0. Bunyadi Design Faisle (Har hal inhi par khara hai)

| # | Faisla | Wajah |
|---|---|---|
| F1 | **Asal Backend + Database** (demo ka code istemal nahi hoga) | Data mehfooz, multi-user, reports durust |
| F2 | **Core + Modules architecture** | Baad mein OPD/Lab/Maternity baghair rebuild ke jurenge |
| F3 | **Medicine Master + Batches** | Duplicate khatam, A–Z list, batch-wise expiry |
| F4 | **Stock Movement Ledger** (stock = saari movements ka jor) | Har dana ka hisaab, audit, reports |
| F5 | **Structured Sales** (`sales` + `sale_items`) | Today's Sold, medicine-wise, date-wise reports |
| F6 | **Append-only Audit Log** (pehle → baad values) | Staff monitoring, koi delete nahi |
| F7 | **Server-side business rules** (FEFO, stock check, permissions) | Frontend se dhoka na ho sake |
| F8 | **Mushtarka Invoice / Payment model** | Combined clinic P&L baad mein aasan |

**Finalized Tech Stack (dekhein [TECH_STACK.md](./TECH_STACK.md)):**
Web App — Frontend: React 19 + TypeScript + Vite + Tailwind CSS (10 Eye-Comfort Color Themes) · Backend: Node.js v26 + Express 5 (Modular Core + Pharmacy) · Database: SQLite WAL (`node:sqlite`, ACID + immutable triggers, PostgreSQL-ready) · Reports: Excel (`exceljs`) + PDF (`pdfkit`) + Thermal 80mm / A4 print

---

## A. Demo ke Technical Masail — Hal

| # | Masla | Hal |
|---|---|---|
| A1 | Database nahi, refresh par data khatam | PostgreSQL database; har kaam **transaction** mein (aadha save na ho); rozana automatic backup |
| A2 | Login fake | Har staff ka **alag username + password**; password **hash** (bcrypt/argon2); session expiry; 5 ghalat koshishon par lock; Owner account bana / band kar sake; permissions **server par** check |
| A3 | Tareekh hardcoded | Har record par **server ka timestamp** (Asia/Karachi timezone); user tareekh nahi badal sakta |
| A4 | Dashboard figures hardcoded | Dashboard ke saare numbers **live database queries** se |
| A5 | Profit andaze se | Sale ke waqt har item ki **asal khareed qeemat (batch cost)** `sale_items` mein save. Profit = Sale − Cost − Discount (asal) |
| A6 | Reports jaali (multiplier) | Har report **date range query** se: Daily / Weekly / Monthly / Yearly / Custom |
| A7 | Staff-wise sales hardcoded | `sales.created_by` se asal staff-wise report |
| A8 | Sab ek file mein | Frontend / Backend alag; backend mein `core/` + `modules/pharmacy/` alag folders; har module ke apne routes, services, tables |
| A9 | "Auto-Sync" sirf label | Koi jhoota label nahi. Hosting ka faisla (C7) ke mutabiq asal connectivity status |
| A10 | Excel export nahi | Har report par **Excel (.xlsx)** aur **PDF** download button (server-generated, clinic ke naam/logo ke saath) |

---

## B. Pharmacy Design — Hal

### B1 — Stock list A–Z
- Default tarteeb: **dawa ke naam se A–Z** (case-insensitive)
- Optional sorting: expiry, qty, company (user click kare to)
- Nayi dawa khud A–Z jagah par (query sorting, manual kuch nahi)

### B2 — Medicine aur Batch alag (Duplicate khatam)
```
Medicine (ek baar)          →  Batches (kai)
Panadol 500mg Tablet (GSK)  →  Batch A · Exp 03/2027 · 100
                            →  Batch B · Exp 08/2027 · 200
List mein: Panadol 500mg — Total 300 (click par batches)
```
- **Duplicate rok:** Naam + Strength + Form + Company ka jor **unique**
- Nayi dawa likhte waqt **milte julte naam suggest** honge ("Panadol 500mg pehle se mojood hai")
- Wahi dawa naye batch ke saath = **naya batch**, nayi dawa nahi

### B3 — "Today's Sold Medicines" (alag section)
- Sidebar mein **alag menu**, Stock se bilkul juda
- Columns: Medicine · Qty Sold · Sale Price · Item Total
- Neeche: **Total Qty aaj** · **Total Sale aaj**
- Har sale ke baad **khud refresh** (live update)
- Aaj ki sale `sale_items` se (tareekh = aaj), dawa-wise group

### B4 — Structured Sales record
| Table | Kya save hoga |
|---|---|
| `sales` | Invoice #, tareekh/waqt, staff, customer (optional), subtotal, discount, net, payment status |
| `sale_items` | Medicine, batch, qty, unit, sale price, **cost price**, line total |
- Dawa ka stock zero ho jaye ya dawa band ho jaye — **sales record hamesha mehfooz** (client ki shart)

### B5 — Company field
- `companies` table (manufacturer: GSK, Getz, Searle...)
- `suppliers` table alag (distributor jis se khareeda)
- Medicine ke saath company; purchase ke saath supplier

### B6 — Asal FEFO
- Sale par **server khud batch chunega**: sab se qareeb expiry wala pehle
- Ek batch kam pare to **agla batch khud** (bill mein ek hi line, andar 2 batch)
- **Expired batch bech hi nahi sakte** (block)
- Agar kisi wajah se doosra batch bechna ho → sirf Owner, **wajah likh kar**, audit mein record

### B7 — Units conversion (Box → Strip → Tablet)
- Har dawa ki **Base Unit** (Tablet / ml / Vial / Piece)
- Packing define: `1 Box = 10 Strip`, `1 Strip = 10 Tablet`
- Stock andar **base unit** mein (maslan 1000 tablets) — dikhaya "10 Box" ya "100 Strip"
- Sale kisi bhi allowed unit mein; qeemat har unit ki alag set ho sake (ya khud calculate)
- Syrup / Injection jaisi dawa: sirf ek unit (Piece / Bottle)

### B8 — Stock ki durusti
- Mojood se zyada **bechna mumkin nahi** (wazeh error)
- Ek waqt mein 2 counters par sale → **row locking** (dono ek hi stock na bech sakein)
- Stock kabhi negative nahi; koi khamosh "0 par rok" nahi

### B9 — Alerts
| Alert | Hal |
|---|---|
| Low Stock | Har dawa ki apni **Minimum Level** (reorder level) |
| Out of Stock | Total stock = 0 |
| Near Expiry | Settings mein din (default **90 din**) — Owner badal sake |
| Expired | Khud alag list, sale band |

### B10 — Purchase
- Ek invoice mein **kai dawaein** (line items)
- Supplier master: add / edit (list hardcoded nahi)
- Purchase save → har line ka batch bane / barhe → stock ledger mein `PURCHASE` entry
- Supplier ka **ledger** (kitna dena hai, kitna diya) → faisla C3/C10

### B11 — Structured Audit Log
| Field | Misal |
|---|---|
| Kaun | Bilal |
| Kab | 24-12-2026 03:41 PM |
| Module / Kaam | Pharmacy / Price Update |
| Record | Panadol 500mg — Batch A |
| Pehle → Baad | Price 30 → 32 |
| Device/IP | Counter-1 |
- **Append-only:** database level par update/delete band — Owner bhi delete nahi kar sakta
- Owner filter kar sake: staff, tareekh, module

### B12 — Stock Movement Ledger
| Movement Type | Stock par asar |
|---|---|
| OPENING | + (shuru ka stock) |
| PURCHASE | + |
| SALE | − |
| CUSTOMER_RETURN | + |
| SUPPLIER_RETURN | − |
| ADJUSTMENT (damage/ghalti) | ± (wajah lazmi) |
| EXPIRED_WRITE_OFF | − |
- Har movement: dawa, batch, qty, type, reference (invoice #), staff, waqt
- Kisi bhi dawa ki **poori kahani** dekhi ja sake (kab aayi, kab biki, kis ne)

---

## C. Scope / Requirements — Proposed Faisle

> ⚠️ Ye **tajweez** hain. Client (Dr. Manzar) ki manzoori ke baad final honge.

| # | Masla | Proposed Hal | Phase |
|---|---|---|---|
| C1 | Demo poora ERP dikhata hai | Phase 1 Scope Document client se **sign**; demo ko "Future Vision" likha jaye; Phase 1 ki screens ki list attach | Abhi |
| C2 | POS mein patient/doctor/prescription | Phase 1: sirf **optional customer naam + mobile** (patient ka basic record banega). Doctor/prescription → OPD phase | 1 |
| C3 | Udhaar (Khata) | **Basic udhaar** shamil: sale Paid / Partial / Unpaid; customer balance; baad mein payment wusooli. (Pakistan mein aam zaroorat) | 1 (tajweez) |
| C4 | Owner approval | **Confirmed (Client Video 2):** stock adjustment, returns, cancellations, aur price kam karna → Owner approve kare. Baqi kaam staff khud | 1 ✅ |
| C5 | Returns & Cancellations | **Confirmed (Client Video 2):** Customer return & sale cancellation invoice ke against (stock wapas usi batch mein); Supplier return / expired write-off (wajah lazmi). Sab Owner approval se | 1 ✅ |
| C6 | Batch-wise price | Har **batch ki apni sale price** (MRP badalti rehti hai); naye batch par purani qeemat suggest | 1 |
| C7 | Hosting | Neeche decision table dekhein (Localhost + Local/Cloud Backup ready) | 1 |
| C8 | Cash closing | **Daily Closing Report** har staff ka: kul sale, cash wusool, udhaar, returns, **expected cash**. Owner tasdeeq kare | 1 |
| C9 | Invoice / Receipt | Numbering: `PH-2026-000001` (module + saal + sequence, kabhi repeat nahi). **Dual Print (Video 1):** **Thermal 80mm** + **A4 Invoice** dono options | 1 ✅ |
| C10 | Supplier ledger | Supplier ko kitna dena hai / diya — **Phase 1 mein basic** ya Phase 1.1 | Faisla baqi |

### C7 — Hosting Decision Table

| Option | Faide | Nuqsan | Kab behtar |
|---|---|---|---|
| **Cloud (Online)** | Owner mobile se kahin se bhi; automatic cloud backup; updates aasan | Internet band = system band; mahana hosting kharcha | Internet mazboot ho |
| **Local (Clinic PC)** | Internet ke baghair chalega; koi mahana kharcha nahi | Owner ghar se nahi dekh sakta (ya mushkil); PC kharab = khatra | Internet kamzor ho |
| **Local + Cloud Backup** ⭐ | Internet ke baghair kaam; raat ko backup cloud par; optional remote access | Setup thora zyada | Ahmedpur Sial jaisi jagah ke liye **tajweez** |

> **Tajweez:** Pehle client se internet ki surat-e-haal poochein. Mazboot ho to **Cloud**, warna **Local + Cloud Backup**. Code dono ke liye ek hi hoga — sirf deployment ka farq.

---

## D. Future Modules — Architecture Hal

| # | Risk | Hal |
|---|---|---|
| D1 | Baad mein rebuild | **Core pehle:** Users, Roles, Permissions, Audit, Patients, Payments, Settings, Module Registry. Pharmacy pehla module |
| D2 | Alag billing → P&L mushkil | Sab modules ka **ek Invoice + Payment model** (`invoices.module = PHARMACY / LAB / OPD`) |
| D3 | Stock sirf qty | **Stock Ledger** (B12) — Lab reagents ke liye bhi kaam aayega |
| D4 | Patient history na jure | `patients` table **Phase 1 se** (mobile number se pehchan, family shared number allowed) |
| D5 | Module licensing | `modules` table: PHARMACY = ON, LAB/OPD/MATERNITY = OFF. Payment ke baad sirf ON karna |
| D6 | Data zaya | **Soft-delete** (record chhupta hai, mitta nahi) + append-only audit |

### Target Architecture

```mermaid
flowchart TD
    UI["Frontend: Web App (Desktop + Mobile)"] --> API["Backend API"]
    API --> CORE["CORE: Auth, Roles, Audit, Patients, Invoices, Payments, Settings, Module Registry"]
    API --> PH["Pharmacy Module (Phase 1)"]
    API -.-> OPD["OPD Module (Future)"]
    API -.-> LAB["Lab Module (Future)"]
    API -.-> MAT["Maternity Module (Future)"]
    PH --> CORE
    OPD -.-> CORE
    LAB -.-> CORE
    MAT -.-> CORE
    CORE --> DB[("PostgreSQL")]
    PH --> DB
```

---

## E. Phase 1 — Final Feature List (Proposed)

| # | Feature | Masla jo hal hua |
|---|---|---|
| 1 | Secure login + staff accounts + roles | A2 |
| 2 | Medicine Master (A–Z, search, duplicate rok, company) | B1, B2, B5 |
| 3 | Batches + Units conversion | B2, B7 |
| 4 | Purchase invoices (multi-item) + Suppliers | B10 |
| 5 | POS Sale (FEFO auto, stock check, receipt) | B6, B8, C9 |
| 6 | Today's Sold Medicines (alag section) | B3 |
| 7 | Available Stock (low / out / near-expiry / expired) | B9 |
| 8 | Returns + Adjustments (Owner approval) | C4, C5 |
| 9 | Basic Udhaar *(client approval)* | C3 |
| 10 | Staff Activity / Audit Trail (Owner only) | B11 |
| 11 | Reports: Daily / Weekly / Monthly / Custom / Medicine-wise / Staff-wise / Profit (Owner) | A5, A6, A7 |
| 12 | Daily Cash Closing | C8 |
| 13 | Excel + PDF export | A10 |
| 14 | Owner Dashboard (live) + **Daily Staff Count Summary** (Sales / Purchases / New Medicines per staff) | A4, Video 2 |
| 15 | Automatic / On-Demand Backup (SQLite + JSON download) | A1, C7, Video 1 |
| 16 | Opening stock import + Bulk price update (Excel `.xlsx`) | R14, R-B4 |
| 17 | **10 Eye-Comfort Multiple Color Themes (Light + Dark)** per-user persisted | UI-3, Video 1 |
| 18 | **Dual Invoice Print (Thermal 80mm + A4)** + Hold Bill + Clinic Internal Use | C9, BA-3, BA-6 |
| 19 | **Stock Audit (Physical vs System)** + **Medicine Merge Tool** + **Supplier Ledger** | R-A4, R-B1, C10 |

---

## F. Client se Manzoori ke liye Sawalat

1. Udhaar (Khata) Phase 1 mein chahiye? (C3)
2. Supplier ka ledger Phase 1 mein chahiye? (C10)
3. Clinic mein internet kaisa hai? (C7)
4. Kitne computer / counters? Thermal printer hai?
5. Dawa khuli (strip / tablet) bikti hai? (B7)
6. Near-expiry alert kitne din pehle? (Default 90)
7. Purana stock register / Excel mein hai? (Opening stock)
8. Software Urdu, English, ya dono mein?
