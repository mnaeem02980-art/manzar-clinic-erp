# Open Questions & Discussion Points — Tamam Experts

> **Kis ne banaya:** Saare 17 roles (R01–R17) ka mushtarka review
> **Tareekh:** 24 Dec 2026 · **Version:** 1.0
> **Maqsad:** Phase 1 shuru karne se pehle jo baatein abhi tak discuss **nahi** huin, unki list

**Priority:**
- 🔴 **Blocking** — Phase 1 ka scope / design lock karne se pehle zaroori
- 🟡 **Development ke dauran** — design ya coding ke waqt chahiye
- 🟢 **Baad mein** — launch ke qareeb ya baad

**Kis se poochna:** 👨‍⚕️ Client (Dr. Manzar) · 🧑‍💻 Aap (internal faisla)

> Pehle se discuss ho chuke points (Udhaar, Hosting, Supplier ledger, Units, Returns, Approval, Cash closing, Language, Printer, Opening stock) [SOLUTIONS.md](../04-architecture/SOLUTIONS.md) ke Section C/F mein hain. Yahan sirf **naye** points hain.

---

## R01 — Product Manager

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| PM-1 | **Phase 1 ki qeemat (quotation)** aur baad ke modules ki andazi qeemat | Client ne budget ka masla bataya; pehle se wazeh ho | 🧑‍💻 → 👨‍⚕️ | 🔴 |
| PM-2 | **Payment milestones** (maslan 40% advance, 30% demo par, 30% go-live par) | Cash flow aur bharosa | 🧑‍💻 → 👨‍⚕️ | 🔴 |
| PM-3 | **Agreement / Contract** — scope, change request ka rate, warranty, AMC | Baad ke jhagron se bachao | 🧑‍💻 → 👨‍⚕️ | 🔴 |
| PM-4 | **Source code aur data ki milkiyat** — kiska hoga? Client chhor de to data export milega? | Lambe arse ke taalluq ke liye wazahat | 🧑‍💻 → 👨‍⚕️ | 🔴 |
| PM-5 | **Acceptance / Sign-off ka tareeqa** — kab Phase 1 "mukammal" mana jayega | Payment aur delivery ka faisla | 🧑‍💻 → 👨‍⚕️ | 🔴 |

## R02 — Business Analyst

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| BA-1 | **Discount ke usool** — kaun de sakta hai? Zyada se zyada kitna %? Item par ya poore bill par? | Staff ka ghalat discount = nuqsan | 👨‍⚕️ | 🔴 |
| BA-2 | **Distributor ka Bonus / Free qty** (maslan 10+1) aur trade discount | Asal cost aur profit isi se nikalta hai — Pakistan mein bohat aam | 👨‍⚕️ | 🔴 |
| BA-3 | **Clinic ka andaruni istemal** — OPD / Delivery mein istemal hone wali dawa (bechi nahi jati) | Maternity home mein lazmi; warna stock kabhi nahi milega | 👨‍⚕️ | 🔴 |
| BA-4 | **Surgical / Non-medicine items** — gloves, cannula, drip, syringe, cotton, baby items | Stock mein sirf dawa nahi; design par asar | 👨‍⚕️ | 🔴 |
| BA-5 | **Sale price ka usool** — MRP se zyada/kam bech sakte hain? Staff price badal sakta hai? | Price control | 👨‍⚕️ | 🔴 |
| BA-6 | **Hold bill** — ek waqt mein 2–3 customer ke bill khule rakhna | Rush ke waqt zaroorat | 👨‍⚕️ | 🟡 |
| BA-7 | **Generic / Formula se search** (sirf naam nahi) | Doctor formula likhe to dawa dhoondna | 👨‍⚕️ | 🟡 |
| BA-8 | **Rack / Shelf number** dawa ke saath | Dawa jaldi milna | 👨‍⚕️ | 🟡 |
| BA-9 | **Rounding** — bill paise mein ya poore rupee mein | Cash closing ka farq | 👨‍⚕️ | 🟡 |
| BA-10 | **Shifts** — subah/shaam alag staff? Shift-wise closing? | Cash ki zimmedari | 👨‍⚕️ | 🟡 |

## R03 — Healthcare Domain Expert

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| DE-1 | **Controlled / Narcotic dawaon ka register** (DRAP qawaneen) | Qanooni zaroorat — alag record, prescription lazmi | 👨‍⚕️ | 🔴 |
| DE-2 | **Medicine Master Data kahan se aayega?** Hazaron dawaein kaun darj karega? | Sab se bara manual kaam; waqt aur kharcha | 👨‍⚕️ + 🧑‍💻 | 🔴 |
| DE-3 | **Fridge items** (insulin, vaccines, oxytocin waghaira) ka alag nishan | Maternity mein aam; storage ka khayal | 👨‍⚕️ | 🟡 |
| DE-4 | **Prescription-only dawaein** — bina parchi bechna mana? | Qanooni / ikhlaqi | 👨‍⚕️ | 🟡 |
| DE-5 | **Pharmacy license number** receipt par | Qanooni zaroorat ho sakti hai | 👨‍⚕️ | 🟡 |

## R04 — Program / Project Manager

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| PG-1 | **Client ki deadline** — kab tak chahiye? | Timeline banana | 👨‍⚕️ | 🔴 |
| PG-2 | **Client side par faisla kaun karega?** (sirf Dr. Manzar?) | Approvals mein der na ho | 👨‍⚕️ | 🔴 |
| PG-3 | **Raabte ka tareeqa** — WhatsApp group, haftawar demo / update | Wazeh communication | 🧑‍💻 → 👨‍⚕️ | 🟡 |
| PG-4 | **Risks** — payment mein der, data entry mein der, requirement badalna | Pehle se hal tay | 🧑‍💻 | 🟡 |

## R05 — UX Researcher

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| UX-1 | **3 WhatsApp videos** — ✅ **Reviewed** (dekhein `CLIENT_DATA_ANALYSIS.md`: 10 themes, Thermal+A4 print, Owner approval, Daily staff summary, Lab/Budget) | Resolved | 🧑‍💻 | ✅ |
| UX-2 | **Staff ki computer / English ki maharat** | Design kitna asaan ho | 👨‍⚕️ | 🔴 |
| UX-3 | **Rush ke waqt kitne customer / ghanta?** | POS ki speed ka design | 👨‍⚕️ | 🟡 |
| UX-4 | **Owner zyada tar mobile par dekhenge ya computer?** | Dashboard ka layout | 👨‍⚕️ | 🟡 |
| UX-5 | **Mojooda kaam ka tareeqa** — abhi register par kaise kaam hota hai? (photo / video) | Asal masail pata chalein | 👨‍⚕️ | 🟡 |

## R06 — UX / UI Designer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| UI-1 | **Clinic ka logo, pura naam, address, phone** | Receipt, reports, login screen | 👨‍⚕️ | 🟡 |
| UI-2 | **Receipt par kya likha ho?** (return policy, license #, shukriya message) | Print design | 👨‍⚕️ | 🟡 |
| UI-3 | **10 Color Themes (Light + Dark)** — ✅ **Confirmed for Phase 1** (demo video mein client se 10 options ka waada kiya gaya tha; CSS tokens se clean & fast) | Client satisfaction + eye comfort | 🧑‍💻 → 👨‍⚕️ | ✅ |
| UI-4 | **Computer ki screen size** | Layout | 👨‍⚕️ | 🟡 |

## R07 — Tech Lead / Architect

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| AR-1 | **Aap kaunsi technology jante hain / maintain kaun karega?** | Stack wahi ho jo aap baad mein khud chala sakein | 🧑‍💻 | 🔴 |
| AR-2 | **Mustaqbil mein doosri branch?** | Multi-branch design abhi se ya nahi | 👨‍⚕️ | 🔴 |
| AR-3 | **Final Tech Stack** (proposed: Next.js + NestJS + PostgreSQL) | AR-1 ke baad | 🧑‍💻 | 🔴 |

## R08 — Database Engineer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| DB-1 | **Data kitne saal mehfooz rakhna hai?** (hamesha?) | Storage aur archive | 👨‍⚕️ | 🟡 |
| DB-2 | **Andazan kitni dawaein / batches / rozana bills** | Performance planning | 👨‍⚕️ | 🟡 |
| DB-3 | **Family ka shared mobile number** — ek number par kai patients | Patient pehchan ka design | 👨‍⚕️ | 🟡 |

## R09 — Backend Engineer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| BE-1 | **Barcode scanner** — dawaon ke barcode se sale? | POS ki speed; hardware | 👨‍⚕️ | 🔴 |
| BE-2 | **WhatsApp / SMS alerts** — Owner ko roz ki sale, low stock, expiry | Client ko bohat pasand aa sakta hai; kharcha | 👨‍⚕️ | 🟡 |
| BE-3 | **FBR / Sales Tax** — POS integration ya tax ki zaroorat? | Qanooni; design par asar | 👨‍⚕️ | 🔴 |

## R10 — Frontend Engineer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| FE-1 | **Keyboard shortcuts** POS ke liye (F2 search, F9 save...) | Tez billing | 🧑‍💻 | 🟡 |
| FE-2 | **Owner ke mobile par app jaisa install** (PWA) | Asaan rasai | 🧑‍💻 → 👨‍⚕️ | 🟢 |
| FE-3 | **Direct print** (har dafa print dialog na aaye) | Speed; printer model par munhasir | 🧑‍💻 | 🟡 |

## R11 — Security Engineer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| SE-1 | **Kya staff khareed qeemat / profit dekh sake?** | Demo mein staff ko buy price nazar aati hai | 👨‍⚕️ | 🔴 |
| SE-2 | **Owner password bhool jaye to?** Recovery ka tareeqa | Lock-out se bachao | 🧑‍💻 → 👨‍⚕️ | 🟡 |
| SE-3 | **Staff sirf clinic ke computer se login kare?** | Ghar se data na chheda jaye | 👨‍⚕️ | 🟡 |
| SE-4 | **Counter par auto-logout** (maslan 10 min) | Doosra staff kisi aur ke naam se kaam na kare | 👨‍⚕️ | 🟡 |

## R12 — DevOps / Cloud Engineer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| DO-1 | **Load shedding / bijli** — UPS hai? | Achanak band hone se data kharab ho sakta hai | 👨‍⚕️ | 🔴 |
| DO-2 | **Computer ki specs** (RAM, Windows, hard disk) | Local server ho to zaroori | 👨‍⚕️ | 🟡 |
| DO-3 | **Hosting / domain ka mahana kharcha kaun dega?** | Contract mein wazeh | 🧑‍💻 → 👨‍⚕️ | 🔴 |
| DO-4 | **Backup kahan?** (Google Drive / cloud) aur kitni dafa | Data ki hifazat | 🧑‍💻 → 👨‍⚕️ | 🟡 |
| DO-5 | **Remote support** (AnyDesk waghaira) ki ijazat | Door se masla hal | 👨‍⚕️ | 🟢 |

## R13 — QA / Test Engineer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| QA-1 | **Client testing (UAT) ka waqt** — kitne din? | Sign-off se pehle | 👨‍⚕️ | 🟡 |
| QA-2 | **Parallel run** — 1 hafta register + software saath chalayein? | Ghalti ka pata, bharosa | 👨‍⚕️ | 🟡 |

## R14 — Data Migration Specialist

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| DM-1 | **Kitni dawaein abhi stock mein?** (100 / 500 / 2000?) | Data entry ka waqt | 👨‍⚕️ | 🔴 |
| DM-2 | **Data entry kaun karega?** (clinic staff / aap / alag charges) | Waqt aur kharcha | 🧑‍💻 → 👨‍⚕️ | 🔴 |
| DM-3 | **Stock count ka din** — physical ginti ke din sale band? | Opening stock sahi ho | 👨‍⚕️ | 🟢 |

## R15 — Technical Writer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| TW-1 | **Likha hua manual ya Urdu video tutorials?** | Staff ke liye video zyada asaan | 👨‍⚕️ | 🟢 |

## R16 — Trainer / Implementation

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| TR-1 | **Training clinic par ya online?** Kitne staff? | Planning aur safar ka kharcha | 👨‍⚕️ | 🟢 |
| TR-2 | **Go-live ki tareekh** — mahine ki 1 tareekh behtar (hisaab saaf) | Clean accounts | 👨‍⚕️ | 🟢 |

## R17 — Support Engineer

| # | Point | Kyun zaroori | Kis se | Priority |
|---|---|---|---|---|
| SU-1 | **Free warranty kitni?** (maslan 3 mahine bug fixing) | Contract | 🧑‍💻 → 👨‍⚕️ | 🔴 |
| SU-2 | **AMC (salana maintenance fee)** | Lambe arse ki aamdani / support | 🧑‍💻 → 👨‍⚕️ | 🟡 |
| SU-3 | **Bug vs naya feature ki tareef** | Free kya, paid kya | 🧑‍💻 | 🔴 |
| SU-4 | **Support ke ghante / jawab ka waqt** | Tawaqqo wazeh | 🧑‍💻 → 👨‍⚕️ | 🟡 |

---

## Khulasa

| Priority | Tadad |
|---|---|
| 🔴 Blocking | 28 |
| 🟡 Development ke dauran | 32 |
| 🟢 Baad mein | 6 |
| **Total** | **66** |

### Top 10 — Jo abhi tak bilkul discuss nahi hue aur design badal sakte hain

1. **Clinic ka andaruni istemal** (OPD / Delivery mein dawa) — BA-3
2. **Surgical / non-medicine items** — BA-4
3. **Distributor bonus / free qty** — BA-2
4. **Controlled dawaon ka register** — DE-1
5. **Medicine master data entry kaun karega** — DE-2, DM-1, DM-2
6. **Staff khareed qeemat dekhe ya nahi** — SE-1
7. **Discount ke usool** — BA-1
8. **FBR / Tax** — BE-3
9. **Aapki technology / maintain kaun karega** — AR-1
10. **Qeemat, milestones, contract, warranty** — PM-1 to PM-5, SU-1

---

## A. Client ko bhejne ke liye Sawalnama (Asaan zaban)

> Ye list seedha Dr. Manzar ko WhatsApp kar sakte hain.

**Pharmacy ka kaam**
1. Kya clinic mein OPD / delivery ke liye pharmacy se dawa istemal hoti hai (jo bechi nahi jati)?
2. Kya gloves, drip, cannula, syringe jaisi surgical cheezein bhi pharmacy se bikti hain?
3. Distributor bonus (maslan 10+1) ya discount dete hain?
4. Staff kitna discount de sakta hai? Kya discount ke liye aapki ijazat chahiye?
5. Kya staff ko dawa ki khareed qeemat aur munafa nazar aana chahiye?
6. Kya controlled / narcotic dawaein bhi rakhte hain?
7. Dawa khuli (strip / tablet) bhi bikti hai?
8. Andazan kitni qism ki dawaein stock mein hain?
9. Udhaar par dawa dete hain?
10. Distributor ko payment baad mein karte hain (udhaar)?

**Clinic ka mahol**
11. Clinic mein internet kaisa hai?
12. Kitne computer hain? UPS hai?
13. Thermal receipt printer hai? Barcode scanner chahiye?
14. Subah / shaam alag staff aata hai?
15. Staff ko computer chalana aata hai? Software English mein chalega ya Urdu?
16. Mustaqbil mein doosri branch kholne ka irada hai?

**Doosri baatein**
17. Software kab tak chahiye?
18. Roz ki sale aur low stock ka WhatsApp message aapko chahiye?
19. Sales tax / FBR ka koi masla hai?
20. Logo, clinic ka pura address, phone aur pharmacy license number bhej dein.

---

## B. Aapke (Internal) Faisle

| # | Faisla | Mutalliqa point |
|---|---|---|
| 1 | Aap kaunsi technology jante hain? Kaun maintain karega? | AR-1 |
| 2 | Phase 1 ki qeemat aur payment milestones | PM-1, PM-2 |
| 3 | Contract: warranty, AMC, change request rate, code ki milkiyat | PM-3, PM-4, SU-1, SU-2 |
| 4 | Bug vs feature ki tareef | SU-3 |
| 5 | Medicine data entry ki zimmedari aur charges | DM-2 |
| 6 | Hosting kharcha kaun dega | DO-3 |
| 7 | 3 videos ka content mujhe batana | UX-1 |
