# Manzar Clinic ERP — Team Roles Guide

> **Project:** Manzar General Clinic & Maternity Home — Medical ERP
> **Client:** Dr. Manzar (Owner), Ahmedpur Sial
> **Approach:** Modular, phase-wise development (Phase 1 = Pharmacy only)
> **Document Version:** 1.0 — 24 Dec 2026

---

## Is document ka istemal kaise karein

Project ka har kaam kisi **ek role** ke tehat hoga. Jab kisi role ka kaam shuru karna ho, to message aise shuru karein:

```
Role: <Role Name>
Task: <kya karna hai>
```

**Misal:**
```
Role: Business Analyst
Task: Phase 1 Pharmacy ka SRS document banao
```

Har role ka kaam **pichle role ke output** par khara hota hai. Tarteeb section 7 mein di gayi hai.

### Status Legend
| Symbol | Matlab |
|---|---|
| ⬜ | Abhi shuru nahi hua |
| 🟨 | Kaam jari hai |
| ✅ | Mukammal |

---

## 1. Planning & Business Roles

### R01 — Product Manager (PM)
**Kaun sambhalega:** Aap (Project Owner)

**Maqsad:** Client ki zaroorat aur budget ke mutabiq sahi cheez sahi waqt par banana.

**Zimmedariyan:**
- Client (Dr. Manzar) se raabta aur requirements lena
- Har phase ka scope final aur **lock** karna (scope creep se bachna)
- Features ki priority tay karna (Must-have / Nice-to-have)
- Har phase ke baad client se approval aur feedback lena
- Change requests ko alag se price karna

**Deliverables:**
- `docs/01-product/ROADMAP.md` — Phases aur modules ka roadmap
- `docs/01-product/SCOPE_PHASE1.md` — Phase 1 ka locked scope
- `docs/01-product/CHANGE_REQUESTS.md` — Client ki naye mutalbaat ka record

**Done jab:** Client ne Phase scope tehreeri tor par approve kar diya ho.

---

### R02 — Business / Domain Analyst
**Kaun sambhalega:** AI

**Maqsad:** Clinic ka asal workflow samajh kar wazeh requirements likhna.

**Zimmedariyan:**
- Client ke data (chat, demo, images, videos) ka analysis
- Workflows likhna: Purchase → Stock → Sale → Report
- Business rules define karna (FEFO, units conversion, udhaar, returns, no-delete)
- Open questions ki list banana aur jawab hasil karna
- User Stories aur Acceptance Criteria likhna

**Deliverables:**
- `docs/02-analysis/CLIENT_DATA_ANALYSIS.md`
- `docs/02-analysis/SRS_PHASE1.md` — Software Requirements Specification
- `docs/02-analysis/BUSINESS_RULES.md`
- `docs/02-analysis/USER_STORIES.md`
- `docs/02-analysis/OPEN_QUESTIONS.md`

**Done jab:** Har feature ke liye wazeh "kya karega" aur "kaise test hoga" likha ho.

---

### R03 — Healthcare Domain Expert
**Kaun sambhalega:** Dr. Manzar / Clinic Staff (AI madad karega)

**Maqsad:** Medical aur pharmacy cheezon ki sehat ki tasdeeq.

**Zimmedariyan:**
- Dawa ke units (Box / Strip / Tablet / Syrup / Injection) ki tasdeeq
- Expiry aur FEFO rules ki tasdeeq
- Baad ke phases mein: Lab tests, results format, Maternity packages, OPD charges
- Patient data privacy ki zaroorat batana

**Deliverables:**
- Business Analyst ke documents par review / approval
- `docs/02-analysis/DOMAIN_GLOSSARY.md` — Medical/Pharmacy terms ki list

**Done jab:** Domain expert ne business rules approve kar diye hon.

---

### R04 — Program / Project Manager
**Kaun sambhalega:** Aap

**Maqsad:** Kaam waqt par aur budget ke andar mukammal karna.

**Zimmedariyan:**
- Milestones aur timeline banana
- Har phase ki delivery aur payment schedule track karna
- Risks ki list aur unka hal
- Weekly progress report

**Deliverables:**
- `docs/01-product/TIMELINE.md`
- `docs/01-product/RISKS.md`
- `docs/01-product/PROGRESS_LOG.md`

**Done jab:** Har milestone ki tareekh aur payment tay ho.

---

## 2. Design Roles

### R05 — UX Researcher
**Kaun sambhalega:** AI + Aap (client se feedback)

**Maqsad:** Asal users ki zaroorat aur mushkilat samajhna.

**Zimmedariyan:**
- User personas: Owner (Dr. Manzar), Pharmacy Staff (Bilal), Lab Staff (Ali), Purchase Staff (Ahmed)
- Har user ka rozana ka kaam (user journey)
- Kam padhe likhe / tez kaam karne wale staff ke liye asaani

**Deliverables:**
- `docs/03-design/PERSONAS.md`
- `docs/03-design/USER_JOURNEYS.md`

**Done jab:** Har user type ka journey map ban jaye.

---

### R06 — UX / UI Designer
**Kaun sambhalega:** AI (optional: professional designer)

**Maqsad:** Asaan, tez aur saaf screens design karna.

**Zimmedariyan:**
- Screens ki list aur wireframes
- Design system: **10 Eye-Comfort Multiple Color Themes (Light + Dark)**, fonts, buttons, tables
- Mobile (Owner) aur Desktop (Staff) dono layouts
- Receipt / Invoice (Thermal 80mm + A4) / Report print layouts
- **Do alag sections:** "Available Medicine Stock" aur "Today's Sold Medicines" (client ki khaas shart)

**Deliverables:**
- `docs/03-design/SCREENS_LIST.md`
- `docs/03-design/WIREFRAMES.md`
- `docs/03-design/DESIGN_SYSTEM.md`
- `docs/03-design/PRINT_LAYOUTS.md`

**Done jab:** Client ne screens ka design approve kar diya ho.

---

## 3. Engineering Roles

### R07 — Tech Lead / Solution Architect
**Kaun sambhalega:** AI

**Maqsad:** Aisa modular system design karna jismein baad ke modules baghair rebuild ke jud sakein.

**Zimmedariyan:**
- Tech stack ka faisla (Frontend, Backend, Database, Hosting)
- Modular architecture: **Core** + plug-in modules (Pharmacy, OPD, Lab, Maternity)
- Module ON/OFF (licensing) system
- Folder structure aur coding standards
- Architecture Decision Records (har bare faisle ki wajah)

**Deliverables:**
- `docs/04-architecture/ARCHITECTURE.md`
- `docs/04-architecture/TECH_STACK.md`
- `docs/04-architecture/MODULE_DESIGN.md`
- `docs/04-architecture/CODING_STANDARDS.md`
- `docs/04-architecture/ADR/` — Decision records

**Done jab:** Architecture document approved ho aur project skeleton tayyar ho.

---

### R08 — Database Engineer
**Kaun sambhalega:** AI

**Maqsad:** Mehfooz, tez aur future-proof database design.

**Zimmedariyan:**
- ERD (Entity Relationship Diagram)
- Core tables: users, roles, permissions, audit_logs, patients, settings
- Pharmacy tables: medicines, companies, batches, suppliers, purchases, sales, sale_items, stock_movements
- Duplicate se bachao (unique rules)
- Soft-delete (record kabhi zaya na ho — stock zero hone par bhi sales history mehfooz)
- Indexes aur performance
- Migrations aur seed data

**Deliverables:**
- `docs/05-database/ERD.md`
- `docs/05-database/DATA_DICTIONARY.md`
- `database/migrations/`
- `database/seeds/`

**Done jab:** Saari Phase 1 requirements database mein cover hon aur migrations chal jayein.

---

### R09 — Backend Engineer
**Kaun sambhalega:** AI

**Maqsad:** Business logic aur APIs banana.

**Zimmedariyan:**
- Authentication (har staff ka alag login, shared account nahi)
- Role-based access control (RBAC)
- Medicine & Batch management (A–Z, search, duplicate check)
- Purchase entry → stock mein izafa
- Sale (POS) → FEFO ke mutabiq stock mein kami
- Stock adjustment (Owner approval ke saath)
- Reports: daily / weekly / monthly / medicine-wise / previous dates
- Excel aur PDF export
- Har action ka automatic audit log (kaun, kab, kya, pehle → baad)

**Deliverables:**
- `backend/` source code
- `docs/06-api/API_REFERENCE.md`

**Done jab:** Saari APIs tested hon aur documentation mukammal ho.

---

### R10 — Frontend Engineer
**Kaun sambhalega:** AI

**Maqsad:** Design ko chalne wali screens mein badalna.

**Zimmedariyan:**
- Login screen
- Owner Dashboard
- Pharmacy POS (tez sale screen, keyboard friendly)
- Available Medicine Stock (A–Z, low / out-of-stock / near-expiry filters)
- Today's Sold Medicines (alag section, live update)
- Purchase & Suppliers
- Reports + Excel/PDF export
- Staff Activity (Owner only)
- Staff accounts management
- Receipt printing
- Mobile responsive

**Deliverables:**
- `frontend/` source code

**Done jab:** Saari screens design ke mutabiq hon aur backend se juri hon.

---

### R11 — Security Engineer
**Kaun sambhalega:** AI

**Maqsad:** Data aur system ki hifazat.

**Zimmedariyan:**
- Password hashing, secure sessions
- Permissions ki sakhti (staff delete nahi kar sakta, profit sirf Owner dekhe)
- Audit log ko tamper-proof banana
- Patient data privacy
- Input validation, common attacks se bachao (SQL injection, XSS)
- Security review checklist

**Deliverables:**
- `docs/07-security/SECURITY_POLICY.md`
- `docs/07-security/SECURITY_CHECKLIST.md`

**Done jab:** Security checklist ke saare points pass hon.

---

### R12 — DevOps / Cloud Engineer
**Kaun sambhalega:** AI + Aap

**Maqsad:** System ko chalu rakhna, mehfooz backup aur asaan updates.

**Zimmedariyan:**
- Hosting ka setup (Cloud / Local / Hybrid — faisla baqi)
- Automatic daily backup aur restore ka tareeqa
- Deployment process (updates baghair data zaya kiye)
- Domain, SSL (agar cloud)
- Monitoring

**Deliverables:**
- `docs/08-devops/DEPLOYMENT_GUIDE.md`
- `docs/08-devops/BACKUP_RESTORE.md`

**Done jab:** System live ho aur backup se restore test ho chuka ho.

---

## 4. Quality Roles

### R13 — QA / Test Engineer
**Kaun sambhalega:** AI + Aap (manual testing)

**Maqsad:** Ye yaqeeni banana ke software bilkul sahi kaam kare.

**Zimmedariyan:**
- Test plan aur test cases
- Stock calculation ki tasdeeq (purchase − sale = remaining)
- Reports ke totals ki tasdeeq
- FEFO sahi batch uthata hai ya nahi
- Permissions test (staff delete / profit na dekh sake)
- Automated tests
- Bug tracking

> 🔒 **Lazmi:** Har cheez ka test **DOM Snapshot + Screenshot** ke saath — dekhein [TESTING_POLICY.md](./09-qa/TESTING_POLICY.md)

**Deliverables:**
- `docs/09-qa/TESTING_POLICY.md` ✅
- `tests/evidence/` — har test ka screenshot + DOM + ARIA + data saboot
- `docs/09-qa/TEST_PLAN.md`
- `docs/09-qa/TEST_CASES.md`
- `docs/09-qa/BUG_LOG.md`
- `tests/` — automated tests

**Done jab:** Saare critical test cases pass hon aur koi open critical bug na ho.

---

### R14 — Data Migration Specialist
**Kaun sambhalega:** AI + Clinic Staff

**Maqsad:** Clinic ka purana data naye system mein sahi tarah dalna.

**Zimmedariyan:**
- Purane stock (register / Excel) ka format samajhna
- Import template (Excel) banana
- Opening stock import aur tasdeeq
- Data cleaning (duplicate naam, ghalat expiry)

**Deliverables:**
- `docs/10-migration/MIGRATION_PLAN.md`
- `templates/opening_stock_template.xlsx`

**Done jab:** Opening stock system mein aa jaye aur physical stock se mil jaye.

---

## 5. Launch & Post-Launch Roles

### R15 — Technical Writer
**Kaun sambhalega:** AI

**Maqsad:** Asaan user manual aur guides.

**Zimmedariyan:**
- User Manual (Urdu + English)
- Har role ke liye quick guide (Owner, Pharmacy Staff, Purchase Staff)
- FAQ

**Deliverables:**
- `docs/11-user-guide/USER_MANUAL.md`
- `docs/11-user-guide/QUICK_GUIDES.md`

**Done jab:** Staff manual parh kar khud kaam kar sake.

---

### R16 — Trainer / Implementation Specialist
**Kaun sambhalega:** Aap

**Maqsad:** Clinic mein software chalu karwana aur staff ko sikhana.

**Zimmedariyan:**
- Clinic mein installation / setup
- Staff accounts banana
- Har staff ki training
- Pehle hafte ki nigrani (go-live support)

**Deliverables:**
- `docs/12-support/TRAINING_CHECKLIST.md`
- `docs/12-support/GO_LIVE_CHECKLIST.md`

**Done jab:** Clinic poori tarah naye system par shift ho jaye.

---

### R17 — Support Engineer
**Kaun sambhalega:** Aap + AI

**Maqsad:** Launch ke baad masail hal karna aur system behtar karna.

**Zimmedariyan:**
- Client ke masail sun'na aur hal karna
- Chhoti tabdeeliyan aur bug fixes
- Release notes
- Agle phase ki tayyari mein feedback dena

**Deliverables:**
- `docs/12-support/SUPPORT_LOG.md`
- `CHANGELOG.md`

**Done jab:** (Musalsal kaam) — har masla record aur hal ho.

---

## 6. Role Assignment Summary

| ID | Role | Zimmedar | Phase 1 mein zaroori? |
|---|---|---|---|
| R01 | Product Manager | Aap | ✅ Haan |
| R02 | Business / Domain Analyst | AI | ✅ Haan |
| R03 | Healthcare Domain Expert | Dr. Manzar / Staff | ✅ Haan |
| R04 | Program / Project Manager | Aap | ✅ Haan |
| R05 | UX Researcher | AI + Aap | 🔸 Mukhtasar |
| R06 | UX / UI Designer | AI | ✅ Haan |
| R07 | Tech Lead / Architect | AI | ✅ Haan |
| R08 | Database Engineer | AI | ✅ Haan |
| R09 | Backend Engineer | AI | ✅ Haan |
| R10 | Frontend Engineer | AI | ✅ Haan |
| R11 | Security Engineer | AI | ✅ Haan |
| R12 | DevOps / Cloud Engineer | AI + Aap | ✅ Haan |
| R13 | QA / Test Engineer | AI + Aap | ✅ Haan |
| R14 | Data Migration Specialist | AI + Staff | ✅ Haan |
| R15 | Technical Writer | AI | ✅ Haan |
| R16 | Trainer / Implementation | Aap | ✅ Haan |
| R17 | Support Engineer | Aap + AI | ✅ Launch ke baad |

---

## 7. Kaam ki Tarteeb (Workflow)

```mermaid
flowchart TD
    A["R01 PM + R02 Analyst: Requirements & Scope"] --> B["R03 Domain Expert: Tasdeeq"]
    B --> C["R05 UX Research + R06 UI Design"]
    B --> D["R07 Architect: Tech Stack & Modular Design"]
    D --> E["R08 Database Engineer: ERD & Schema"]
    C --> F["R10 Frontend Engineer"]
    E --> G["R09 Backend Engineer"]
    G --> F
    F --> H["R11 Security Review"]
    H --> I["R13 QA Testing"]
    I --> J["R14 Data Migration"]
    J --> K["R12 DevOps: Deployment & Backup"]
    K --> L["R15 User Manual + R16 Training"]
    L --> M["Go-Live"]
    M --> N["R17 Support + Agla Phase"]
```

### Phase 1 Progress Tracker

| Step | Role | Kaam | Status |
|---|---|---|---|
| 1 | R02 | Client data analysis | ✅ |
| 1a | R07 | System design review | ✅ |
| 1b | R07 | Solutions document (proposed) | ✅ |
| 1c | R01–R17 | Saare experts ke open questions | ✅ |
| 1d | R07/R12/R11 | 5-saala risk forecast | ✅ |
| 1e | R13 | Testing policy (DOM + Screenshot) | ✅ |
| 2 | R02 | Open questions ke jawab | ⬜ |
| 3 | R01 | Phase 1 scope lock | ⬜ |
| 4 | R02 | SRS + Business Rules | ⬜ |
| 5 | R03 | Domain review / approval | ⬜ |
| 6 | R06 | Screens + 10 Color Themes UI | ✅ |
| 7 | R07 | Architecture + Tech Stack (`TECH_STACK.md`) | ✅ |
| 8 | R08 | Database design (`ERD.md` + `001_init.sql`) | ✅ |
| 9 | R09 / R10 | Development (Core + Pharmacy Backend & React Frontend) | ✅ |
| 10 | R11 | Security review (scrypt, JWT, RBAC, lockout, immutable audit) | ✅ |
| 11 | R13 | Automated API + Playwright DOM/Screenshot Testing (`tests/evidence/v1.0.0/`) | ✅ |
| 12 | R14 | Opening stock import | ⬜ |
| 13 | R12 | Deployment + Backup (`https://manzar-clinic-erp-pk.web.app`) | ✅ |
| 14 | R15 / R16 | Manual + Training | ⬜ |
| 15 | R17 | Go-Live + Support | ⬜ |

---

## 8. Future Phases (Module Roadmap)

| Phase | Module | Note |
|---|---|---|
| 1 | Core + Pharmacy | Abhi — client ne pehle ye maanga hai |
| 2 | Patient Registration + Visit History | Mobile number se search |
| 3 | OPD + Follow-up Reminders | |
| 4 | Laboratory | Tests, results, slip |
| 5 | Maternity / Delivery | Packages, room charges |
| 6 | Combined P&L + Expenses | Poore clinic ka hisaab |

> Har naye phase mein yahi roles dobara isi tarteeb se kaam karenge.

---

## 9. Project ke Usool (Ground Rules)

1. **Code se pehle document** — koi bhi development approved document ke baghair shuru nahi hogi.
2. **Scope lock** — phase ke darmiyan naya feature sirf Change Request ke zariye.
3. **Koi record delete nahi** — sab kuch audit trail mein mehfooz.
4. **Modular design** — har module Core ko tore baghair jure.
5. **Har faisla likha jaye** — ADR / documents mein.
6. **Client approval** — har bare qadam par.
7. **Har cheez ka test DOM Snapshot + Screenshot ke saath** — saboot ke baghair koi feature "Done" nahi.
8. **Har kaam `.md` mein save** — har role ka output `docs/` mein.
