# Testing Policy — DOM Snapshot + Screenshot Evidence

> **Role:** R13 — QA / Test Engineer
> **Tareekh:** 24 Dec 2026 · **Version:** 1.0
> **Status:** ✅ Lazmi (Mandatory) — Project ka permanent usool

---

## 1. Bunyadi Usool (Golden Rule)

> ### 🔒 Koi bhi feature, screen, button, form, report ya print — tab tak "Done" nahi jab tak uska test **DOM Snapshot + Screenshot** ke saath record na ho.

- **Har cheez** test hogi — chhoti ho ya bari
- Har test ka **saboot (evidence)** save hoga
- Saboot ke baghair test = **test nahi hua**
- Har release se pehle **saare purane tests dobara** (regression) — screenshots ka muqabla

---

## 2. Har Test mein kya Capture hoga

| # | Evidence | Kya hai | Format |
|---|---|---|---|
| 1 | **Screenshot — Pehle** | Action se pehle screen | `.png` |
| 2 | **Screenshot — Baad** | Action ke baad natija | `.png` |
| 3 | **DOM Snapshot** | Page ka HTML structure (action ke baad) | `.dom.html` |
| 4 | **Accessibility (ARIA) Snapshot** | Screen par kya likha / kaunse buttons — text form mein | `.aria.yml` |
| 5 | **Data Check** | Database mein sahi tabdeeli (maslan stock ledger entry) | `.data.json` |
| 6 | **Print / PDF** (agar ho) | Receipt / report ka output | `.pdf` |
| 7 | **Error State** | Ghalat input par error message ka screenshot | `.png` |

### Screen sizes (har UI test dono par)
| Device | Size |
|---|---|
| Desktop (Counter PC) | 1366 × 768 |
| Mobile (Owner) | 390 × 844 |

---

## 3. Tools

| Kaam | Tool |
|---|---|
| Automated UI tests + screenshot + DOM | **Playwright** (`page.screenshot()`, `page.content()`, `locator.ariaSnapshot()`) |
| Visual regression (purane screenshot se muqabla) | Playwright `toHaveScreenshot()` |
| Backend / API tests | Jest / Supertest |
| Manual testing | Browser DevTools (screenshot + "Copy outerHTML") |
| Test report | Playwright HTML Report |

---

## 4. Evidence Folder Structure

```
tests/
├── e2e/                         ← Playwright test files
│   ├── core/
│   └── pharmacy/
├── baseline/                    ← Approved screenshots (regression ke liye)
└── evidence/
    └── <release-version>/       ← maslan v1.0.0
        └── <module>/            ← maslan pharmacy
            └── <TC-ID>/         ← maslan TC-PH-010
                ├── 01-before.desktop.png
                ├── 02-after.desktop.png
                ├── 02-after.mobile.png
                ├── 02-after.dom.html
                ├── 02-after.aria.yml
                ├── 03-error.desktop.png
                ├── data-check.json
                └── receipt.pdf
```

### Naming
- **Test Case ID:** `TC-<MODULE>-<NNN>` → `TC-PH-010` (Pharmacy), `TC-CO-001` (Core)
- **Bug ID:** `BUG-<NNN>` — har bug ke saath bhi screenshot + DOM lazmi

---

## 5. Test Case Template

```markdown
### TC-PH-010 — FEFO: Sale par qareeb expiry wala batch pehle

| Field | Detail |
|---|---|
| Module | Pharmacy / POS |
| Role | Pharmacy Staff |
| Priority | 🔴 Critical |
| Pehle ki halat | Panadol: Batch A (Exp 03/2027, 5 strip), Batch B (Exp 08/2027, 200 strip) |
| Steps | 1. POS kholein  2. Panadol 8 strip add  3. Sale complete |
| Mutawaqqa natija | Batch A se 5, Batch B se 3; receipt par 8 strip; ledger mein 2 SALE entries |
| Asal natija | |
| Status | ⬜ Pass / ⬜ Fail |
| Evidence | [before](...) · [after](...) · [DOM](...) · [ARIA](...) · [data](...) · [receipt](...) |
| Tested by / Tareekh | |
```

---

## 6. "Done" ki Shart (Definition of Done)

Koi feature tab mukammal hai jab:

- [ ] Saare test cases likhe gaye (normal + ghalat input + permission)
- [ ] Har test case ka **screenshot (desktop + mobile)** save
- [ ] Har test case ka **DOM + ARIA snapshot** save
- [ ] Database ki tabdeeli ka **data check** save
- [ ] Print / PDF wale features ka **PDF** save
- [ ] Automated Playwright test bana aur pass
- [ ] Baseline screenshot approve ho kar `tests/baseline/` mein
- [ ] Test report mein entry

---

## 7. Phase 1 — Har Cheez ki Test List (Initial)

### Core (TC-CO)
| ID | Test |
|---|---|
| TC-CO-001 | Sahi username/password se login |
| TC-CO-002 | Ghalat password → error; 5 dafa par lock |
| TC-CO-003 | Auto-logout (inactivity) |
| TC-CO-004 | Owner naya staff account banaye |
| TC-CO-005 | Owner staff account deactivate kare → login band |
| TC-CO-006 | Staff Owner-only screens na khol sake (Profit, Audit) |
| TC-CO-007 | Staff koi record delete na kar sake |
| TC-CO-008 | Har action audit log mein (kaun, kab, pehle → baad) |
| TC-CO-009 | Audit log edit / delete na ho sake (Owner bhi nahi) |
| TC-CO-010 | Backup banna aur restore hona |
| TC-CO-011 | **1-Click Display Mode Button (10 Complete Color Themes)** — ek button click par saare 10 Light & Dark themes complete color change, DOM `data-theme`, refresh persistence, desktop & mobile screenshot |

### Pharmacy (TC-PH)
| ID | Test |
|---|---|
| TC-PH-001 | Nayi dawa add → A–Z list mein sahi jagah |
| TC-PH-002 | Duplicate dawa add karne par rok / warning |
| TC-PH-003 | Dawa naam aur generic se search |
| TC-PH-004 | Company field save aur list mein nazar aaye |
| TC-PH-005 | Units packing (1 Box = 10 Strip = 100 Tablet) |
| TC-PH-006 | Purchase invoice (kai dawaein) → stock barhe |
| TC-PH-007 | Purchase mein bonus / free qty ka sahi hisaab |
| TC-PH-008 | Naya batch purani dawa ke neeche bane (nayi dawa nahi) |
| TC-PH-009 | POS sale → stock kam, receipt print |
| TC-PH-010 | FEFO — qareeb expiry wala batch pehle, zaroorat par agla batch |
| TC-PH-011 | Expired batch bik na sake |
| TC-PH-012 | Stock se zyada bechne par error |
| TC-PH-013 | Strip / Tablet mein khuli sale |
| TC-PH-014 | Discount limit se zyada par rok |
| TC-PH-015 | Udhaar / Partial payment → customer balance |
| TC-PH-016 | "Today's Sold Medicines" — sale ke baad khud update |
| TC-PH-017 | "Today's Sold Medicines" aur "Available Stock" alag sections |
| TC-PH-018 | Low stock alert (dawa ki apni minimum level) |
| TC-PH-019 | Out-of-stock list |
| TC-PH-020 | Near-expiry (90 din) aur Expired list |
| TC-PH-021 | Customer return → stock wapas, Owner approval |
| TC-PH-022 | Supplier return / expired write-off |
| TC-PH-023 | Stock adjustment → Owner approval + wajah |
| TC-PH-024 | Stock zero hone ke baad bhi purani sales mehfooz |
| TC-PH-025 | Daily / Weekly / Monthly / Custom report — totals durust |
| TC-PH-026 | Medicine-wise sales history |
| TC-PH-027 | Staff-wise sales report |
| TC-PH-028 | Profit report (sirf Owner) — asal cost se |
| TC-PH-029 | Excel export — data report se match |
| TC-PH-030 | PDF export — format sahi |
| TC-PH-031 | Daily cash closing — expected cash durust |
| TC-PH-032 | Owner dashboard — live figures database se match |
| TC-PH-033 | Bulk price update (Excel) |
| TC-PH-034 | Opening stock import (Excel template) |
| TC-PH-035 | Do counters par ek saath aakhri stock bechna (locking) |
| TC-PH-036 | Thermal receipt (80mm) + **A4 Professional Invoice** print layouts |
| TC-PH-037 | **Sale Cancellation** → Owner approval ke baad stock usi batch mein wapas + audit log |
| TC-PH-038 | **Owner Daily Staff Activity Summary** — per-staff sales count, purchase entries count, new medicines count |
| TC-PH-039 | **Hold Bill / Resume Bill** + **Clinic Internal Use** stock deduction (without retail sale revenue) |

> Ye list SRS final hone par barhegi. Har naye feature ke saath naye test cases lazmi.

---

## 8. Regression (Har Release / Har Naye Module se Pehle)

1. Saare Playwright tests chalayein
2. Naye screenshots ka **baseline** se muqabla (pixel diff)
3. Koi farq ho → ya bug hai, ya jaan boojh kar tabdeeli (tab naya baseline approve)
4. Test report + evidence folder release ke saath archive

> Ye khaas tor par **naye modules (OPD, Lab, Maternity)** jorte waqt purani Pharmacy ko tootne se bachata hai — dekhein [RISKS_5_YEAR.md](../01-product/RISKS_5_YEAR.md) R-G3.

---

## 9. Hifazati Usool

- Screenshots mein **asal patient ka data nahi** — sirf test / farzi data
- Asal clinic data par testing sirf Owner ki ijazat se
- Evidence folder mein passwords / secrets kabhi nahi
