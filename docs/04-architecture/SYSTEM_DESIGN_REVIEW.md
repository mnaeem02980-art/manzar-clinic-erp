# System Design Review — Current State

> **Role:** R07 — Tech Lead / Solution Architect (System Designer)
> **Reviewed:** Client demo (`manzar_general_clinic_maternity_home_medical_erp.html`), WhatsApp requirements, ChatGPT screenshot
> **Date:** 24 Dec 2026
> **Note:** Teeno WhatsApp videos review ho chuki hain (dekhein [CLIENT_DATA_ANALYSIS.md](../02-analysis/CLIENT_DATA_ANALYSIS.md)). Owner approval workflow (`C4`), Returns/Cancellations (`C5`), 10 Color Themes, aur Thermal+A4 invoice print videos se confirm ho gaye hain.

---

## Khulasa (Verdict)

Client ka HTML sirf **UI mockup / demo** hai — asal software nahi. Is ka code dobara istemal ke qabil nahi.
Ise sirf **design aur features ka reference** samjha jaye. Asal system naye siray se, modular tareeqe se banega.

**Severity:** 🔴 Critical · 🟠 High · 🟡 Medium

---

## A. Demo ke Technical Masail

| # | Masla | Asar | Severity |
|---|---|---|---|
| A1 | **Koi database nahi** — saara data memory mein; page refresh par sab khatam | Asal istemal na-mumkin | 🔴 |
| A2 | **Login fake** — password check nahi hota; dropdown se koi bhi Owner ban sakta hai | Security zero, audit be-maani | 🔴 |
| A3 | **Tareekh hardcoded** — har entry par "21 Dec" likha jata hai | Daily/previous date reports ghalat | 🔴 |
| A4 | **Dashboard figures hardcoded** (Rs. 18,500 waghaira) | Asal sale nazar nahi aati | 🔴 |
| A5 | **Profit andaze se** — fixed % (Pharmacy 22%, Lab 65%, OPD 85%), asal khareed qeemat se nahi | Owner ko ghalat munafa dikhega | 🔴 |
| A6 | **Weekly/Monthly/Yearly reports jaali** — daily ko 6.2 / 25 / 300 se zarb | Reports bilkul ghalat | 🔴 |
| A7 | **Staff-wise sales hardcoded** | Staff monitoring be-kaar | 🟠 |
| A8 | **Har code ek hi file mein** (UI + logic + data) | Modular nahi, maintain mushkil | 🟠 |
| A9 | **"Online / Auto-Sync" sirf label** — offline/sync mojood nahi | Client ko ghalat tasawwur | 🟡 |
| A10 | **Excel export mojood nahi**, PDF sirf browser print | Client requirement poori nahi | 🟠 |

---

## B. Pharmacy Design ke Masail (Client Requirements ke muqable mein)

| # | Masla | Client ne kya kaha | Severity |
|---|---|---|---|
| B1 | **Stock list Expiry se sort hai, A–Z nahi** | "All medicines alphabetically" | 🔴 |
| B2 | **Medicine aur Batch alag nahi** — har batch ek alag dawa ki row; Panadol 2 baar nazar aata hai; dawa ka total stock kahin nahi | "Avoid duplicate entries" | 🔴 |
| B3 | **"Today's Sold Medicines" section mojood hi nahi** — sirf ek total raqam | Alag section, dawa-wise qty, price, total | 🔴 |
| B4 | **Sale ka record sirf text** (patient visit mein ek line) — sale / sale-items ka structured record nahi | Medicine-wise history, previous dates | 🔴 |
| B5 | **"Company" field nahi** (sirf generic) | Name, company, prices, qty, batch, expiry | 🟠 |
| B6 | **FEFO sirf dikhawa** — staff koi bhi batch utha sakta hai; ek batch kam pare to doosre batch se khud nahi leta | (Demo ka feature) | 🟠 |
| B7 | **Units conversion nahi** — Box khareed kar Strip/Tablet nahi bech sakte | (Pakistan pharmacy mein aam) | 🔴 |
| B8 | **Stock khamoshi se 0 par ruk jata hai** (`max(0, qty - sold)`) — negative/ghalat hisaab ka pata nahi chalta | Stock ki durusti | 🟠 |
| B9 | **Low stock had sab ke liye 10**, near-expiry fixed "2027-03" | Low / out-of-stock / expiry alerts | 🟠 |
| B10 | **Purchase invoice mein sirf ek dawa**; suppliers ki list hardcoded; supplier payment/ledger nahi | Purchases | 🟠 |
| B11 | **Audit log sirf text** — pehle → baad values structured nahi; memory mein editable | Staff activity, owner access | 🟠 |
| B12 | **Stock ki movement history nahi** (kitna aaya, kitna gaya, kis ne) — sirf ek `qty` number | Stock records, audit | 🔴 |

---

## C. Requirements / Scope ke Masail

| # | Masla | Faisla chahiye |
|---|---|---|
| C1 | **Expectation mismatch** — demo poora ERP dikhata hai, jabke Phase 1 sirf Pharmacy | Client se tehreeri scope lock |
| C2 | **POS mein patient, doctor, prescription, next visit** — ye OPD/Patient module ki cheezein hain | Phase 1 mein sirf optional customer naam/mobile? |
| C3 | **Udhaar (Khata)** — demo mein hai, client chat mein nahi | Phase 1 mein chahiye ya nahi? |
| C4 | **Owner approval workflow** (stock adjustment, returns, cancellations) — client ki video `3.31.33 PM (1).mp4` (Point 6) mein **explicitly confirmed** | ✅ Phase 1 mein lazmi |
| C5 | **Returns & Cancellations** (customer return, sale cancel, supplier/expired return) — client video mein confirmed | ✅ Phase 1 mein lazmi |
| C6 | **Ek dawa ke mukhtalif batch, mukhtalif qeemat** — sale price batch-wise ya ek? | Tay karna hai |
| C7 | **Hosting** — Cloud / Local / Hybrid | Internet ki surat-e-haal par |
| C8 | **Cash closing / din ka hisaab** — pharmacy ke liye define nahi | Chahiye? |
| C9 | **Invoice numbering, receipt format** (thermal / A4) | Tay karna hai |

---

## D. Future Modules ke liye Architecture Risks

| # | Risk | Hal (Design Decision) |
|---|---|---|
| D1 | Pharmacy agar akela bana to baad mein OPD/Lab jorne par rebuild | **Core layer** pehle: Users, Roles, Permissions, Audit, Patients, Payments, Settings, Module Registry |
| D2 | Har module ka alag billing → combined P&L mushkil | **Mushtarka Invoice/Payment model** (Pharmacy, Lab, OPD sab isi se) |
| D3 | Stock sirf `qty` field → audit aur reports na-mumkin | **Stock Movement Ledger** (har IN/OUT ek row; qty isi se calculate) |
| D4 | Patient record baad mein bana to purani pharmacy history na jure | Patient table **Phase 1 mein** (optional link) |
| D5 | Module licensing | Har module ka **ON/OFF flag** — client ke payment ke baad enable |
| D6 | Hard delete se data zaya | **Soft-delete + immutable audit log** |

---

## E. Agle Qadam

1. C-section ke sawalon ke jawab client se lena (R01 / R02)
2. Phase 1 scope lock (R01)
3. Architecture + Tech Stack document (R07)
4. Database ERD — Medicine Master / Batch / Stock Ledger / Sales (R08)
