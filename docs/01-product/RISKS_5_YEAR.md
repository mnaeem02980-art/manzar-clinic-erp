# 5-Year Risk Forecast (2027 – 2031)

> **Roles:** R07 Architect · R12 DevOps · R11 Security · R01 PM · R17 Support (mushtarka review)
> **Tareekh:** 24 Dec 2026 · **Version:** 1.0
> **Maqsad:** Agle 5 saal mein jo masail aa sakte hain unki pehle se pehchan, aur **abhi design mein** unka hal shamil karna

**Imkaan (Likelihood):** 🔺 Zyada · 🔸 Darmiyana · 🔹 Kam
**Asar (Impact):** 🔴 Shadeed · 🟠 Zyada · 🟡 Darmiyana

---

## 1. Saal-ba-Saal Khaka (Timeline)

```mermaid
flowchart LR
    Y1["2027: Launch + Pharmacy<br/>Data entry ghaltiyan, staff ki mazahmat, printer/bijli"] --> Y2["2028: OPD + Lab modules<br/>Integration bugs, duplicate patients, data barhna"]
    Y2 --> Y3["2029: Maternity + P&L<br/>Framework updates, FBR/qanooni tabdeeli, branch ki demand"]
    Y3 --> Y4["2030: Hardware tabdeeli<br/>Tech debt, mobile app demand, security khatre"]
    Y4 --> Y5["2031: Purana data archive<br/>Upgrade / re-platform ka dabao, contract renewal"]
```

| Saal | Mutawaqqa Halaat | Sab se bare masail |
|---|---|---|
| **2027 (Saal 1)** | Pharmacy live | Opening stock ghalat, dawaon ke duplicate naam, staff ka purane register par wapas jana, printer/UPS masail, shuru ke bugs |
| **2028 (Saal 2)** | OPD + Lab add | Naye modules se purana data tootna, ek patient ke kai record, reports slow hona shuru, pehla staff tabdeel |
| **2029 (Saal 3)** | Maternity + Combined P&L | Node/Next.js/PostgreSQL ke purane versions ki support khatam, FBR/DRAP ke naye qawaneen, doosri branch ki khwahish |
| **2030 (Saal 4)** | System bhari | Clinic ke PC / hard disk kharab, code mein tech debt, mobile app ki demand, fraud / security ke waqiat |
| **2031 (Saal 5)** | Mature system | 5 saal ka data (archive zaroori), bara upgrade ya naya platform, AMC / contract dobara tay karna |

---

## 2. Data Growth ka Andaza

| Cheez | Rozana | 1 Saal | 5 Saal |
|---|---|---|---|
| Pharmacy bills | ~150 | ~55,000 | ~2.7 lakh |
| Bill items (sale_items) | ~450 | ~1.6 lakh | ~8.2 lakh |
| Stock movements | ~550 | ~2 lakh | ~10 lakh |
| Audit log entries | ~1,500 | ~5.5 lakh | ~27 lakh |
| Patients (OPD/Lab ke baad) | ~40 naye | ~15,000 | ~60,000+ |
| Lab results / attachments | — | — | GBs (agar reports/images save hon) |

> PostgreSQL ke liye ye **chhota data** hai — lekin **ghalat design** (indexes nahi, har report poori table parhe) ho to Saal 3 tak reports slow ho jayengi.

---

## 3. Risk Register (Tafseel)

### A. Data & Performance

| # | Masla | Imkaan | Asar | Abhi se Hal (Design mein) |
|---|---|---|---|---|
| R-A1 | Reports aur search **slow** hona | 🔸 | 🟠 | Sahi **indexes**, date-range queries, **daily summary tables** (har din ka total pehle se calculate) |
| R-A2 | Backup ka size bara, backup fail | 🔸 | 🔴 | Incremental backup, **backup ki kamyabi ka alert**, mahana **restore test** |
| R-A3 | Purana data system bhari kare | 🔹 | 🟡 | Saal 4–5 mein **archive** (data mitega nahi, alag rakha jayega) |
| R-A4 | Waqt ke saath **stock mismatch** (physical vs system) | 🔺 | 🟠 | Stock Ledger + **mahana / 3-mahi stock audit** feature + farq ki report |

### B. Data Quality

| # | Masla | Imkaan | Asar | Abhi se Hal |
|---|---|---|---|---|
| R-B1 | **Duplicate dawaein** (Panadol, panadol, Panadol 500) | 🔺 | 🟠 | Unique rule + naam normalize + "milti julti dawa" suggestion + Owner ka **merge tool** |
| R-B2 | **Duplicate patients** (shared family number) | 🔺 | 🟠 | Patient ID + mobile + naam se match; merge tool (Phase 2) |
| R-B3 | Ghalat expiry / qeemat entry | 🔺 | 🟡 | Validation (expiry purani nahi, sale price < cost par warning), audit |
| R-B4 | **DRAP ki qeemat tabdeeli** — sainkron dawaon ki qeemat ek saath badalna | 🔺 | 🟠 | **Bulk price update** (Excel se), purani sales par purani qeemat mehfooz |

### C. Technology Purani Hona

| # | Masla | Imkaan | Asar | Abhi se Hal |
|---|---|---|---|---|
| R-C1 | Node.js / Next.js / NestJS ke versions ki **support khatam** (har ~2–3 saal) | 🔺 | 🟠 | Sirf **LTS versions**; har 6 mahine dependency update; salana upgrade plan (AMC mein) |
| R-C2 | PostgreSQL version ki support khatam (~5 saal) | 🔸 | 🟡 | Saal 4 mein planned upgrade |
| R-C3 | Libraries mein **security khamiyan** | 🔺 | 🟠 | Automatic vulnerability scan (npm audit / Dependabot) |
| R-C4 | Clinic ke PC par **purana Windows** (Windows 10 ki support Oct 2025 mein khatam ho chuki) | 🔺 | 🟠 | Minimum requirement likhwayein; web-based system (browser par chale) |
| R-C5 | Browser / printer driver tabdeeli se print kharab | 🔸 | 🟡 | Standard PDF/HTML print, printer-independent layout, **screenshot regression tests** |

### D. Hardware & Infrastructure

| # | Masla | Imkaan | Asar | Abhi se Hal |
|---|---|---|---|---|
| R-D1 | **Hard disk / PC kharab** (local server) | 🔺 | 🔴 | Rozana **off-site (cloud) backup**; SSD; 1 ghante mein naye PC par restore ka tareeqa likha ho |
| R-D2 | **Load shedding** se data kharab | 🔺 | 🟠 | UPS lazmi; database transactions (aadha data save na ho) |
| R-D3 | PC **chori** / ransomware | 🔹 | 🔴 | Disk encryption, off-site backup, strong passwords |
| R-D4 | Internet band (cloud ho to) | 🔺 | 🟠 | Hosting faisla (C7); Local + Cloud Backup tajweez |
| R-D5 | **Domain / SSL / hosting / backup subscription expire** | 🔸 | 🔴 | Renewal calendar + 30 din pehle alert; auto-renew |

### E. Security & Fraud

| # | Masla | Imkaan | Asar | Abhi se Hal |
|---|---|---|---|---|
| R-E1 | Staff **password share** karein | 🔺 | 🟠 | Auto-logout, device restriction, audit mein device/IP |
| R-E2 | **Staff fraud** — bill ke baghair sale, jaali return, zyada discount, stock adjustment | 🔸 | 🔴 | Owner approval (returns/adjustments), discount limit, **mismatch reports**, daily cash closing, append-only audit |
| R-E3 | Staff chhor jaye, account active rahe | 🔺 | 🟡 | Owner ka "Deactivate" button; inactive account alert |
| R-E4 | **Owner password bhool jaye / kho jaye** | 🔸 | 🔴 | Recovery ka tareeqa (2nd admin / recovery code) pehle se tay |
| R-E5 | Patient data leak | 🔹 | 🔴 | Role-based access, encryption, sirf zaroori staff ko patient data |

### F. Qanooni / Regulatory

| # | Masla | Imkaan | Asar | Abhi se Hal |
|---|---|---|---|---|
| R-F1 | **FBR POS integration** pharmacies par lazmi ho jaye | 🔸 | 🟠 | Invoice design FBR-compatible (unique invoice #, tax fields optional) |
| R-F2 | **DRAP** — controlled drugs register / record ke naye qawaneen | 🔸 | 🟠 | Controlled flag + alag register report |
| R-F3 | **Personal Data Protection** qanoon (patient data) | 🔸 | 🟠 | Consent, access logs, data export / delete policy |
| R-F4 | E-prescription / digital health record ki shart | 🔹 | 🟡 | Modular design — naya module jor sakein |

### G. Business / Project

| # | Masla | Imkaan | Asar | Abhi se Hal |
|---|---|---|---|---|
| R-G1 | **Scope creep** — har mahine naye features | 🔺 | 🟠 | Change Request process + paid features |
| R-G2 | Client ki **payment mein der** / AMC na dena | 🔸 | 🟠 | Milestone payments, contract, module licensing (ON/OFF) |
| R-G3 | **Naye modules jorne par purana data / feature toote** | 🔺 | 🔴 | Core + Modules design, **database migrations**, **full regression testing (screenshots ke saath)** har release se pehle |
| R-G4 | **Doosri branch** ki demand | 🔸 | 🟠 | Abhi se `branch_id` har bari table mein (chahe ek hi branch ho) |
| R-G5 | Mobile app / patient app ki demand | 🔸 | 🟡 | API-first backend (baad mein mobile app usi API se) |
| R-G6 | WhatsApp / SMS API ki qeematein / qawaneen badalna | 🔸 | 🟡 | Notification layer alag; provider badalna aasan |

### H. Log (People)

| # | Masla | Imkaan | Asar | Abhi se Hal |
|---|---|---|---|---|
| R-H1 | **Developer (aap) dastyab na hon** — "bus factor" | 🔸 | 🔴 | Mukammal documentation (yahi `docs/`), saaf code, coding standards, test suite |
| R-H2 | **Naya staff** — training dobara | 🔺 | 🟡 | Urdu video tutorials, in-app help |
| R-H3 | Staff software chhor kar register par wapas | 🔸 | 🟠 | Asaan UI, tez POS, Owner ki taraf se lazmi istemal |
| R-H4 | Support load barhna (bohat calls) | 🔸 | 🟡 | FAQ, ghaltiyon ke wazeh messages, error logging |

---

## 4. Top 10 — Jo Phase 1 ke Design mein **abhi** shamil karna hai

| # | Design Faisla | Kis risk se bachata hai |
|---|---|---|
| 1 | Har bari table mein `branch_id` | R-G4 |
| 2 | Daily summary tables + sahi indexes | R-A1 |
| 3 | Rozana off-site backup + backup alert + mahana restore test | R-A2, R-D1, R-D3 |
| 4 | Bulk price update (Excel) | R-B4 |
| 5 | Medicine / patient **merge tool** | R-B1, R-B2 |
| 6 | Stock audit (physical count) feature | R-A4, R-E2 |
| 7 | FBR-compatible invoice structure | R-F1 |
| 8 | API-first backend | R-G5 |
| 9 | Owner account recovery ka tareeqa | R-E4 |
| 10 | **Har feature ka DOM + Screenshot test** (regression) | R-G3, R-C5, R-H1 |

---

## 5. Lambe Arse ka Maintenance Calendar (AMC mein shamil karne ki tajweez)

| Kab | Kaam |
|---|---|
| Rozana | Automatic backup + kamyabi ka check |
| Haftawar | Error logs ka review |
| Mahana | Backup se restore test; security updates |
| 3-mahi | Stock audit report; dependency updates; full regression test (screenshots) |
| 6-mahi | Performance review (reports ki speed) |
| Salana | Bari version updates; domain/SSL/hosting renewal; contract/AMC renewal; security review |
| Saal 4–5 | Data archive; PostgreSQL upgrade; platform ka jaiza |
