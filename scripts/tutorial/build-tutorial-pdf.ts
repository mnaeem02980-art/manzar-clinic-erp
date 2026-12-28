import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const SHOTS_DIR = path.resolve(process.cwd(), 'scripts/tutorial/shots');
const HTML_OUT = path.resolve(process.cwd(), 'scripts/tutorial/manzar-clinic-tutorial.html');
const PDF_OUT = 'C:\\Users\\AGPKOHAT\\Downloads\\sampe pdf\\Manzar_Clinic_ERP_Complete_A_to_Z_User_Tutorial_Guide.pdf';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error('Chrome/Edge not found.');

interface TutorialPage {
  step: number;
  chapter: string;
  headerBadge: string;
  title: string;
  rightPill: string;
  pillColor: string;
  purpose: string;
  tabPath: string;
  bullets: string[];
  outcome: string;
  shot: string;
  isPortrait?: boolean;
  legends: Array<{ kind: 'tab' | '1' | '2' | '3'; text: string }>;
  note: string;
}

const PAGES: TutorialPage[] = [
  // ==================== CHAPTER 1: LOGIN, THEMES & NAVIGATION ====================
  {
    step: 1,
    chapter: 'Chapter 1: Shuruaat — Portal Open Karna & Login',
    headerBadge: 'PORTAL LOGIN',
    title: 'Clinic ERP Portal Open Karna Aur Apne Personal Account Se Login Karna',
    rightPill: 'Login & Start',
    pillColor: '#0d9488',
    purpose: 'Manzar General Clinic & Maternity Home ERP online cloud portal par chalta hai. Har staff (Owner, Pharmacist, Purchase Staff) apne alag username aur password se mobile, laptop ya computer par login kar sakta hai.',
    tabPath: 'BROWSER > https://manzar-clinic-erp-pk.web.app',
    bullets: [
      '<b>Browser mein Link Kholein:</b> Chrome ya Edge mein <code>https://manzar-clinic-erp-pk.web.app</code> open karein. Oopar right side par <b>1-Click Display Mode</b> (Nishan 1) se login se pehle bhi screen ka rang badal sakte hain.',
      '<b>Apna Username & Password Likhein (Nishan 2):</b> Owner ke liye <code>owner</code> / <code>Owner@123</code>, Pharmacist ke liye <code>bilal</code> / <code>Bilal@123</code>, aur Purchase Staff ke liye <code>ahmed</code> / <code>Ahmed@123</code> enter karein.',
      '<b>Sign In Button Dabayein (Nishan 3):</b> Click karte hi aapka dashboard foran khul jayega aur Cloud Firestore live sync connect ho jayega.',
    ],
    outcome: 'Login hote hi aapke role ke mutabiq aapka apna Dashboard khul jata hai aur har entry/sale par aapka naam automatically tag hone lagta hai.',
    shot: '01-login-screen.png',
    legends: [
      { kind: '1', text: '1: 1-Click Color Mode' },
      { kind: '2', text: '2: Username & Password' },
      { kind: '3', text: '3: Sign In Button' },
    ],
    note: 'Har staff ko uska apna alag login dein — kabhi bhi ek hi password do logon mein share na karein taake Owner ko poora hisab maloom rahe.',
  },
  {
    step: 2,
    chapter: 'Chapter 1: Security & Account Protection',
    headerBadge: 'SECURITY GUARD',
    title: 'Ghalat Password Par 5-Attempt Lockout Aur Account Security Protection',
    rightPill: 'Auth Security',
    pillColor: '#dc2626',
    purpose: 'Clinic ke hisab-kitab aur stock ko ghair-mutaliqa afrad se mehfooz rakhne ke liye system mein smart password protection aur auto-lockout shamil hai.',
    tabPath: 'LOGIN SCREEN > Security Alert',
    bullets: [
      '<b>Ghalat Password Warning (Nishan 1):</b> Agar koi ghalat password dale to foran laal rang ka alert aata hai aur baqi bache hue attempts batata hai. 5 ghalat koshishon par account 15 minute ke liye lock ho jata hai.',
      '<b>Audit Trail Mein Record:</b> Har ghalat login koshish Owner ke permanent Audit Trail mein time ke sath save ho jati hai.',
      '<b>Quick Demo Buttons (Nishan 2):</b> Training ya testing ke dauran aap neeche diye gaye staff cards par 1 click kar ke username/password auto-fill bhi kar sakte hain.',
    ],
    outcome: 'Clinic ka data har waqt mehfooz rehta hai; agar koi staff account lock ho jaye to Owner "Staff Logins & Owner Audit" se 1 click par unlock ya password reset kar sakta hai.',
    shot: '02-login-security-lockout.png',
    legends: [
      { kind: '1', text: '1: 5-Attempt Lockout Alert' },
      { kind: '2', text: '2: Quick Staff Selector' },
    ],
    note: '30 minute tak screen par koi kaam na hone ki soorat mein system security ke liye khud-ba-khud Auto-Logout kar deta hai (Owner iska time settings se badal sakta hai).',
  },
  {
    step: 3,
    chapter: 'Chapter 1: Eye-Comfort Complete Color Themes',
    headerBadge: '10 DISPLAY MODES',
    title: '1-Click Display Mode Button — 10 Mukammal Light Aur Dark Color Themes',
    rightPill: '10 Color Modes',
    pillColor: '#7c3aed',
    purpose: 'Din bhar aur raat ki duty par aankhon ko sukoon dene ke liye 10 mukammal color themes (7 Light + 3 Dark) shamil hain jo 1 click par poori screen ka rang badal deti hain.',
    tabPath: 'TOP HEADER BAR > Display Mode Button',
    bullets: [
      '<b>1-Click Color Change (Nishan 1):</b> Oopar top-right mein <b>Display Mode</b> button par click karein — poora sidebar, background, cards, buttons aur highlights foran agle theme par shift ho jayenge!',
      '<b>Direct Theme Menu (Nishan 2):</b> Button ke sath chhote arrow (▼) par click karein to saare 10 themes (Medical Teal, Soft Sage, Warm Paper, Clinic Sky, Warm Sand, Royal Navy, Soft Indigo, Night Obsidian, Slate Dark, Forest Dark) ki list khul jati hai.',
      '<b>Har Staff Ki Apni Pasand Save:</b> Jo theme aap chunein ge wo aapke account par hamesha ke liye save ho jati hai — agle din login par wahi theme khulegi.',
    ],
    outcome: 'Subah/dopehar ke liye Light themes (Medical Teal, Warm Paper, Warm Sand) aur raat ki duty ke liye Dark themes (Night Obsidian, Forest Dark) aankhon ki thakan bilkul khatam kar deti hain.',
    shot: '03-display-mode-10-themes.png',
    legends: [
      { kind: '1', text: '1: 1-Click Next Color Mode' },
      { kind: '2', text: '2: 10 Light & Dark Themes List' },
    ],
    note: 'Chahe aap Dark Mode mein kaam kar rahe hon, jab bhi aap koi Invoice ya Report Print/PDF kareinge to kagaz hamesha saaf safed (pure white) print hoga!',
  },
  {
    step: 4,
    chapter: 'Chapter 1: Main Sidebar & Live Cloud Sync',
    headerBadge: 'CLOUD & OFFLINE',
    title: 'Sidebar Navigation, Live Cloud Sync Indicator Aur Safe Sign Out',
    rightPill: 'Fixed Sidebar',
    pillColor: '#0284c7',
    purpose: 'Left Sidebar hamesha screen par apni jagah fixed rehta hai (scroll karne par gayab nahi hota) taake aap 1 click par kisi bhi module mein foran ja sakein.',
    tabPath: 'LEFT SIDEBAR > Tamam Modules',
    bullets: [
      '<b>Cloud Firestore Live Sync Badge (Nishan 1):</b> Sabz (Green) dot ka matlab hai data real-time Google Cloud par mehfooz ho raha hai. Agar clinic ka internet band bhi ho jaye to yeh "Offline Cache · Auto-Sync" dikhata hai aur billing rukti nahi!',
      '<b>Main Modules Menu (Nishan 2):</b> 3 saaf hisson mein taqseem: <b>OVERVIEW</b> (Dashboard), <b>PHARMACY MODULE</b> (POS, Today\'s Sold, Stock, Purchases), aur <b>CONTROL & REPORTS</b> (Reports, Staff Logins & Audit).',
      '<b>Staff Identity & Sign Out (Nishan 3):</b> Sabse neeche aapka naam aur role (maslan Dr. Manzar · OWNER) dikhta hai. Duty khatam hone par <b>Sign Out</b> zaroor karein.',
    ],
    outcome: 'Aap 50 millisecond (palak jhapakte) mein ek section se doosre section mein ja sakte hain — bina page reload ya loading wait ke!',
    shot: '04-sidebar-cloud-sync.png',
    legends: [
      { kind: '1', text: '1: Live Cloud / Offline Status' },
      { kind: '2', text: '2: ERP Modules Menu' },
      { kind: '3', text: '3: Staff Profile & Sign Out' },
    ],
    note: 'Jab koi bhi bill ya dawa save hoti hai to badge 1 second ke liye "Syncing to Cloud..." dikhakar foran "Cloud Firestore · Live Sync" ho jata hai.',
  },

  // ==================== CHAPTER 2: OWNER DASHBOARD ====================
  {
    step: 5,
    chapter: 'Chapter 2: Owner Dashboard — Live Overview',
    headerBadge: 'OWNER DASHBOARD',
    title: 'Live Pharmacy Sales, Cash Collection Aur Owner-Only True Net Profit Banner',
    rightPill: 'Live Metrics',
    pillColor: '#059669',
    purpose: 'Owner Dashboard par clinic ki aaj ki mukammal karkardagi (Live Sales, Cash Collected, Udhaar, True Net Profit aur Monthly Totals) ek hi nazar mein asli database se nazar aati hai.',
    tabPath: 'OVERVIEW > Owner Dashboard',
    bullets: [
      '<b>Hero Sales & Net Profit Banner (Nishan 1):</b> Left par aaj ki kul retail sale (Rs.), invoices ki tadaad, cash collected aur aaj ka udhaar dikhta hai. Right par <b>Today Net Profit (Owner)</b> (asli batch purchase cost ghatane ke baad) aur <b>Monthly Sales & Profit</b> nazar aata hai.',
      '<b>Owner-Only Privacy:</b> Yaad rakhein, "Today Net Profit" aur "Monthly Profit" sirf Owner login ko nazar aate hain — Pharmacist ya Purchase Staff ko bilkul hide rehte hain.',
      '<b>1-Click Print Summary & Refresh (Nishan 2):</b> <b>Print Summary</b> par click kar ke aap aaj ki poori clinic summary ko edit aur print/PDF kar sakte hain.',
    ],
    outcome: 'Dr. Manzar ghar ya OPD mein baithe hue bhi mobile ya laptop par live dekh sakte hain ke pharmacy mein aaj kitni sale aur kitna asli munafa (profit) hua hai.',
    shot: '05-dashboard-hero-profit.png',
    legends: [
      { kind: 'tab', text: '▶ Owner Dashboard' },
      { kind: '1', text: '1: Live Sales & Owner Profit Banner' },
      { kind: '2', text: '2: Edit & Print Daily Summary' },
    ],
    note: 'Tamam raqmein Pakistan Standard Time (Asia/Karachi) ki tareekh ke hisab se real-time calculate hoti hain — koi farzi ya manual number nahi.',
  },
  {
    step: 6,
    chapter: 'Chapter 2: Live Alert Cards & Quick Shortcuts',
    headerBadge: 'QUICK ACCESS',
    title: 'Clickable Alert Cards Aur 1-Click Quick Access Shortcuts (+ Add Medicine & + Staff Login)',
    rightPill: '1-Click Shortcuts',
    pillColor: '#0d9488',
    purpose: 'Har zaroori kaam (nayi dawa enter karna, bill banana, low stock ya expiry check karna, ya naya staff login dena) Dashboard se sirf 1 click par shuru ho jata hai.',
    tabPath: 'OVERVIEW > Owner Dashboard',
    bullets: [
      '<b>5 Clickable Alert Cards (Nishan 1):</b> Today\'s Purchase, <b>Low / Out Stock</b>, <b>Expiry Alerts (FEFO)</b>, <b>Udhaar Receivable</b>, aur <b>Pending Approvals</b> — kisi bhi card par click karein to software seedha usi filtered list par le jata hai!',
      '<b>+ Add Medicine Direct Shortcut (Nishan 2):</b> Sabse pehla highlight button <b>+ Add Medicine</b> click karte hi seedha Stock section mein Nayi Medicine enter karne ka 3-Slot form khul jata hai.',
      '<b>+ Staff Login Direct Shortcut (Nishan 3):</b> Owner ke liye seedha <b>+ Staff Login</b> shortcut maujood hai jahan se 30 second mein kisi bhi staff ka login bana kar WhatsApp par share kar sakte hain.',
    ],
    outcome: 'Naye user ko bhi koi option dhoondhna nahi parta — har rozmarra kaam Dashboard ke samne bright buttons ki shakal mein maujood hai.',
    shot: '06-dashboard-kpis-shortcuts.png',
    legends: [
      { kind: 'tab', text: '▶ Owner Dashboard' },
      { kind: '1', text: '1: Live Alert Cards' },
      { kind: '2', text: '2: + Add Medicine Shortcut' },
      { kind: '3', text: '3: + Staff Login Shortcut' },
    ],
    note: 'Agar Expiry Alerts card par koi "Exp" dawa show ho rahi ho to pareshan na hon — POS par expired batch ki sale system khud block kar deta hai!',
  },
  {
    step: 7,
    chapter: 'Chapter 2: Staff Accountability & Future Modules',
    headerBadge: 'STAFF SUMMARY',
    title: 'Owner Daily Staff Summary, Expiry Alert List Aur Future Modular Phases',
    rightPill: 'Staff Tracking',
    pillColor: '#2563eb',
    purpose: 'Dashboard ke neeche scroll karne par 7-din ka sales chart, sabse zyada bikne wali dawaiyan, har staff ki aaj ki mukammal activity aur future modules ka status dikhta hai.',
    tabPath: 'OVERVIEW > Owner Dashboard (Scroll Down)',
    bullets: [
      '<b>Owner Daily Staff Summary (Nishan 1):</b> Ek hi table mein har staff member (Dr. Manzar, Bilal, Ahmed ya koi bhi naya staff) ke samne likha hota hai ke aaj usne kitne <b>Sales Bills</b> banaye, kitni <b>Sales Amount</b> ki, kitni <b>Purchase Entries</b> aur kitni <b>Nayi Medicines</b> add keen!',
      '<b>Stock & FEFO Expiry Alerts List (Nishan 2):</b> Out of Stock, Low Stock, Near Expiry aur Expired medicines ke naam foran samne aa jate hain taake order waqt par lagaya ja sake.',
      '<b>Modular ERP Architecture (Nishan 3):</b> Phase 1 (Pharmacy) ACTIVE hai, jabke future mein <b>OPD</b>, <b>Laboratory</b> aur <b>Maternity Home</b> modules bina purana data kharab kiye aasani se plug-in ho sakte hain.',
    ],
    outcome: 'Owner ko din ke aakhir mein har staff ki karkardagi aur clinic ke stock ki sehat ka poora naqsha 10 second mein mil jata hai.',
    shot: '07-dashboard-staff-modules.png',
    legends: [
      { kind: '1', text: '1: Har Staff Ki Daily Activity' },
      { kind: '2', text: '2: Stock & Expiry Warning List' },
      { kind: '3', text: '3: Future OPD/Lab/Maternity' },
    ],
    note: 'Owner Daily Staff Summary ke right side par "Open Audit Trail ->" click kar ke aap har staff ke ek-ek action ki detail bhi check kar sakte hain.',
  },

  // ==================== CHAPTER 3: PHARMACY POS SALE COUNTER ====================
  {
    step: 8,
    chapter: 'Chapter 3: Pharmacy POS Sale Counter',
    headerBadge: 'BUSY POS COUNTER',
    title: 'Fast POS Billing Shuru Karna — Barcode Search (F2), Enter Quick-Add & Auto FEFO',
    rightPill: 'FEFO Auto POS',
    pillColor: '#059669',
    purpose: 'Rush hour counter ke liye teyar kiya gaya ultra-fast POS jahan left side par medicines aur right side par live bill rehta hai — dono alag-alag smoothly scroll hote hain.',
    tabPath: 'PHARMACY MODULE > Pharmacy POS Sale',
    bullets: [
      '<b>Search / Barcode Scan (Nishan 1):</b> Keyboard se <code>F2</code> dabayein ya search box mein dawa ka naam, formula, rack ya barcode likhein. <b>Enter</b> dabate hi pehli available dawa seedhi bill mein add ho jati hai!',
      '<b>Auto FEFO & Multi-Unit Buttons (Nishan 2):</b> Har medicine card par sabz badge mein sabse pehle expire hone wala batch (FEFO) aur available qty dikhti hai. Aap 1 click par <b>+ Strip</b>, <b>+ Tablet (Base)</b> ya <b>+ Box</b> bech sakte hain. Expired stock kabhi sale nahi ho sakta!',
      '<b>Current Pharmacy Bill (Nishan 3):</b> Right side par bill banta rehta hai aur upar logged-in staff ka naam automatically tag hota hai.',
    ],
    outcome: 'Cashier sirf 5–8 second mein barcode ya naam se multiple medicines bill mein daal kar customer ko farigh kar sakta hai.',
    shot: '08-pos-search-fefo-units.png',
    legends: [
      { kind: 'tab', text: '▶ Pharmacy POS Sale' },
      { kind: '1', text: '1: F2 Search & Enter Quick-Add' },
      { kind: '2', text: '2: Auto FEFO & Strip/Tab/Box' },
      { kind: '3', text: '3: Live Bill & Staff Tag' },
    ],
    note: 'Agar ek batch mein qty kam par jaye (maslan 5 strips bachi hon aur customer 8 mange), to FEFO engine khud 5 purane batch se aur 3 agle batch se auto-split kar deta hai!',
  },
  {
    step: 9,
    chapter: 'Chapter 3: Cart, Customer, Discount & Payment',
    headerBadge: 'CART & UDHAAR',
    title: 'Bill Mein Customer Chunnna, Unit/Qty Badalna, Discount Cap & Payment Method',
    rightPill: 'Billing Controls',
    pillColor: '#0d9488',
    purpose: 'Right-side Bill panel mein aap walk-in ya registered patient select kar sakte hain, quantity/unit change kar sakte hain, role ke mutabiq discount de sakte hain aur Cash/EasyPaisa/JazzCash/Bank/Udhaar chunn sakte hain.',
    tabPath: 'PHARMACY MODULE > Pharmacy POS Sale (Right Cart)',
    bullets: [
      '<b>Walk-in ya Registered Patient (Nishan 1):</b> Dropdown se purana patient chunein (jiska purana udhaar balance bhi sath dikhta hai) ya Walk-in customer ka naam aur mobile likhein. Udhaar bill ke liye naam aur mobile zaroori hai.',
      '<b>Role-Capped Discount % (Nishan 2):</b> Owner 100% tak discount de sakta hai, jabke Pharmacist apni limit (maslan 5%) se zyada discount nahi de sakta — system khud block kar deta hai.',
      '<b>Payment Method & Paid Now (Nishan 3):</b> Cash, EasyPaisa, JazzCash, Bank ya Full Udhaar chunein. "Paid Now" khali chhor dein to poora bill PAID record hoga; kam raqam likhein to baqi raqam automatically customer ke Udhaar (Khata) mein chali jayegi!',
    ],
    outcome: 'Har item ka unit (Tablet / Strip / Box), subtotal, discount aur net payable foran calculate hota rehta hai bina calculator uthaye.',
    shot: '09-pos-cart-customer-discount.png',
    legends: [
      { kind: 'tab', text: '▶ Pharmacy POS Sale' },
      { kind: '1', text: '1: Registered Patient / Walk-in' },
      { kind: '2', text: '2: Role-Capped Discount %' },
      { kind: '3', text: '3: Paid Now / Partial Udhaar' },
    ],
    note: 'Cart mein kisi item ko hatane ke liye uske samne laal delete (trash) icon click karein, ya + / - buttons se quantity foran kam-zyada karein.',
  },
  {
    step: 10,
    chapter: 'Chapter 3: Busy-Counter Express Cash Calculator',
    headerBadge: 'CASH CHANGE CALC',
    title: 'Express Cash Tender & Baqaya (Return Change) Calculator + F9 Fast Checkout',
    rightPill: 'Express Cash',
    pillColor: '#059669',
    purpose: 'Rush ke waqt jab customer Rs. 500, Rs. 1000 ya Rs. 5000 ka note de, to cashier ko zehni hisab nahi lagana parta — system 1 click par exact wapis dene wala baqaya dikha deta hai.',
    tabPath: 'PHARMACY MODULE > Pharmacy POS Sale (Cart Bottom)',
    bullets: [
      '<b>Cash Received Likhein ya Note Button Click Karein (Nishan 1):</b> Customer jitne paise de wo box mein likhein ya seedha <b>Exact</b>, <b>Rs.500</b>, <b>Rs.1000</b> ya <b>Rs.5000</b> ke button par click karein.',
      '<b>Auto Return Change Dekhein (Nishan 2):</b> Sabz rang mein foran <b>Change: Rs. ...</b> likha aa jata hai jo customer ko wapis karna hai — zero ghalti!',
      '<b>Complete Sale & Generate Invoice (Nishan 3):</b> Green button click karein ya keyboard par <code>F9</code> dabayein — ~250ms mein stock FEFO se deduct ho kar invoice teyar ho jayegi!',
    ],
    outcome: 'Bill complete hote hi stock khud kam ho jata hai, sale "Today\'s Sold Medicines" mein chali jati hai, aur print receipt modal khul jata hai.',
    shot: '10-pos-cash-tender-change.png',
    legends: [
      { kind: 'tab', text: '▶ Pharmacy POS Sale' },
      { kind: '1', text: '1: Cash Received / Quick Notes' },
      { kind: '2', text: '2: Auto Change Calculator' },
      { kind: '3', text: '3: Complete Sale (F9)' },
    ],
    note: 'Offline ya kamzor internet mein bhi Complete Sale ~250ms mein foran kaam karta hai aur internet aate hi cloud par khud sync ho jata hai.',
  },
  {
    step: 11,
    chapter: 'Chapter 3: Hold Bill & Resume (Rush Hour)',
    headerBadge: 'HOLD & RESUME',
    title: 'Rush Hour Mein Bill Hold Karna (F4) Aur 1 Click Par Wapis Resume Karna',
    rightPill: 'Hold Bill (F4)',
    pillColor: '#d97706',
    purpose: 'Agar koi customer bill banwate waqt doctor se poochne ya paise lane ruk jaye, to uska bill delete karne ke bajaye Hold kar ke agle customer ka bill foran bana sakte hain.',
    tabPath: 'PHARMACY MODULE > Pharmacy POS Sale > Hold Bill',
    bullets: [
      '<b>Bill Hold Karein:</b> Cart ke upar <b>Hold Bill</b> button click karein ya <code>F4</code> dabayein — poora cart customer ke naam ke sath oopar ribbon mein mehfooz ho jata hai aur naya khali bill khul jata hai.',
      '<b>Held Bills Patti (Nishan 1):</b> POS screen ke upar <b>Held Bills (1)</b> ki patti mein tamam hold kiye hue customers ke naam dikhte hain.',
      '<b>1 Click Par Resume Karein (Nishan 2):</b> Jab customer wapis aaye to uske naam (maslan <code>Haji Imran (Waiting)</code>) par click karein — saari dawaiyan, quantities aur discount wapis cart mein aa jayenge!',
    ],
    outcome: 'Counter par kabhi qatar (line) nahi lagti aur na hi staff ko ek hi bill dobara type karna parta hai.',
    shot: '11-pos-hold-resume-bill.png',
    legends: [
      { kind: 'tab', text: '▶ Pharmacy POS Sale' },
      { kind: '1', text: '1: Held Bills Ribbon' },
      { kind: '2', text: '2: 1-Click Resume Bill' },
    ],
    note: 'Aap ek hi waqt mein kai customers ke bills Hold par rakh sakte hain — har bill uske customer ke naam se alag show hota hai.',
  },
  {
    step: 12,
    chapter: 'Chapter 3: Clinic Internal Use (OPD / Delivery)',
    headerBadge: 'INTERNAL USE',
    title: 'Clinic Internal Use Mode — OPD, Ward Ya Delivery Room Ke Liye Dawaiyan Issue Karna',
    rightPill: 'Clinic Use (Rs. 0)',
    pillColor: '#d97706',
    purpose: 'Maternity Home aur OPD mein injections, syringes, drips aur dawaiyan clinic ke andar istemal hoti hain. Internal Use mode unhein stock se nikalta hai magar retail sales ya profit ko kharab nahi karta!',
    tabPath: 'PHARMACY MODULE > Pharmacy POS Sale > Clinic Internal Use',
    bullets: [
      '<b>Clinic Internal Use Mode Chunein (Nishan 1):</b> POS ke top bar mein <b>Clinic Internal Use (OPD / Delivery)</b> par click karein — button amber/orange rang ka ho jayega aur saare rates Rs. 0 ho jayenge.',
      '<b>Department / Case Note Likhein (Nishan 2):</b> Right box mein wajah likhein, maslan <code>Delivery Room — Normal Delivery Case</code> ya <code>OPD Dressing</code>.',
      '<b>Issue Stock Dabayein (Nishan 3):</b> <b>Issue Stock for Clinic Internal Use (F9)</b> par click karein — stock FEFO batch se deduct ho kar <code>INT-...</code> slip ban jayegi aur Stock Ledger mein "INTERNAL_USE" record ho jayega.',
    ],
    outcome: 'Clinic ke andar istemal hone wali ek-ek syringe aur injection ka pakka hisab rehta hai aur pharmacy ka cash/profit report 100% saaf rehta hai.',
    shot: '12-pos-clinic-internal-use.png',
    legends: [
      { kind: 'tab', text: '▶ Pharmacy POS Sale' },
      { kind: '1', text: '1: Internal Use Toggle' },
      { kind: '2', text: '2: OPD / Delivery Room Note' },
      { kind: '3', text: '3: Issue Stock (Rs. 0)' },
    ],
    note: 'Internal Use slips Today\'s Retail Sales mein shamil nahi hotin, balke Stock Movement Ledger aur Audit Trail mein alag clearly track hoti hain.',
  },
  {
    step: 13,
    chapter: 'Chapter 3: Receipt & Instant Print Options',
    headerBadge: 'INVOICE RECEIPT',
    title: 'Sale Complete Receipt — FEFO Batches Summary, Edit & Print, Thermal 80mm & A4 PDF',
    rightPill: 'Dual Print',
    pillColor: '#059669',
    purpose: 'Jaise hi bill complete hota hai, foran Receipt Modal khulta hai jismein invoice number, deducted batches aur 3 tarah ke print options milte hain.',
    tabPath: 'PHARMACY POS SALE > Sale Completed Modal',
    bullets: [
      '<b>Invoice # & FEFO Batches Tasdeeq (Nishan 1):</b> Invoice number (maslan <code>PH-2026-000010</code>), staff ka naam, Net Total / Paid / Due aur kaunse batch se kitni qty nikli sab saaf dikhta hai.',
      '<b>Edit & Print Invoice Studio (Nishan 2):</b> Agar print se pehle Doctor ka naam, khurak ki hidayat (Rx note) ya header/line edit karni ho to <b>Edit & Print Invoice (80mm / A5 / A4)</b> click karein!',
      '<b>Quick 80mm Thermal / A4 PDF (Nishan 3):</b> Bina edit kiye foran receipt download/print karni ho to <b>Quick 80mm PDF</b> ya <b>Quick A4 PDF</b> dabayein, aur agle customer ke liye <b>New Sale</b> click karein.',
    ],
    outcome: 'Thermal 80mm POS printer ho ya A4 laser printer, har printer ke liye crisp, clinic-branded invoice 1 click par teyar milti hai.',
    shot: '13-pos-receipt-modal.png',
    legends: [
      { kind: '1', text: '1: Invoice # & FEFO Batches' },
      { kind: '2', text: '2: Edit & Print Studio' },
      { kind: '3', text: '3: Quick 80mm / A4 PDF' },
    ],
    note: 'Agar aap receipt ghalti se band kar dein to pareshan na hon — "Today\'s Sold Medicines -> Invoices & Returns" se kisi bhi purane bill ko dubara Edit Print ya 80mm/A4 print kar sakte hain.',
  },

  // ==================== CHAPTER 4: TODAY'S SOLD MEDICINES ====================
  {
    step: 14,
    chapter: 'Chapter 4: Today\'s Sold Medicines (Alag Section)',
    headerBadge: 'TODAY SOLD',
    title: 'Today\'s Sold Medicines — Date Picker, Sold By (Staff) Column & Staff Filter',
    rightPill: 'Sold By Staff',
    pillColor: '#2563eb',
    purpose: 'Available Stock se bilkul alag section jahan rozana bikne wali tamam dawaiyon ki ginti, raqam aur kis staff ne kaunsi dawa sale ki — sab khud-ba-khud record hota hai.',
    tabPath: 'PHARMACY MODULE > Today\'s Sold Medicines',
    bullets: [
      '<b>Kisi Bhi Tareekh Ki Sale Dekhein (Nishan 1):</b> Oopar Date box mein aaj ki tareekh auto-select hoti hai; aap pichhli koi bhi tareekh chunn kar us din ki poori bikri dekh sakte hain.',
      '<b>Staff Ke Naam Se Filter Karein (Nishan 2):</b> <b>Sold By: All Staff</b> dropdown se kisi bhi staff (maslan Bilal ya Dr. Manzar) ko chunein — sirf usi ki bechi hui dawaiyan samne aa jayengi!',
      '<b>Har Dawa Par "Sold By (Staff)" Badge (Nishan 3):</b> Table ke teesre column mein har medicine ke samne rangin badge mein us staff ka naam likha hota hai jisne wo dawa sale ki! Oopar se <b>Edit & Print</b>, <b>Excel</b> ya <b>PDF</b> bhi nikal sakte hain.',
    ],
    outcome: 'Chahe kisi dawa ka stock 0 ho jaye ya delete ho jaye, Today\'s Sold Medicines ka record hamesha 100% mehfooz rehta hai.',
    shot: '14-today-sold-medicines.png',
    legends: [
      { kind: 'tab', text: '▶ Today\'s Sold Medicines' },
      { kind: '1', text: '1: Date Selector' },
      { kind: '2', text: '2: Filter By Staff' },
      { kind: '3', text: '3: Sold By (Staff) Column' },
    ],
    note: 'Table ke sabse neeche "TOTAL SOLD" footer mein us din ke total base units, invoices aur total daily sales amount ka mukammal jor (sum) milta hai.',
  },
  {
    step: 15,
    chapter: 'Chapter 4: Past Invoices & Re-Printing',
    headerBadge: 'INVOICES LIST',
    title: 'Invoices & Returns Tab — Har Bill Par Staff Name, Time, Reprint & Return',
    rightPill: 'Bill History',
    pillColor: '#0284c7',
    purpose: 'Agar Owner ya cashier kisi customer ka purana bill check karna chahe, dubara print nikalna chahe, ya wapsi (return) dalna chahe, to is tab mein har invoice alag-alag maujood hai.',
    tabPath: 'PHARMACY MODULE > Today\'s Sold Medicines > Invoices & Returns',
    bullets: [
      '<b>Invoices & Returns Tab Kholein (Nishan 1):</b> Doosre button <b>Invoices & Returns</b> par click karein — us din ke saare bills invoice number aur exact waqt (PKT) ke sath dikh jayenge.',
      '<b>Har Bill Par Sold By Staff (Nishan 2):</b> Har invoice ke samne badge mein saaf likha hai ke yeh bill kis staff ne banaya aur payment status (PAID / PARTIAL / UNPAID / CANCELLED) kya hai.',
      '<b>Reprint ya Return Karein (Nishan 3):</b> Har row ke right par <b>Edit Print</b> (Editable Studio), <b>80mm</b>, <b>A4</b> aur <b>Return/Cancel</b> ke buttons maujood hain.',
    ],
    outcome: 'Kisi bhi customer ka bill kho jaye to 2 second mein dhoondh kar dubara Thermal 80mm ya A4 print nikala ja sakta hai.',
    shot: '15-today-sold-invoices.png',
    legends: [
      { kind: 'tab', text: '▶ Today\'s Sold Medicines' },
      { kind: '1', text: '1: Invoices & Returns Tab' },
      { kind: '2', text: '2: Sold By Staff Badge' },
      { kind: '3', text: '3: Edit Print / 80mm / Return' },
    ],
    note: 'Staff Filter aur Search box is tab par bhi kaam karte hain — invoice number, customer name ya staff name type karte hi foran filter ho jata hai!',
  },
  {
    step: 16,
    chapter: 'Chapter 4: Customer Return & Sale Cancellation',
    headerBadge: 'RETURNS & APPROVAL',
    title: 'Customer Return Ya Poora Bill Cancel Karna (Original Batch Stock Restore + Owner Approval)',
    rightPill: 'Safe Returns',
    pillColor: '#d97706',
    purpose: 'Agar koi customer khuli hui nahi balke mukammal strip/dawa wapis kare ya ghalti se ghalat bill ban jaye, to bina hera-pheri ke safe return aur cancellation system maujood hai.',
    tabPath: 'TODAY\'S SOLD > Invoices & Returns > Return/Cancel',
    bullets: [
      '<b>Return / Cancel Modal Kholein (Nishan 1):</b> Kisi bhi invoice ke samne <b>Return/Cancel</b> dabayein. Oopar bill ka number aur har bechi hui item ka batch number dikhta hai.',
      '<b>Mandatory Reason Likhein (Nishan 2):</b> Bina wajah likhe koi return ya cancel nahi ho sakta — wajah likhein maslan <code>Customer returned 1 unopened strip</code>.',
      '<b>Partial Return ya Full Cancel (Nishan 3):</b> Kisi ek item ki qty wapis leni ho to uske samne Qty likh kar <b>Return Item</b> dabayein, ya poora bill khatam karne ke liye <b>Cancel Full Invoice</b> click karein. Owner kare to foran execute hota hai; staff kare to Owner Approval Queue mein jata hai!',
    ],
    outcome: 'Approve hote hi wapis aayi hui dawa exact usi purane Batch mein wapis jama ho jati hai, refund/udhaar adjust ho jata hai, aur Audit Trail mein permanent record lag jata hai.',
    shot: '16-return-cancel-modal.png',
    legends: [
      { kind: '1', text: '1: Return / Cancel Header' },
      { kind: '2', text: '2: Mandatory Reason Box' },
      { kind: '3', text: '3: Cancel Full Invoice' },
    ],
    note: 'Koi bhi staff chhup kar bill delete ya return nahi kar sakta — Owner ke approve kiye baghair stock ya cash mein koi tabdeeli nahi hoti.',
  },

  // ==================== CHAPTER 5: AVAILABLE MEDICINE STOCK ====================
  {
    step: 17,
    chapter: 'Chapter 5: Available Medicine Stock (A–Z Master)',
    headerBadge: 'STOCK MASTER A-Z',
    title: 'Available Medicine Stock — By Name (A–Z), By Entry Date, Entered By Staff & Filter Pills',
    rightPill: 'Spacious Table',
    pillColor: '#0d9488',
    purpose: 'Clinic ki tamam maujooda dawaiyon ka A–Z master register — jahan scroll karne par 10+ full dawaiyan sticky headers ke sath nazar aati hain aur 0ms mein search/filter hota hai.',
    tabPath: 'PHARMACY MODULE > Available Medicine Stock',
    bullets: [
      '<b>+ Add Medicine Button (Nishan 1):</b> Kisi bhi nayi medicine ko system mein dakhil karne ke liye sabse pehla <b>+ Add Medicine</b> button click karein.',
      '<b>By Name / By Entry Date / By Expiry Switcher (Nishan 2):</b> 1 click par poori list ko <b>By Name (A–Z)</b>, <b>By Entry Date</b> (sabse nayi enter hui dawaiyan upar!), ya <b>By Expiry</b> tarteeb mein dekhein.',
      '<b>Entered By Staff Filter & Status Pills (Nishan 3):</b> Dropdown se kisi bhi staff ka naam chunein to sirf usi ki enter ki hui medicines nazar aati hain! Har row mein <b>Entered By & Date</b>, Stock, Buy/Sale Price, FEFO Expiry aur chaaron action buttons (<code>Edit</code>, <code>+Batch</code>, <code>Ledger</code>, <code>Delete</code>) saaf dikhte hain.',
    ],
    outcome: 'Neeche diye gaye horizontal filter pills (All, Available, Low Stock, Out of Stock, Near Expiry, Expired, Fridge, Controlled, Surgical, Deleted/Recover) se 1 click mein koi bhi category alag dekh sakte hain.',
    shot: '17-stock-overview-az-date.png',
    legends: [
      { kind: 'tab', text: '▶ Available Medicine Stock' },
      { kind: '1', text: '1: + Add Medicine' },
      { kind: '2', text: '2: By Name / By Entry Date' },
      { kind: '3', text: '3: Entered By Staff Filter' },
    ],
    note: 'Search box mein dawa ka naam, formula, company, rack number ya staff ka naam type karein — bina kisi loading wait ke foran result filter hota hai!',
  },
  {
    step: 18,
    chapter: 'Chapter 5: Adding a New Medicine — Slot 1',
    headerBadge: 'ADD MEDICINE (1/2)',
    title: 'Nayi Medicine Enter Karna (Slot 1) — Auto Staff Tag, Duplicate Guard & Rack/Shelf Slot',
    rightPill: 'Slot 1 · Identity',
    pillColor: '#059669',
    purpose: 'Client ki aasani ke liye Add New Medicine form ko 3 saaf slots mein baanta gaya hai. Aapko alag alphabet khaana dhoondhne ki zaroorat nahi — software khud A–Z aur Date dono par sort karta hai!',
    tabPath: 'AVAILABLE MEDICINE STOCK > + Add Medicine (Slot 1)',
    bullets: [
      '<b>Auto Staff Tagging (Nishan 1):</b> Form ke top-right par <b>Auto-Tagged: [Staff Name]</b> dikhta hai — jo bhi staff login ho kar dawa enter karega, uska naam aur tareekh hamesha ke liye is medicine par stamp ho jayegi!',
      '<b>Smart Duplicate Guard (Nishan 2):</b> Jaise hi aap Medicine Name (maslan <code>Panadol</code>) likhte hain, agar milti-julti dawa pehle se maujood ho to peeli (amber) warning foran dikhti hai taake duplicate entry na bane!',
      '<b>Company, Dosage Form & Rack Slot (Nishan 3):</b> Generic/Formula, Strength, Company chunein. Dosage Form (Tablet/Syrup/Injection) chunne par packing khud smart set ho jati hai, aur <b>Rack / Shelf Slot</b> (e.g. <code>Rack A-01</code>) aur Min Stock Alert likhein.',
    ],
    outcome: 'Duplicate medicines banna namumkin ho jata hai — agar dawa pehle se maujood ho to naya batch usi ke andar "+Batch" se add karein.',
    shot: '18-stock-add-slot1-duplicate.png',
    legends: [
      { kind: '1', text: '1: Auto-Tagged Staff Name' },
      { kind: '2', text: '2: Live Duplicate Warning' },
      { kind: '3', text: '3: Rack Slot & Min Alert' },
    ],
    note: 'Min Stock Alert (maslan 30 Tablets) set karne se jaise hi stock 30 ya usse kam hoga, Dashboard aur Stock mein "Low Stock" alert khud aa jayega.',
  },
  {
    step: 19,
    chapter: 'Chapter 5: Adding a New Medicine — Slots 2 & 3',
    headerBadge: 'ADD MEDICINE (2/2)',
    title: 'Nayi Medicine Enter Karna (Slot 2 & Slot 3) — Packing, Entry Date, Auto Batch & POS Ready',
    rightPill: 'Slot 2 & 3 · Stock',
    pillColor: '#0d9488',
    purpose: 'Slot 2 mein Strip/Box packing aur Fridge/Controlled tags, jabke Slot 3 mein Entry Date, Expiry Date, Opening Stock aur Buy/Sale Price bhar kar dawa foran POS par sale ke liye ready ho jati hai.',
    tabPath: 'AVAILABLE MEDICINE STOCK > + Add Medicine (Slots 2 & 3)',
    bullets: [
      '<b>Slot 2 — Packing & Special Tags (Nishan 1):</b> Ek strip mein kitni goli (Units per Strip) aur ek box mein kitni strips (Strips per Box) hain likhein. Agar nasha-awar/controlled dawa ho to <b>Controlled Drug</b> aur fridge ki dawa (maslan Oxytocin) ho to <b>Fridge Item</b> tick karein.',
      '<b>Slot 3 — Entry Date & Batch (Nishan 2):</b> <b>Entry Date (By Date)</b> aaj ki tareekh auto-fill hoti hai (aap change bhi kar sakte hain). <b>Batch #</b> khali chhor dein to system khud <code>OPEN-YYMMDD</code> bana deta hai! Expiry Date, Opening Qty, Buy Price aur Sale Price likhein.',
      '<b>Save Medicine Dabayein (Nishan 3):</b> Click karte hi ~250ms mein dawa A–Z Stock mein save ho kar foran POS Counter par bikri ke liye nazar aane lagti hai!',
    ],
    outcome: 'Ek hi form se medicine, uska opening batch, stock ledger entry aur audit log — chaaron cheezein ek click par complete ho jati hain.',
    shot: '19-stock-add-slot2-slot3.png',
    legends: [
      { kind: '1', text: '1: Slot 2 Packing & Tags' },
      { kind: '2', text: '2: Slot 3 Entry Date' },
      { kind: '3', text: '3: Save -> POS Ready!' },
    ],
    note: 'System kabhi bhi guzri hui (expired) tareekh wala batch add nahi karne deta — Expiry Date hamesha aane wali (future) tareekh honi chahiye.',
  },
  {
    step: 20,
    chapter: 'Chapter 5: Multi-Batch FEFO, +Batch & Price Update',
    headerBadge: 'BATCHES & FEFO',
    title: 'Batches Expand Karna, +Batch Se Naya Stock Add Karna Aur Batch Price Update',
    rightPill: 'Batch Control',
    pillColor: '#2563eb',
    purpose: 'Ek hi medicine ke mukhtalif expiry dates aur rates wale kai batches bina duplicate banaye ek hi naam ke neeche manage hote hain — aur POS hamesha sabse pehli expiry (FEFO) se bechta hai.',
    tabPath: 'AVAILABLE MEDICINE STOCK > Medicine Row Click',
    bullets: [
      '<b>+Batch Button (Nishan 1):</b> Jab pehle se maujood medicine ka naya maal aaye to nayi medicine na banayein — seedha usi row par <b>+Batch</b> click kar ke naya Batch #, Expiry, Qty aur Buy/Sale Price daal dein!',
      '<b>Batches Sub-Table (Nishan 2):</b> Kisi bhi medicine ke naam par click karein to uske saare batches FEFO order mein khul jate hain — har batch ke samne Remaining Qty, Buy/Sale Price, <b>Entered By</b> staff ka naam aur Expiry status (<code>FEFO Priority</code> / <code>EXPIRED</code>) dikhta hai.',
      '<b>Price Edit & Adjust / Write-Off (Nishan 3):</b> Har batch ke right par <b>Price</b> button se rate update kar sakte hain (price kam sirf Owner kar sakta hai) aur <b>Adjust / Write-Off</b> se tooti hui ya expired dawa nikal sakte hain.',
    ],
    outcome: 'Har batch ka apna alag Buy Price aur Sale Price mehfooz rehta hai, isliye Owner ka munafa (profit) 100% asli batch cost par nikalta hai.',
    shot: '20-stock-batches-fefo.png',
    legends: [
      { kind: 'tab', text: '▶ Available Medicine Stock' },
      { kind: '1', text: '1: +Batch (No Duplicate)' },
      { kind: '2', text: '2: FEFO Batches & Staff' },
      { kind: '3', text: '3: Price / Adjust Batch' },
    ],
    note: 'Agar kisi batch ki Sale Price uski Buy Price se kam rakhi jaye to system foran warning deta hai taake nuqsan na ho.',
  },
  {
    step: 21,
    chapter: 'Chapter 5: Editing Existing Medicine',
    headerBadge: 'EDIT MEDICINE',
    title: 'Maujooda Medicine Edit Karna — Name, Company, Packing, Rack & Barcode Update',
    rightPill: 'Edit Medicine',
    pillColor: '#0284c7',
    purpose: 'Agar kisi dawa ke spelling, generic formula, company, packing (units/strip), rack number, min stock alert ya barcode mein tabdeeli karni ho to 1 click par Edit kar sakte hain.',
    tabPath: 'AVAILABLE MEDICINE STOCK > Row > Edit Button',
    bullets: [
      '<b>Edit Modal Kholein (Nishan 1):</b> Jis medicine ko update karna ho uske samne <b>Edit</b> button click karein — uski saari maujooda maloomat bhari hui khul jayengi.',
      '<b>Rack, Min Alert ya Details Badlein (Nishan 2):</b> Brand Name, Generic, Strength, Company, Packing, <b>Rack No</b>, Barcode ya Fridge/Controlled status jo chahein update karein.',
      '<b>Save Changes Dabayein (Nishan 3):</b> Click karte hi changes foran save ho jati hain aur <b>Before -> After</b> record Owner Audit Trail mein permanent log ho jata hai!',
    ],
    outcome: 'Edit karne se purani sales invoices ya stock batches par koi manfi asar nahi parta — sab kuch A–Z auto-update ho jata hai.',
    shot: '21-stock-edit-medicine.png',
    legends: [
      { kind: '1', text: '1: Edit Medicine Header' },
      { kind: '2', text: '2: Rack / Details Update' },
      { kind: '3', text: '3: Save Changes (Audited)' },
    ],
    note: 'Edit karte waqt bhi Duplicate Protection active rehta hai — aap ghalti se do medicines ko bilkul ek jaisa nahi bana sakte.',
  },
  {
    step: 22,
    chapter: 'Chapter 5: Safe Soft-Delete (Owner-Only)',
    headerBadge: 'SAFE DELETE',
    title: 'Medicine Delete Karna (Safe Recoverable Soft-Delete — Purani Sales 100% Mehfooz!)',
    rightPill: 'Owner-Only Delete',
    pillColor: '#dc2626',
    purpose: 'Medical aur accounting rules ke mutabiq kabhi bhi koi purana record hamesha ke liye mitaaya (hard delete) nahi jata. Safe Delete medicine ko Active Stock aur POS se hata kar Recover Bin mein mehfooz rakh deta hai.',
    tabPath: 'AVAILABLE MEDICINE STOCK > Row > Delete Button',
    bullets: [
      '<b>Safe Delete Confirmation (Nishan 1):</b> Sirf <b>Owner</b> ko laal <b>Delete</b> button dikhta hai (Pharmacist aur Purchase Staff delete nahi kar sakte!). Click karne par yeh safe confirmation box khulta hai.',
      '<b>Purani Sales 100% Safe:</b> Is medicine ke purane bills, Today\'s Sold history, Profit reports aur Audit Trail par 1% bhi farq nahi parta!',
      '<b>Confirm Delete Dabayein (Nishan 2):</b> Confirm karte hi medicine Active Stock aur POS list se hat kar <b>Deleted / Recover</b> bin mein chali jati hai aur Audit Log mein <code>MEDICINE_SOFT_DELETE</code> record ho jata hai.',
    ],
    outcome: 'Agar koi band ho chuki ya ghalat dawa active list se hatani ho to safai se hat jati hai, aur zaroorat parne par kabhi bhi wapis aa sakti hai.',
    shot: '22-stock-safe-delete-modal.png',
    legends: [
      { kind: '1', text: '1: Safe Recoverable Notice' },
      { kind: '2', text: '2: Confirm Soft-Delete' },
    ],
    note: 'Staff kabhi bhi koi medicine chhup kar delete nahi kar sakta — Delete aur Recover dono ikhtiyarat sirf Owner account ke paas hain.',
  },
  {
    step: 23,
    chapter: 'Chapter 5: Deleted / Recover Bin (1-Click Restore)',
    headerBadge: 'RECOVER BIN',
    title: 'Deleted / Recover Bin — Delete Ki Hui Medicine Ko 1 Click Par Wapis Active Stock Mein Lana',
    rightPill: '1-Click Recover',
    pillColor: '#059669',
    purpose: 'Agar koi medicine ghalti se delete ho jaye ya mahinon baad dobara clinic mein shuru karni ho, to usay dobara enter karne ki zaroorat nahi — Recover Bin se 1 click par wapis le aayein!',
    tabPath: 'AVAILABLE MEDICINE STOCK > Deleted / Recover Pill',
    bullets: [
      '<b>Deleted / Recover Pill Click Karein (Nishan 1):</b> Filter strip ke aakhir mein (Owner-only) <b>Deleted / Recover (N)</b> pill par click karein — yahan tamam soft-deleted medicines ki ginti aur list dikhti hai.',
      '<b>1 Click Recover Karein (Nishan 2):</b> Har deleted medicine ke samne <b>Recover</b> button hota hai — click karte hi dawa apne saare purane batches aur history ke sath wapis <b>Available Medicine Stock (A–Z)</b> aur <b>POS</b> par zinda ho jati hai!',
      '<b>Back to Active Stock:</b> Banner par maujood <b>Back to Active Stock</b> button se wapis active inventory par aa jayein.',
    ],
    outcome: 'Recover karne par bhi Audit Trail mein <code>MEDICINE_RECOVER</code> ka permanent record save hota hai.',
    shot: '23-stock-recover-bin.png',
    legends: [
      { kind: 'tab', text: '▶ Available Medicine Stock' },
      { kind: '1', text: '1: Deleted / Recover Bin Tab' },
      { kind: '2', text: '2: 1-Click Recover Guide' },
    ],
    note: 'Deleted / Recover tab aur Recover button dono sirf Owner ko nazar aate hain.',
  },
  {
    step: 24,
    chapter: 'Chapter 5: Stock Movement Ledger (Har Dana Ka Hisab)',
    headerBadge: 'STOCK LEDGER',
    title: 'Stock Movement Ledger — Har Medicine Ki Aamad (IN) Aur Kharch (OUT) Ka Mukammal Record',
    rightPill: 'Complete Ledger',
    pillColor: '#2563eb',
    purpose: 'Agar kabhi shak ho ke kisi medicine ke 10 pattay kahan gaye, to Stock Movement Ledger ek-ek tablet/bottle ki tareekh, waqt, invoice/purchase ref, staff ka naam aur closing balance dikha deta hai.',
    tabPath: 'AVAILABLE MEDICINE STOCK > Ledger Button',
    bullets: [
      '<b>Complete ya Single-Medicine Ledger (Nishan 1):</b> Top toolbar par <b>Ledger</b> click karein to poori pharmacy ki aakhri movements dikhti hain, ya kisi khas medicine ke samne <b>Ledger</b> click karein to sirf usi dawa ka poora khata khulta hai!',
      '<b>Har Movement Ka Saboot:</b> Har line mein Date/Time, Medicine & Batch, Movement Type (<code>OPENING</code>, <code>PURCHASE</code>, <code>BONUS</code>, <code>SALE</code>, <code>INTERNAL_USE</code>, <code>CUSTOMER_RETURN</code>, <code>ADJUSTMENT</code>), +/- Delta, Balance After aur Staff + Reason saaf likha hota hai.',
      '<b>Edit & Print Ledger (Nishan 2):</b> Modal ke top-right par <b>Edit & Print</b> click kar ke is poori ledger report ka A4 Landscape print ya PDF nikal sakte hain.',
    ],
    outcome: 'Stock Movement Ledger immutable hai — koi bhi ismein se koi entry delete ya tabdeel nahi kar sakta, isliye chori ya ghalti foran pakri jati hai.',
    shot: '24-stock-movement-ledger.png',
    legends: [
      { kind: '1', text: '1: Har Dana Ka IN/OUT Hisab' },
      { kind: '2', text: '2: Edit & Print Ledger' },
    ],
    note: 'Sabz (+Qty) ka matlab stock andar aaya (Purchase/Opening/Return) aur Laal (-Qty) ka matlab stock bahar gaya (Sale/Internal Use/Write-off).',
  },
  {
    step: 25,
    chapter: 'Chapter 5: Physical Stock Count Audit',
    headerBadge: 'PHYSICAL AUDIT',
    title: 'Physical Stock Count Audit — Shelf Ki Asli Ginti Ko System Stock Se Match Karna',
    rightPill: 'Stock Audit',
    pillColor: '#7c3aed',
    purpose: 'Mahine ya hafte ke aakhir mein pharmacy ki almariyon (shelves) par rakhi asli dawaiyon ki ginti kar ke system se compare karne aur farq (mismatch) pakarne ke liye.',
    tabPath: 'AVAILABLE MEDICINE STOCK > Audit Button',
    bullets: [
      '<b>Audit Modal Kholein (Nishan 1):</b> Stock toolbar par <b>Audit</b> click karein — har medicine ke har active batch ki maujooda <b>System Qty</b> samne aa jati hai.',
      '<b>Asli Physical Count Likhein (Nishan 2):</b> Jin batches ki aapne shelf par ginti ki hai, unke samne box mein asli ginti (base units mein) likhein.',
      '<b>Save Stock Audit (Nishan 3):</b> Click karte hi software khud gin leta hai ke kitne items check hue aur kitnon mein farq (mismatch) nikla, aur audit report save kar ke Audit Trail mein record kar deta hai.',
    ],
    outcome: 'Baqaidgi se physical stock audit karne se expiry, breakage ya staff ki laaparwahi foran samne aa jati hai.',
    shot: '25-stock-physical-audit.png',
    legends: [
      { kind: '1', text: '1: System vs Physical Compare' },
      { kind: '2', text: '2: Physical Count Input' },
      { kind: '3', text: '3: Save Audit Report' },
    ],
    note: 'Agar kisi batch mein physical stock kam ya zyada nikle to batch expand kar ke "Adjust / Write-off" se wajah likh kar theek kar lein.',
  },
  {
    step: 26,
    chapter: 'Chapter 5: Owner Merge Duplicate Tool & Excel Import',
    headerBadge: 'MERGE & EXCEL',
    title: 'Duplicate Medicines Merge Karna (Owner-Only) Aur Excel Bulk Stock Import',
    rightPill: 'Merge Tool',
    pillColor: '#d97706',
    purpose: 'Agar kabhi spelling farq (maslan "Panadol 500" aur "Panadol 500mg") ki wajah se do entries ban jayein, to Owner Merge tool un dono ke saare batches ko ek asli dawa mein jama kar deta hai.',
    tabPath: 'AVAILABLE MEDICINE STOCK > Merge / Template / Import',
    bullets: [
      '<b>Merge Duplicate Modal (Nishan 1):</b> Owner Stock toolbar par <b>Merge</b> button click kare — sirf Owner ko yeh option milta hai.',
      '<b>Duplicate Aur Asli Dawa Chunein (Nishan 2):</b> Pehle dropdown mein ghalti se bani hui duplicate medicine chunein, aur doosre dropdown mein asli target medicine chunein.',
      '<b>Merge Execute Karein (Nishan 3):</b> Submit karte hi duplicate ke saare batches asli dawa mein shift ho jate hain aur purani duplicate safe archive ho jati hai! Iske sath hi toolbar par <b>Template</b> aur <b>Import</b> se aap Excel sheet (.xlsx) se saikdon medicines 1 click mein upload kar sakte hain.',
    ],
    outcome: 'Aapki A–Z medicine list hamesha saaf-suthri aur bina duplicate ke rehti hai, aur clinic ke shuru mein hazaron dawaiyan Excel se minute mein enter ho jati hain.',
    shot: '25b-stock-merge-modal.png',
    legends: [
      { kind: '1', text: '1: Owner-Only Merge Tool' },
      { kind: '2', text: '2: Duplicate & Target Chunein' },
      { kind: '3', text: '3: Merge Batches Safely' },
    ],
    note: 'Excel Import karne ke liye pehle "Template" button se sample .xlsx file download karein, usmein dawaiyan bharein aur phir "Import" se upload kar dein.',
  },

  // ==================== CHAPTER 6: PURCHASES & SUPPLIERS ====================
  {
    step: 27,
    chapter: 'Chapter 6: Multi-Item Purchase Invoice Entry',
    headerBadge: 'PURCHASE ENTRY',
    title: 'Multi-Item Purchase Bill Enter Karna — Bonus Scheme (10+1), Trade Discount & Auto Cost',
    rightPill: '10+1 Bonus',
    pillColor: '#059669',
    purpose: 'Jab wholesaler ya distributor (maslan Muller & Phipps, UDL) se maal aaye to poora invoice ek hi baar mein enter karein — bonus/free schemes aur trade discount ke sath asli effective cost khud nikalti hai!',
    tabPath: 'PHARMACY MODULE > Purchases & Suppliers',
    bullets: [
      '<b>Supplier, Invoice # & Paid Now (Nishan 1):</b> Distributor chunein, unka bill number likhein, aur agar poora ya adha payment abhi kiya hai to "Paid Now" likhein (baqi raqam khud Supplier ke Payable Khata mein chali jayegi!).',
      '<b>Multi-Item Lines + Bonus Qty (Nishan 2):</b> Har medicine ka Batch #, Expiry, Unit (Box/Strip/Base), <b>Paid Qty</b> (maslan 10), <b>Bonus Qty</b> (maslan 1 free!), Cost/Unit aur Sale Price likhein. <b>+ Add Another Medicine Line</b> se jitni chahein items jor lein.',
      '<b>Save Purchase & Update Stock (Nishan 3):</b> Click karte hi tamam batches ka stock khud barh jata hai, <code>PURCHASE</code> aur <code>BONUS</code> ledger entries lag jati hain, aur supplier ka khata update ho jata hai!',
    ],
    outcome: '10+1 scheme par per-tablet asli buy cost (effective cost) software khud calculate karta hai taake Owner ka Profit 100% accurate nikle.',
    shot: '26-purchases-new-invoice.png',
    legends: [
      { kind: 'tab', text: '▶ Purchases & Suppliers' },
      { kind: '1', text: '1: Supplier, Bill # & Paid' },
      { kind: '2', text: '2: Add Line & 10+1 Bonus' },
      { kind: '3', text: '3: Save & Update Stock' },
    ],
    note: 'Oopar right par "Est. Net Total" live update hota rehta hai taake aap distributor ke printed bill se total match kar sakein.',
  },
  {
    step: 28,
    chapter: 'Chapter 6: Suppliers Khata & Purchase History',
    headerBadge: 'SUPPLIERS KHATA',
    title: 'Suppliers Payable Khata Aur Purane Purchase Bills Ki History + Print',
    rightPill: 'Distributor Ledger',
    pillColor: '#0d9488',
    purpose: 'Purchases page ke neeche scroll karne par ek taraf har distributor ka baqaya (Payable) aur doosri taraf tamam purane purchase bills ki history nazar aati hai.',
    tabPath: 'PHARMACY MODULE > Purchases & Suppliers (Scroll Down)',
    bullets: [
      '<b>Suppliers & Payable List (Nishan 1):</b> Har supplier ka naam, contact person, phone, total bills aur maujooda baqaya (maslan <code>Payable: Rs. 14,500</code> ya <code>Clear</code>) saaf dikhta hai.',
      '<b>Ledger / Pay Button (Nishan 2):</b> Kisi bhi supplier ke samne <b>Ledger / Pay</b> click kar ke uska poora khata kholein ya usay payment ada karein.',
      '<b>Recent Purchase Invoices & Print (Nishan 3):</b> Har purchase bill ka number (<code>PUR-2026-...</code>), date, supplier, items, Net Total, <b>Entered By</b> staff ka naam aur <b>Print</b> button maujood hai!',
    ],
    outcome: 'Aapko kabhi kagaz ke register nahi palatne parte — har distributor ko kitne paise dene hain aur kis staff ne kaunsa maal enter kiya, 1 second mein pata chal jata hai.',
    shot: '27-purchases-suppliers-history.png',
    legends: [
      { kind: 'tab', text: '▶ Purchases & Suppliers' },
      { kind: '1', text: '1: Supplier Payables' },
      { kind: '2', text: '2: Open Ledger / Pay' },
      { kind: '3', text: '3: Purchase History + Print' },
    ],
    note: 'Har purchase invoice ke right par "Print" button dabane se Editable Print Studio khul jata hai jahan se A4/A5 Purchase Receipt print kar sakte hain.',
  },
  {
    step: 29,
    chapter: 'Chapter 6: Supplier Ledger & Payment Recording',
    headerBadge: 'SUPPLIER PAYMENT',
    title: 'Supplier Ledger Modal — Distributor Ko Payment Ada Karna Aur Statement Print Karna',
    rightPill: 'Pay Distributor',
    pillColor: '#2563eb',
    purpose: 'Jab distributor ka banda clinic par payment lene aaye, to yahin se payment enter karein aur uske samne printed ledger statement nikal kar tasdeeq kar lein.',
    tabPath: 'PURCHASES & SUPPLIERS > Ledger / Pay Button',
    bullets: [
      '<b>Live Current Payable (Nishan 1):</b> Modal ke top par supplier ka naam aur exact maujooda baqaya (Current Payable) bold amber rang mein nazar aata hai.',
      '<b>Pay Supplier Form (Nishan 2):</b> Jitni raqam (Rs.) ada kar rahe hain box mein likhein aur <b>Pay Supplier</b> click karein — balance foran kam ho jayega aur staff ke naam + date ke sath payment history mein save ho jayegi!',
      '<b>Edit & Print Statement (Nishan 3):</b> Top-right par <b>Edit & Print</b> button click kar ke supplier ki mukammal purchases aur payments ki A4 statement print ya PDF bana lein.',
    ],
    outcome: 'Distributor ke sath kabhi len-den ka jhagda nahi hota — har payment ka date, staff name aur closing balance pakka record rehta hai.',
    shot: '28-supplier-ledger-modal.png',
    legends: [
      { kind: '1', text: '1: Live Payable Balance' },
      { kind: '2', text: '2: Record Payment' },
      { kind: '3', text: '3: Edit & Print Statement' },
    ],
    note: 'Sirf Owner aur Purchase Staff hi supplier ko payment record kar sakte hain (Pharmacist ke liye restricted hai).',
  },
  {
    step: 30,
    chapter: 'Chapter 6: Adding New Suppliers & Companies',
    headerBadge: 'NEW SUPPLIER',
    title: 'Naya Distributor (+ Supplier) Ya Nayi Pharma Company (+ Company) Add Karna',
    rightPill: 'Master Lists',
    pillColor: '#059669',
    purpose: 'Agar clinic kisi naye distributor se maal lena shuru kare ya kisi nayi pharma company (e.g. Pfizer, Bosch) ki dawaiyan aayein, to 10 second mein master list mein add kar sakte hain.',
    tabPath: 'PURCHASES & SUPPLIERS > + Supplier / + Company',
    bullets: [
      '<b>+ Supplier Modal (Nishan 1):</b> Top-right par <b>+ Supplier</b> click karein. Distributor ka naam, contact person, phone number aur city/address likhein.',
      '<b>Save Supplier (Nishan 2):</b> Click karte hi naya supplier foran Purchase form ke dropdown aur Suppliers Khata list mein show hone lagta hai.',
      '<b>+ Company Button:</b> Isi tarah <b>+ Company</b> button se koi bhi nayi pharma company (Name + 3-letter Short Code) add karein jo foran "Add Medicine" dropdown mein aa jati hai.',
    ],
    outcome: 'Aap unlimited pharmaceutical companies aur distributors apni marzi se add kar sakte hain — koi limit nahi!',
    shot: '28b-add-supplier-modal.png',
    legends: [
      { kind: '1', text: '1: New Supplier Form' },
      { kind: '2', text: '2: Save Supplier' },
    ],
    note: 'Har naye supplier aur company ke add hone ka record bhi Audit Trail mein staff ke naam ke sath mehfooz hota hai.',
  },

  // ==================== CHAPTER 7: REPORTS, CASH CLOSING, UDHAAR & CONTROLLED ====================
  {
    step: 31,
    chapter: 'Chapter 7: Reports — Sales & True Net Profit',
    headerBadge: 'PROFIT REPORT',
    title: 'Sales & Profit Report — Daily, Weekly, Monthly, Yearly & Custom Date Analysis',
    rightPill: 'Owner Profit P&L',
    pillColor: '#059669',
    purpose: 'Kisi bhi muddat (aaj, hafta, mahina, saal ya apni pasand ki tareekhon) ki kul bikri, discount, udhaar, medicine-wise sales, staff-wise sales aur Owner-only True Net Profit & Margin % dekhne ke liye.',
    tabPath: 'CONTROL & REPORTS > Reports & Cash Closing > Sales & Profit',
    bullets: [
      '<b>Date Period Chunein (Nishan 1):</b> <b>Daily</b>, <b>Weekly</b>, <b>Monthly</b>, <b>Yearly</b> ya <b>Custom</b> (From Date -> To Date) click karein — tamam cards aur tables foran update ho jate hain.',
      '<b>True Net Profit & Margin % (Nishan 2):</b> Owner ko chauthe card par asli batch cost ghatane ke baad <b>True Net Profit</b> aur <b>Margin %</b> dikhta hai, aur neeche har dawa ka alag profit bhi! (Staff ko profit bilkul hide rehta hai.)',
      '<b>Edit & Print / Excel / PDF (Nishan 3):</b> Report ko direct <b>Edit & Print</b>, <b>Export Excel (.xlsx)</b> ya <b>Export PDF</b> kar ke save ya WhatsApp kar sakte hain.',
    ],
    outcome: 'Right side par <b>Staff-Wise Sales Breakdown</b> bhi dikhta hai ke chuni hui muddat mein har staff ne kitne bills aur kitni sale ki.',
    shot: '29-reports-sales-profit.png',
    legends: [
      { kind: 'tab', text: '▶ Reports & Cash Closing' },
      { kind: '1', text: '1: Daily/Weekly/Monthly/Custom' },
      { kind: '2', text: '2: Owner True Net Profit' },
      { kind: '3', text: '3: Edit & Print / Excel / PDF' },
    ],
    note: 'Tamam cancelled bills aur customer returns automatically profit aur sales calculations se minus ho jate hain — 100% accurate accounting!',
  },
  {
    step: 32,
    chapter: 'Chapter 7: Daily Cash Closing & Shift Handover',
    headerBadge: 'CASH CLOSING',
    title: 'Daily Cash Closing — Galla (Drawer) Ginti, Variance Check & Owner Verification',
    rightPill: 'Shift Handover',
    pillColor: '#0d9488',
    purpose: 'Har shift (Morning / Evening / Full Day) ke aakhir mein staff apna galla gin kar cash closing submit karta hai — software khud check karta hai ke cash poora hai ya kam/zyada (Variance)!',
    tabPath: 'CONTROL & REPORTS > Reports & Cash Closing > Daily Cash Closing',
    bullets: [
      '<b>System Expected Cash (Nishan 1):</b> Software khud calculate karta hai: <code>Cash Sales + Udhaar Cash Collections - Cash Refunds = Expected Cash in Drawer</code>.',
      '<b>Actual Counted Cash Submit Karein (Nishan 2):</b> Shift chunein, galle mein gina hua asli cash likhein aur <b>Submit Cash Closing</b> dabayein — agar farq ho to laal rang mein Variance (Rs.) dikh jata hai!',
      '<b>Thermal Slip Print & Owner Verify (Nishan 3):</b> <b>Print Slip</b> se 80mm thermal closing slip nikal kar sign kar lein. Right table mein Owner har staff ki closing par <b>Verify</b> click kar ke tasdeeq kar sakta hai.',
    ],
    outcome: 'Rozana cash closing karne se galle mein ek rupay ka bhi farq nahi chhup sakta aur shift badalte waqt poora hisab clear rehta hai.',
    shot: '30-reports-cash-closing.png',
    legends: [
      { kind: 'tab', text: '▶ Reports & Cash Closing' },
      { kind: '1', text: '1: Expected Cash Formula' },
      { kind: '2', text: '2: Submit Shift Closing' },
      { kind: '3', text: '3: Print Thermal Slip' },
    ],
    note: 'Har purani closing history ke samne bhi "Print" button maujood hai taake purane din ki closing slip kabhi bhi nikali ja sake.',
  },
  {
    step: 33,
    chapter: 'Chapter 7: Customers & Udhaar (Credit) Khata',
    headerBadge: 'UDHAAR KHATA',
    title: 'Customers & Udhaar Khata — Baqaya List, Vasooli & Customer Slip Print',
    rightPill: 'Credit Khata',
    pillColor: '#d97706',
    purpose: 'Clinic ke un marizon aur gahakon ka mukammal digital udhaar khata jinhon ne partial ya full udhaar par dawaiyan li hain.',
    tabPath: 'CONTROL & REPORTS > Reports & Cash Closing > Customers & Udhaar',
    bullets: [
      '<b>Customers & Udhaar Tab Kholein (Nishan 1):</b> Har registered customer ka code (<code>PT-1002</code>), naam, mobile, notes aur exact <b>Udhaar Balance</b> (amber rang mein) dikhta hai.',
      '<b>Collect Due Button (Nishan 2):</b> Jab customer udhaar ke paise dene aaye to uske samne <b>Collect Due</b> par click kar ke vasooli record karein.',
      '<b>Edit & Print Udhaar List / Individual Slip (Nishan 3):</b> Oopar <b>Edit & Print Udhaar List</b> se tamam baqayadar logon ki list print karein, ya har customer ke samne <b>Slip</b> button se sirf uski thermal udhaar slip nikal kar usay dein!',
    ],
    outcome: 'Koi bhi udhaar kabhi bhoolta nahi aur vasool hone par aaj ke Cash Closing mein "Udhaar Cash Collections" ke taur par khud shamil ho jata hai.',
    shot: '31-reports-udhaar-khata.png',
    legends: [
      { kind: 'tab', text: '▶ Reports & Cash Closing' },
      { kind: '1', text: '1: Customers Udhaar Tab' },
      { kind: '2', text: '2: Collect Due Button' },
      { kind: '3', text: '3: Print List / Customer Slip' },
    ],
    note: 'POS par dobara jab wahi patient aata hai to dropdown mein uske naam ke sath "Due: Rs. 450" bhi yaad-dahani ke liye dikh jata hai!',
  },
  {
    step: 34,
    chapter: 'Chapter 7: Collecting Udhaar Payment (FIFO)',
    headerBadge: 'COLLECT UDHAAR',
    title: 'Udhaar Vasooli Record Karna — Automatic FIFO Purane Bills Clear & Audit Log',
    rightPill: 'FIFO Collection',
    pillColor: '#059669',
    purpose: 'Customer chahe poora udhaar chukaye ya qist (partial amount) de, system FIFO tarteeb se uske sabse purane unpaid bills ko khud clear karta hai.',
    tabPath: 'REPORTS > Customers & Udhaar > Collect Due Modal',
    bullets: [
      '<b>Customer Udhaar Vasooli Modal (Nishan 1):</b> Customer ka naam aur uska maujooda kul baqaya upar likha hota hai.',
      '<b>Vasool Raqam Likhein (Nishan 2):</b> Customer jitne paise de raha hai (maslan Rs. 450 ya Rs. 200) wo likhein aur Payment Method (Cash / EasyPaisa / JazzCash / Bank) chunein. Software baqaya se zyada ghalat raqam accept nahi karta.',
      '<b>Confirm Collection Dabayein (Nishan 3):</b> Save karte hi customer ka balance kam ho jata hai, purane invoices PAID/PARTIAL update ho jate hain, Cash Closing mein raqam jor di jati hai aur Audit Trail mein record lag jata hai!',
    ],
    outcome: 'Udhaar khata aur cash drawer hamesha 100% match rehte hain.',
    shot: '31b-collect-udhaar-modal.png',
    legends: [
      { kind: '1', text: '1: Customer & Due Balance' },
      { kind: '2', text: '2: Received Amount & Method' },
      { kind: '3', text: '3: Confirm & Auto-Clear Bills' },
    ],
    note: 'Vasooli ke baad agar customer rasid mange to uske samne "Slip" button par click kar ke updated balance ki slip print kar ke de sakte hain.',
  },
  {
    step: 35,
    chapter: 'Chapter 7: DRAP Controlled / Narcotic Drugs Register',
    headerBadge: 'DRAP REGISTER',
    title: 'Controlled / Narcotic Drugs Register — Qanooni Inspection Ke Liye Auto-Maintained Log',
    rightPill: 'DRAP Compliance',
    pillColor: '#7c3aed',
    purpose: 'Jin medicines par "Controlled Drug" tick hota hai (maslan Lexotanil 3mg), unki har ek sale khud-ba-khud is official DRAP compliance register mein darj ho jati hai.',
    tabPath: 'CONTROL & REPORTS > Reports & Cash Closing > Controlled Drugs',
    bullets: [
      '<b>Controlled Drugs Tab Kholein (Nishan 1):</b> Yahan har controlled dawa ki sale ka Date, Invoice #, Patient Name & Mobile, Medicine & Batch #, Quantity aur Dispensed By (Staff Name) automatically jama hota rehta hai.',
      '<b>Edit & Print Register (Nishan 2):</b> Drug Inspector ke visit ya monthly record ke liye <b>Edit & Print Register</b> click karein — official A4 Landscape DRAP register signature box ke sath foran print/PDF ho jata hai!',
    ],
    outcome: 'Clinic ko alag se hath se narcotic register bharne ki zehmat nahi karni parti — har sale real-time register mein khud darj hoti hai.',
    shot: '32-reports-controlled-drugs.png',
    legends: [
      { kind: 'tab', text: '▶ Reports & Cash Closing' },
      { kind: '1', text: '1: Controlled Drugs Tab' },
      { kind: '2', text: '2: Edit & Print Official Register' },
    ],
    note: 'Kisi bhi medicine ko Controlled mark karne ke liye Available Stock mein us par "Edit" click kar ke "Controlled Drug" checkbox tick kar dein.',
  },

  // ==================== CHAPTER 8: STAFF LOGINS, APPROVALS & AUDIT ====================
  {
    step: 36,
    chapter: 'Chapter 8: Owner Control — Approvals & Staff Logins',
    headerBadge: 'OWNER CONTROL',
    title: 'Pending Owner Approvals, Staff Logins Guide, Clinic Settings & JSON Backup',
    rightPill: 'Owner Control',
    pillColor: '#2563eb',
    purpose: 'Yeh Owner (Dr. Manzar) ka mukammal command center hai jahan se staff ke logins bante hain, staff ki return/adjustment requests approve hoti hain, aur clinic settings & backup manage hote hain.',
    tabPath: 'CONTROL & REPORTS > Staff Logins & Owner Audit',
    bullets: [
      '<b>Pending Owner Approvals (Nishan 1):</b> Jab bhi koi staff Stock Adjustment, Expired Write-off, Customer Return ya Sale Cancel ki request bheje to woh yahan aati hai — wajah parh kar <b>Approve</b> ya <b>Reject</b> karein.',
      '<b>+ Create Staff Login & 3-Step Guide (Nishan 2):</b> Har staff ke liye alag login banane ka 3-step guide aur <b>+ Create Staff Login</b> button samne maujood hai.',
      '<b>Password / Share & Deactivate (Nishan 3):</b> Kisi bhi maujooda staff (Bilal, Ahmed) ka password reset/share karne ke liye <b>Password / Share</b> aur naukri chhorne par 1 click <b>Deactivate</b> button maujood hai! Right par Clinic Settings aur upar <b>Backup JSON</b> button hai.',
    ],
    outcome: 'Koi staff naukri chhor kar chala jaye to 1 click "Deactivate" karte hi uska login foran band ho jata hai jabke uski purani saari entries aur history mehfooz rehti hai.',
    shot: '33-owner-approvals-staff-logins.png',
    legends: [
      { kind: 'tab', text: '▶ Staff Logins & Owner Audit' },
      { kind: '1', text: '1: Approve / Reject Queue' },
      { kind: '2', text: '2: + Create Staff Login' },
      { kind: '3', text: '3: Password / Share / Deactivate' },
    ],
    note: 'Hafte mein ek baar top-right par "Backup JSON" click kar ke poore clinic database ki backup file apne laptop ya USB mein mehfooz rakh lein.',
  },
  {
    step: 37,
    chapter: 'Chapter 8: Creating an Individual Staff Login',
    headerBadge: 'CREATE LOGIN',
    title: 'Naye Staff Ka Personal Login Banana — Role, Discount Limit & Instant WhatsApp Share Card',
    rightPill: 'New Staff Login',
    pillColor: '#059669',
    purpose: 'Dr. Manzar ke sawal ("Staff ko login kaise dena hai?") ka sabse aasaan 30-second hal — naya login banayein aur 1 click mein WhatsApp par bhej dein!',
    tabPath: 'STAFF LOGINS & OWNER AUDIT > + Create Staff Login',
    bullets: [
      '<b>Username & Full Name Likhein (Nishan 1):</b> Chhota aasaan username (maslan <code>usman</code>) aur poora naam (maslan <code>Usman (Evening Pharmacist)</code>) likhein — yahi naam uski har entry aur har bill par Owner ko dikhega!',
      '<b>Role & Max Discount % Chunein (Nishan 2):</b> <b>Pharmacist</b> (sirf POS + Stock, koi Profit/Buy Price/Delete nahi), <b>Purchase Staff</b> (Purchases + Suppliers + Stock), ya <b>Owner</b> chunein, aur unki max discount limit (e.g. 5%) aur password set karein.',
      '<b>Create Account Dabayein (Nishan 3):</b> Click karte hi <b>Staff Login Ready Card</b> khul jata hai jahan se <b>Copy for WhatsApp</b> ya <b>Print Slip</b> click kar ke staff ko portal link + username + password bhej dein!',
    ],
    outcome: 'Jaise hi wo staff apne phone ya PC par us login se enter/sale karega, Stock, Today\'s Sold aur Audit Trail sab jagah uska naam khud show hone lagega!',
    shot: '34-owner-create-staff-modal.png',
    legends: [
      { kind: '1', text: '1: Username & Full Name' },
      { kind: '2', text: '2: Role & Discount Limit' },
      { kind: '3', text: '3: Create & Share Login' },
    ],
    note: 'Password kam az kam 6 huroof (characters) ka hona chahiye aur har staff ka username unique hona chahiye.',
  },
  {
    step: 38,
    chapter: 'Chapter 8: Resetting Password & Sharing via WhatsApp',
    headerBadge: 'SHARE LOGIN',
    title: 'Maujooda Staff Ka Password Reset Karna, Unlock Karna Aur WhatsApp Par Share Karna',
    rightPill: 'Password / Share',
    pillColor: '#0284c7',
    purpose: 'Agar koi staff (maslan Bilal ya Ahmed) apna password bhool jaye ya 5 ghalat koshishon se lock ho jaye, to Owner 5 second mein naya password set kar ke WhatsApp share card khol sakta hai.',
    tabPath: 'STAFF LOGINS & OWNER AUDIT > Password / Share Button',
    bullets: [
      '<b>Password / Share Modal (Nishan 1):</b> Kisi bhi staff card par <b>Password / Share</b> dabayein — naya password likhein (yeh lock hue account ko khud unlock bhi kar deta hai!).',
      '<b>Save & Show Share Card (Nishan 2):</b> Click karte hi Ready-to-Share card khul jata hai jismein Portal Link, Staff Name, Role, Username aur Password hota hai — <b>Copy for WhatsApp</b> daba kar seedha staff ke WhatsApp par paste kar dein!',
    ],
    outcome: 'Staff ko kabhi login ka masla nahi aata aur Owner har waqt poora control apne haath mein rakhta hai.',
    shot: '34b-owner-password-share-modal.png',
    legends: [
      { kind: '1', text: '1: Set New Password & Unlock' },
      { kind: '2', text: '2: Show WhatsApp Share Card' },
    ],
    note: 'Password reset karne ka action bhi permanent Audit Trail mein save hota hai.',
  },
  {
    step: 39,
    chapter: 'Chapter 8: Tamper-Proof Staff Activity & Audit Trail',
    headerBadge: 'AUDIT TRAIL',
    title: 'Permanent Staff Activity & Audit Trail — Kis Ne Kab Kya Kiya (Before -> After, Zero Delete!)',
    rightPill: 'Zero Delete Log',
    pillColor: '#7c3aed',
    purpose: 'System ka sabse taqatwar security feature: Har login, har bill, har nayi medicine, har price change, har edit/delete/recover aur har payment ka pakka saboot — jise koi delete nahi kar sakta!',
    tabPath: 'STAFF LOGINS & OWNER AUDIT > Scroll Down (Audit Trail)',
    bullets: [
      '<b>Staff Ke Naam Se Filter Karein (Nishan 1):</b> Dropdown se kisi bhi staff member (maslan Bilal ya Ahmed) ko select karein — uske poore din aur mahine ki ek-ek harkat samne aa jayegi!',
      '<b>Permanent Before -> After Log (Nishan 2):</b> Har line mein Date & Time (PKT), Staff Name & Role, Action Badge (<code>SALE_CREATE</code>, <code>MEDICINE_CREATE</code>, <code>MEDICINE_UPDATE</code>, <code>PRICE_UPDATE</code>, <code>MEDICINE_SOFT_DELETE</code>, <code>MEDICINE_RECOVER</code>) aur <b>Before -> After</b> values dikhti hain.',
      '<b>Edit & Print Audit Report:</b> Oopar right par <b>Edit & Print Audit</b> button se poori audit report A4 Landscape par print ya PDF kar sakte hain.',
    ],
    outcome: 'Cloud Firestore Rules aur Local SQLite Triggers dono par <code>UPDATE</code> aur <code>DELETE</code> sakhti se band hain — audit log 100% tamper-proof hai!',
    shot: '35-owner-audit-trail.png',
    legends: [
      { kind: 'tab', text: '▶ Staff Logins & Owner Audit' },
      { kind: '1', text: '1: Filter By Staff Member' },
      { kind: '2', text: '2: Immutable Before->After Log' },
    ],
    note: 'Owner ko rozana raat ko sirf 1 minute Audit Trail dekh lene se poori pharmacy ki mukammal tassalli ho jati hai.',
  },

  // ==================== CHAPTER 9: UNIVERSAL EDITABLE PRINT & PDF STUDIO ====================
  {
    step: 40,
    chapter: 'Chapter 9: Universal Editable Print & PDF Studio',
    headerBadge: 'EDITABLE PRINT',
    title: 'Editable Print & PDF Studio — Print Se Pehle Header, Title, Custom Fields & Format Badalna',
    rightPill: '4 Paper Formats',
    pillColor: '#0d9488',
    purpose: 'ERP ke har module (Dashboard, POS, Today\'s Sold, Stock, Ledger, Purchases, Reports, Udhaar, Audit) mein Print karne se pehle aap koi bhi lafz, clinic header, doctor name ya paper size khud edit kar sakte hain!',
    tabPath: 'ANY MODULE > Edit & Print Button',
    bullets: [
      '<b>4 Paper Sizes Chunein (Nishan 1):</b> <b>Thermal 80mm</b> (POS roll printer), <b>A5 Half-Page</b> (chhoti slip), <b>A4 Portrait</b> (seedha page) aur <b>A4 Landscape</b> (chauri report) — 1 click par live preview badal jata hai!',
      '<b>Clinic Header, Title & Custom Fields Edit Karein (Nishan 2):</b> Clinic Name, Address, Phone, License # edit karein (Owner <b>Save Default</b> se hamesha ke liye save bhi kar sakta hai!). Document Title, Subtitle ya <b>+ Add Custom Field</b> (e.g. <code>Doctor Name: Dr. Manzar</code>, <code>Token #</code>) shamil karein.',
      '<b>Print Now ya Download PDF (Nishan 3):</b> Right side par live kagaz preview dekhein, phir <b>Print Now</b> (direct printer) ya <b>Download PDF</b> (exact edited PDF file) par click karein!',
    ],
    outcome: 'Aapko har tarah ke clinic printer aur har custom zaroorat ke liye bilkul professional, editable printouts 1 click mein mil jate hain.',
    shot: '36-print-studio-a4-editor.png',
    legends: [
      { kind: '1', text: '1: 4 Paper Sizes (80mm/A5/A4)' },
      { kind: '2', text: '2: Edit Header, Title & Fields' },
      { kind: '3', text: '3: Print Now & Download PDF' },
    ],
    note: 'Aap neeche checkboxes se Clinic Address/License ya Signature & Clinic Stamp Box ko show/hide bhi kar sakte hain.',
  },
  {
    step: 41,
    chapter: 'Chapter 9: Inline Row Editing & Thermal 80mm Preview',
    headerBadge: 'INLINE EDIT & 80MM',
    title: 'Print Ki Har Line Edit/Remove Karna, Custom Rx Note Add Karna Aur Thermal 80mm Preview',
    rightPill: 'Edit Lines + 80mm',
    pillColor: '#059669',
    purpose: 'Agar print nikalne se pehle kisi ek line ka text/rate theek karna ho, kisi ghair-zaroori row ko print se hatana ho, ya patient ke liye khurak ka note likhna ho — sab live preview ke sath mumkin hai!',
    tabPath: 'EDITABLE PRINT STUDIO > Edit Lines & Thermal 80mm',
    bullets: [
      '<b>Edit Lines / Remove Row (Nishan 1):</b> Left editor mein <b>Edit Lines</b> click karein — print table ki har row editable khul jati hai jahan se kisi cell ko edit ya <b>Remove</b> kar sakte hain (is se asal database change nahi hota, sirf print sheet edit hoti hai!).',
      '<b>Custom Note / Rx Instructions (Nishan 2):</b> Note box mein hidayat likhein maslan <code>Subah shaam 1 goli khane ke baad</code> ya <code>Checked by Dr. Manzar</code> — foran print par neeche box mein aa jati hai.',
      '<b>Live Thermal 80mm Preview (Nishan 3):</b> Thermal 80mm select karne par exact 80mm receipt ka asli preview right side par dikhta hai — Direct Print par exact <code>@page { size: 80mm auto }</code> print hota hai!',
    ],
    outcome: 'Har printout print hone se pehle 100% aapki marzi ke mutabiq check aur customize ho jata hai.',
    shot: '37-print-studio-thermal-editlines.png',
    legends: [
      { kind: '1', text: '1: Inline Edit / Remove Rows' },
      { kind: '2', text: '2: Custom Rx / Audit Note' },
      { kind: '3', text: '3: Live Thermal 80mm Preview' },
    ],
    note: 'Mobile phone par Print Studio kholne par oopar "Edit" aur "Preview" ke 2 clean tabs milte hain taake chhoti screen par bhi aasani se edit aur print ho sake.',
  },

  // ==================== CHAPTER 10: ROLE-BASED ACCESS (RBAC) DEMOS ====================
  {
    step: 42,
    chapter: 'Chapter 10: Pharmacist Staff Role Demo (RBAC)',
    headerBadge: 'PHARMACIST VIEW',
    title: 'Pharmacist Login (Bilal) — Buy Price, Profit, Delete Aur Owner Audit Khud-ba-Khud Band!',
    rightPill: 'Pharmacist RBAC',
    pillColor: '#dc2626',
    purpose: 'Tasdeeq karein ke jab counter staff (Pharmacist) apne account se login karta hai to clinic ke raaz (khareed qeemat, munafa) aur khatarnak options (delete, audit) kaise lock rehte hain.',
    tabPath: 'PHARMACIST LOGIN (bilal) > Available Medicine Stock',
    bullets: [
      '<b>Owner Audit Tab Ghayab (Nishan 1):</b> Sidebar mein <b>Staff Logins & Owner Audit</b> tab Pharmacist ko bilkul nazar hi nahi aata.',
      '<b>Buy Price & Profit Bilkul Hide (Nishan 2):</b> Stock table mein sirf <b>Sale Price</b> dikhti hai — khareed qeemat (Buy Price), Dashboard Net Profit aur Reports Profit sab hide hain!',
      '<b>Delete & Recover Blocked (Nishan 3):</b> Actions mein koi <b>Delete</b> button nahi aur na hi <b>Deleted / Recover</b> bin! Pharmacist sirf POS sale (max 5% discount), Today\'s Sold aur Stock check/add kar sakta hai.',
    ],
    outcome: 'Owner bina kisi fikr ke pharmacy counter apne staff ke hawale kar sakta hai — maliyaati raaz aur data 100% mehfooz rehte hain.',
    shot: '38-pharmacist-rbac-restricted.png',
    legends: [
      { kind: '1', text: '1: Owner Audit Tab Hidden' },
      { kind: '2', text: '2: Buy Price & Profit Hidden' },
      { kind: '3', text: '3: Delete Button Blocked' },
    ],
    note: 'Backend API aur Cloud rules dono level par RBAC enforce hota hai — koi staff URL badal kar bhi profit ya audit nahi dekh sakta.',
  },
  {
    step: 43,
    chapter: 'Chapter 10: Purchase Staff Role Demo (RBAC)',
    headerBadge: 'PURCHASE STAFF',
    title: 'Purchase Staff Login (Ahmed) — Purchases, Buy Cost & Excel Import Access (Zero Delete)',
    rightPill: 'Purchase RBAC',
    pillColor: '#0284c7',
    purpose: 'Stock aur distributor bills sambhalne wale staff (Purchase Staff) ko maal enter karne, buy cost dekhne aur Excel import ki sahulat milti hai, jabke Owner Profit, Delete aur Audit locked rehte hain.',
    tabPath: 'PURCHASE STAFF LOGIN (ahmed) > Available Medicine Stock',
    bullets: [
      '<b>Purchase Staff Dedicated Access (Nishan 1):</b> Purchases, Suppliers, Supplier Payments, Stock aur POS tak pahunch, jabke Owner Audit & Staff Logins aur Owner Net Profit locked rehte hain.',
      '<b>Buy / Sale Cost Visible (Nishan 2):</b> Purchase invoice banate waqt aur stock check karte waqt Buy Price aur Sale Price dono dikhte hain taake naye rates match kar sakein.',
      '<b>Excel Bulk Import Allowed (Nishan 3):</b> Purchase Staff <b>Template</b> aur <b>Import</b> ke zariye opening stock aur naye distributors ki lists aasani se upload kar sakta hai, aur har entry par uska naam (<code>Ahmed</code>) auto-tag hota hai!',
    ],
    outcome: 'Clinic mein kaam ki safai se taqseem ho jati hai: Owner supervise kare, Purchase Staff maal aur suppliers sambhale, aur Pharmacist counter par tez billing kare.',
    shot: '42-purchase-staff-rbac.png',
    legends: [
      { kind: '1', text: '1: Purchase Staff Menu' },
      { kind: '2', text: '2: Buy & Sale Cost Allowed' },
      { kind: '3', text: '3: Excel Import Ready' },
    ],
    note: 'Purchase Staff bhi koi medicine delete ya recover nahi kar sakta aur kisi batch ka sale price kam nahi kar sakta.',
  },

  // ==================== CHAPTER 11: MOBILE & TABLET RESPONSIVE GUIDE ====================
  {
    step: 44,
    chapter: 'Chapter 11: Mobile Phone Experience (390px)',
    headerBadge: 'MOBILE READY',
    title: 'Mobile Phone Par Stock Control — Dedicated Medicine Cards, Drawer Menu & 1-Click Theme',
    rightPill: 'Mobile Cards',
    pillColor: '#0d9488',
    purpose: 'Dr. Manzar safar mein hon ya ward mein, apne mobile phone par bhi poora clinic ERP bina kisi cutting ya horizontal scroll ke bilkul mobile app ki tarah chala sakte hain.',
    tabPath: 'MOBILE BROWSER (390px) > Available Medicine Stock',
    bullets: [
      '<b>Collapsible Mobile Menu (Nishan 1):</b> Top-left hamburger icon (☰) par click karein to poora navigation drawer side se khul jata hai.',
      '<b>Compact 1-Click Display Mode (Nishan 2):</b> Top bar hamesha locked rehta hai aur 1 click par theme badal jata hai.',
      '<b>Touch-Friendly Medicine Cards (Nishan 3):</b> Mobile par wide table ke bajaye khoobsurat <b>Medicine Cards</b> dikhte hain jin mein Stock, Buy/Sale, FEFO Expiry, <b>Entered By & Date</b>, aur bade touch buttons (<code>Batches</code>, <code>Edit</code>, <code>+ Batch</code>, <code>Ledger</code>, <code>Delete</code>) milte hain!',
    ],
    outcome: 'Mobile phone par 0 horizontal overflow — ek haath se poora stock aur reports check kar sakte hain.',
    shot: '39-mobile-390-stock-cards.png',
    isPortrait: true,
    legends: [
      { kind: '1', text: '1: Mobile Drawer Menu' },
      { kind: '2', text: '2: 1-Click Theme' },
      { kind: '3', text: '3: Touch Medicine Cards' },
    ],
    note: 'Aap mobile Chrome mein menu (⋮) -> "Add to Home Screen" kar ke isay bilkul Android App ke icon ki tarah mobile screen par save kar sakte hain!',
  },
  {
    step: 45,
    chapter: 'Chapter 11: Mobile POS Billing Counter',
    headerBadge: 'MOBILE POS',
    title: 'Mobile Phone Par POS Billing — Barcode Search Aur 1-Tap Strip / Tablet Billing',
    rightPill: 'Mobile POS',
    pillColor: '#059669',
    purpose: 'Agar counter par light chali jaye ya PC band ho to mobile phone par hi POS khol kar foran customer ko bill aur receipt de sakte hain!',
    tabPath: 'MOBILE BROWSER > Menu (☰) > Pharmacy POS Sale',
    bullets: [
      '<b>Instant Mobile Search (Nishan 1):</b> Upar search box mein medicine ka naam ya formula type karte hi medicines filter ho jati hain.',
      '<b>1-Tap Strip / Tablet Add (Nishan 2):</b> Har medicine card par <b>+ Strip</b> aur <b>+ Tablet</b> buttons tap kar ke items bill mein daalein, neeche scroll kar ke payment aur <b>Complete Sale</b> dabayein!',
    ],
    outcome: 'Mobile se banayi hui sale bhi foran Cloud Firestore par sync ho kar laptop aur Owner Dashboard par real-time nazar aati hai.',
    shot: '41-mobile-390-pos-billing.png',
    isPortrait: true,
    legends: [
      { kind: '1', text: '1: Mobile Search Bar' },
      { kind: '2', text: '2: 1-Tap Strip / Tablet Add' },
    ],
    note: 'Mobile par bhi "Today\'s Sold Medicines" dedicated mobile cards mein open hota hai.',
  },
  {
    step: 46,
    chapter: 'Chapter 11: Tablet & iPad Experience (768px)',
    headerBadge: 'TABLET 2-COL',
    title: 'Tablet / iPad View (768px) — Khoobsurat 2-Column Medicine Card Grid & Full Controls',
    rightPill: 'Tablet Grid',
    pillColor: '#2563eb',
    purpose: 'Doctor ke table ya pharmacy counter par iPad / Android Tablet rakh kar istemal karne ke liye smart 2-column grid layout automatically activate ho jata hai.',
    tabPath: 'TABLET / IPAD (768px) > Available Medicine Stock',
    bullets: [
      '<b>By Name / By Entry Date Controls (Nishan 1):</b> Tablet par saare search, staff filter aur sort buttons safai se fit rehte hain.',
      '<b>2-Column Balanced Card Grid (Nishan 2):</b> Har screen par do-do medicines barabar clean cards mein dikhti hain — na koi text cut hota hai, na koi button bahar jata hai!',
      '<b>Entered By & Full Buttons (Nishan 3):</b> Har card par Entered By staff name, Entry Date, Batches, Edit, +Batch, Ledger aur Delete sab touch-friendly size mein maujood hain.',
    ],
    outcome: 'Phone (390px), Tablet (768px), Small Laptop (1024px), Standard Laptop (1280px–1366px) aur Big Desktop (1920px) — har screen par 100% responsive!',
    shot: '40-tablet-768-grid.png',
    isPortrait: true,
    legends: [
      { kind: '1', text: '1: By Name / Entry Date' },
      { kind: '2', text: '2: 2-Column Tablet Grid' },
      { kind: '3', text: '3: Staff Name & Actions' },
    ],
    note: 'Laptop 1024px aur usse bari screens par automatic 5-column / 6-column full-width enterprise table khul jati hai.',
  },
];

function imgToDataUri(filename: string): string {
  const full = path.join(SHOTS_DIR, filename);
  if (!fs.existsSync(full)) throw new Error(`Missing screenshot: ${full}`);
  const b64 = fs.readFileSync(full).toString('base64');
  return `data:image/png;base64,${b64}`;
}

function legendBadgeHtml(leg: { kind: 'tab' | '1' | '2' | '3'; text: string }): string {
  const cls =
    leg.kind === 'tab'
      ? 'leg-tab'
      : leg.kind === '1'
      ? 'leg-1'
      : leg.kind === '2'
      ? 'leg-2'
      : 'leg-3';
  return `<span class="leg-pill ${cls}">${leg.text}</span>`;
}

const TOTAL_PAGES = 2 + PAGES.length + 2; // Cover(1) + Roadmap2/Roles(2) + 46 Screen Pages(3..48) + All Prints Ref(49) + Daily SOP & Shortcuts(50) = 50 Pages!

function renderCoverPage1(): string {
  const roadmap1 = [
    { n: 1, title: 'Portal Login, 5-Attempt Security, 10 Display Modes & Live Cloud Sync', desc: 'Online link open karna, 1-click Light/Dark theme change, sidebar aur offline auto-sync.', tag: 'Getting Started', tagBg: '#e0f2fe', tagFg: '#0369a1', pages: 'Pages 3 se 6' },
    { n: 2, title: 'Owner Dashboard — Live Sales, True Net Profit, Alerts & Quick Shortcuts', desc: 'Aaj ki live bikri, Owner-only asli profit, + Add Medicine & + Staff Login shortcuts, daily staff summary.', tag: 'Owner Control', tagBg: '#dcfce7', tagFg: '#15803d', pages: 'Pages 7 se 9' },
    { n: 3, title: 'Pharmacy POS Sale Counter — Fast FEFO Billing, Cash Change, Hold & Internal Use', desc: 'F2 barcode search, Enter quick-add, Strip/Tablet/Box sale, Baqaya calculator, Hold bill (F4), OPD/Delivery use aur Receipts.', tag: 'POS Billing', tagBg: '#ccfbf1', tagFg: '#0f766e', pages: 'Pages 10 se 15' },
    { n: 4, title: 'Today\'s Sold Medicines — Sold By (Staff) Tracking, Reprints & Safe Returns', desc: 'Alag rozana bikri list, har dawa aur bill par staff ka naam, staff filter, partial return aur full cancel approval.', tag: 'Daily Sales', tagBg: '#e0e7ff', tagFg: '#3730a3', pages: 'Pages 16 se 18' },
    { n: 5, title: 'Available Medicine Stock — A–Z Master, 3-Slot Add, Edit, Delete, Recover & Ledger', desc: 'By Name / By Entry Date view, Entered By filter, Duplicate guard, Batches, Soft-Delete & Recover bin, Ledger, Audit, Merge & Excel Import.', tag: 'Stock Master', tagBg: '#fef3c7', tagFg: '#b45309', pages: 'Pages 19 se 28' },
  ];

  return `
  <section class="page cover-page">
    <div class="cover-banner">
      <div class="cover-brand">
        <div class="brand-logo">+</div>
        <div>
          <div class="brand-name">MANZAR CLINIC</div>
          <div class="brand-sub">&amp; Maternity Home</div>
        </div>
      </div>
      <div class="cover-title-block">
        <div class="cover-kicker">COMPLETE A-TO-Z USER, STAFF &amp; OWNER TUTORIAL MANUAL</div>
        <h1>Manzar General Clinic &amp; Maternity Home<br/>Medical ERP — Mukammal Screen-by-Screen Guide</h1>
        <div class="cover-meta">Prepared for: Dr. Manzar &amp; Pharmacy Team · Ahmedpur Sial · Phase 1: Core + Pharmacy ERP</div>
      </div>
      <div class="cover-status">
        <div class="cs-top">LIVE ON PORTAL</div>
        <div class="cs-mid">100% Mukammal</div>
        <div class="cs-bot">${TOTAL_PAGES} Pages · HD Guide</div>
      </div>
    </div>

    <div class="welcome-card">
      <h2>Assalam-o-Alaikum Dr. Manzar &amp; Team,</h2>
      <p>
        Yeh <b>${TOTAL_PAGES}-page ki mukammal, aasaan aur tasweeri (HD visual) tutorial guide</b> khas aap aur aapke pharmacy staff ke liye banayi gayi hai taake shuru se aakhir tak ERP ka <b>har ek button, har ek screen, har report aur har print</b> baghair kisi mushkil ke samajh aa sake.
      </p>
      <p>
        Is guide mein aapke asli live portal (<b>https://manzar-clinic-erp-pk.web.app</b>) ke <b>46 Ultra-HD screenshots</b> shamil hain. Har tasweer par rangin highlighters — <b>Sabz (▶ Pehle Yeh Tab Kholein)</b> aur <b>1 (Laal), 2 (Peela), 3 (Neela)</b> — bilkul unhi buttons aur khaanon par lagaye gaye hain jahan aapne click ya entry karni hai!
      </p>
    </div>

    <div class="cred-row">
      <div class="cred-box">
        <div class="cred-kicker">LIVE PORTAL LINK &amp; SEEDED STAFF LOGINS (DEMO / TEST)</div>
        <div class="cred-url">https://manzar-clinic-erp-pk.web.app</div>
        <div class="cred-list">
          <span><b>Owner (Dr. Manzar):</b> <code>owner</code> / <code>Owner@123</code></span>
          <span><b>Pharmacist (Bilal):</b> <code>bilal</code> / <code>Bilal@123</code></span>
          <span><b>Purchase Staff (Ahmed):</b> <code>ahmed</code> / <code>Ahmed@123</code></span>
        </div>
      </div>
      <div class="tip-box-right">
        <div class="tip-kicker">IMPORTANT (SHURU KARNE SE PEHLE)</div>
        <div class="tip-main">Nayi update ke baad browser mein<br/><code>Ctrl + Shift + R</code> press karein</div>
        <div class="tip-sub">Localhost Backup: <code>http://localhost:4100</code></div>
      </div>
    </div>

    <div class="roadmap-heading">IS MUKAMMAL ${TOTAL_PAGES}-PAGE GUIDE KA NAQSHA — HISSA 1 (CHAPTERS 1 SE 5)</div>
    <div class="roadmap-list">
      ${roadmap1
        .map(
          (r) => `
        <div class="rm-item">
          <div class="rm-num">${r.n}</div>
          <div class="rm-body">
            <div class="rm-title">${r.title}</div>
            <div class="rm-desc">${r.desc}</div>
          </div>
          <div class="rm-right">
            <span class="rm-tag" style="background:${r.tagBg};color:${r.tagFg};">${r.tag}</span>
            <span class="rm-pages">${r.pages}</span>
          </div>
        </div>`
        )
        .join('')}
    </div>

    <div class="legend-banner">
      <b>Guide Dekhne Ka Aasan Tareeqa:</b> Har screenshot ke bayein sidebar par <b>Sabz (Green ▶)</b> nishaan dikhata hai ke pehle kaunsa tab kholna hai. Uske baad screen ke andar <b>1 (Red), 2 (Amber), 3 (Blue)</b> ke numbered boxes bilkul unhi buttons, columns aur fields par lagaye gaye hain jahan aapne click ya entry karni hai!
    </div>

    <div class="page-footer">
      <span>Manzar General Clinic &amp; Maternity Home — Complete A-to-Z ERP Tutorial Guide</span>
      <span>Page 1 of ${TOTAL_PAGES}</span>
    </div>
  </section>`;
}

function renderCoverPage2(): string {
  const roadmap2 = [
    { n: 6, title: 'Purchases, Suppliers & Distributor Khata (10+1 Bonus & Payments)', desc: 'Multi-item purchase bills, bonus/free schemes, supplier payables, payment entry, +Company / +Supplier.', tag: 'Purchases', tagBg: '#dcfce7', tagFg: '#15803d', pages: 'Pages 29 se 32' },
    { n: 7, title: 'Reports, Daily Cash Closing, Udhaar Khata & Controlled Drugs Register', desc: 'Sales & True Profit P&L, galla cash closing + variance, customer udhaar vasooli (FIFO) aur DRAP register.', tag: 'Reports & Khata', tagBg: '#e0f2fe', tagFg: '#0369a1', pages: 'Pages 33 se 37' },
    { n: 8, title: 'Staff Logins Creation, WhatsApp Share Card, Owner Approvals & Audit Trail', desc: 'Staff ko alag login kaise dena hai, password reset/share, approvals queue, settings, JSON backup aur tamper-proof log.', tag: 'Security & Staff', tagBg: '#ede9fe', tagFg: '#6d28d9', pages: 'Pages 38 se 41' },
    { n: 9, title: 'Universal Editable Print & PDF Studio (Thermal 80mm, A5, A4 Portrait/Landscape)', desc: 'Print se pehle clinic header, title, custom fields, print rows aur Rx note edit kar ke print/PDF nikalna.', tag: 'Editable Prints', tagBg: '#ccfbf1', tagFg: '#0f766e', pages: 'Pages 42 se 43' },
    { n: 10, title: 'Staff Role Security Demos (Pharmacist vs Purchase Staff RBAC)', desc: 'Asli screenshots ke sath tasdeeq ke staff ko Buy Price, Profit, Delete aur Audit kaise hide rehta hai.', tag: 'RBAC Proof', tagBg: '#fee2e2', tagFg: '#b91c1c', pages: 'Pages 44 se 45' },
    { n: 11, title: 'Mobile Phone (390px), Tablet (768px), All 13+ Prints List & Daily Clinic SOP', desc: 'Mobile cards, mobile POS, tablet 2-col grid, tamam 13+ prints ka chart aur subah-se-shaam clinic routine checklist.', tag: 'Mobile & SOP', tagBg: '#fef3c7', tagFg: '#b45309', pages: 'Pages 46 se 50' },
  ];

  const perms = [
    ['Pharmacy POS Billing (Retail + Internal Use)', '✅ Full (100% Disc)', '✅ Full (Max 5% Disc)', '✅ Allowed (0% Disc)'],
    ['Add New Medicine & +Batch Entry (Auto Staff Tagged)', '✅ Allowed', '✅ Allowed', '✅ Allowed'],
    ['View Buy Price (Khareed Qeemat) & Purchase Invoices', '✅ Allowed', '🔒 Strictly Hidden', '✅ Allowed'],
    ['View True Net Profit & Profit Margin %', '✅ Owner Only', '🔒 Strictly Hidden', '🔒 Strictly Hidden'],
    ['Edit Medicine Details (Name / Rack / Packing)', '✅ Allowed', '✅ Allowed (Audited)', '✅ Allowed (Audited)'],
    ['Safe Delete & Deleted / Recover Bin', '✅ Owner Only', '🔒 Blocked', '🔒 Blocked'],
    ['Decrease Batch Sale Price', '✅ Owner Only', '🔒 Blocked', '🔒 Blocked'],
    ['Excel Opening Stock Bulk Import & Suppliers Khata', '✅ Allowed', '🔒 Blocked', '✅ Allowed'],
    ['Customer Returns, Sale Cancel & Stock Adjustments', '✅ Instant Execute', '⏳ Owner Approval', '⏳ Owner Approval'],
    ['Create Staff Logins, Reset Passwords & Deactivate', '✅ Owner Only', '🔒 Blocked', '🔒 Blocked'],
    ['Permanent Tamper-Proof Audit Trail & JSON Backup', '✅ Owner Only', '🔒 Blocked', '🔒 Blocked'],
    ['Editable Print & PDF Studio (80mm / A5 / A4)', '✅ + Save Default Header', '✅ Print / PDF Only', '✅ Print / PDF Only'],
  ];

  return `
  <section class="page">
    <div class="top-bar">
      <span class="tb-left"><b>MANZAR CLINIC ERP</b> &nbsp;|&nbsp; Complete Guide Roadmap (Part 2) &amp; Role Permissions Matrix</span>
      <span class="tb-pill">ROADMAP &amp; ROLES</span>
    </div>

    <div class="page-inner">
      <div class="roadmap-heading" style="margin-top:2px;">IS MUKAMMAL ${TOTAL_PAGES}-PAGE GUIDE KA NAQSHA — HISSA 2 (CHAPTERS 6 SE 11)</div>
      <div class="roadmap-list" style="margin-bottom:10px;">
        ${roadmap2
          .map(
            (r) => `
          <div class="rm-item">
            <div class="rm-num">${r.n}</div>
            <div class="rm-body">
              <div class="rm-title">${r.title}</div>
              <div class="rm-desc">${r.desc}</div>
            </div>
            <div class="rm-right">
              <span class="rm-tag" style="background:${r.tagBg};color:${r.tagFg};">${r.tag}</span>
              <span class="rm-pages">${r.pages}</span>
            </div>
          </div>`
          )
          .join('')}
      </div>

      <div class="roadmap-heading" style="margin-top:6px;">STAFF ROLES &amp; PERMISSIONS MATRIX (OWNER VS PHARMACIST VS PURCHASE STAFF)</div>
      <table class="ref-table">
        <thead>
          <tr>
            <th style="width:43%;">ERP Feature / Ikhtiyar</th>
            <th style="width:19%;">Dr. Manzar (Owner)</th>
            <th style="width:19%;">Pharmacist (Bilal)</th>
            <th style="width:19%;">Purchase Staff (Ahmed)</th>
          </tr>
        </thead>
        <tbody>
          ${perms
            .map(
              (p) => `
            <tr>
              <td><b>${p[0]}</b></td>
              <td>${p[1]}</td>
              <td>${p[2]}</td>
              <td>${p[3]}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>

      <div class="note-box" style="margin-top:10px;">
        <b>Aham Security Rule:</b> Har staff ka apna alag login hota hai. Jab bhi koi staff dawa enter karta hai ya bill banata hai, uska naam automatically <b>Available Stock (Entered By)</b>, <b>Today's Sold (Sold By)</b>, aur <b>Audit Trail</b> teeno jagah record ho jata hai!
      </div>
    </div>

    <div class="page-footer">
      <span>Manzar General Clinic &amp; Maternity Home — Complete A-to-Z ERP Tutorial Guide</span>
      <span>Page 2 of ${TOTAL_PAGES}</span>
    </div>
  </section>`;
}

function renderTutorialPage(p: TutorialPage, pageNum: number): string {
  const dataUri = imgToDataUri(p.shot);
  return `
  <section class="page">
    <div class="top-bar">
      <span class="tb-left"><b>MANZAR CLINIC ERP</b> &nbsp;|&nbsp; ${p.chapter}</span>
      <span class="tb-pill">${p.headerBadge}</span>
    </div>

    <div class="page-inner">
      <div class="step-header">
        <div class="step-circle">${p.step}</div>
        <div class="step-title">${p.title}</div>
        <div class="step-right-pill" style="background:${p.pillColor};">${p.rightPill}</div>
      </div>

      <div class="purpose-box">
        <b>Is Screen Ka Maqsad / Kya Hota Hai:</b> ${p.purpose}
      </div>

      <div class="nav-path-row">
        <span class="nav-path-pill">▶ PEHLE YEH TAB KHOLEIN</span>
        <span class="nav-path-txt">${p.tabPath}</span>
      </div>

      <ul class="bullet-list">
        ${p.bullets.map((b) => `<li>${b}</li>`).join('')}
      </ul>

      <div class="outcome-box">
        <b>Kya nazar aayega (Natija &amp; Tasdeeq):</b> ${p.outcome}
      </div>

      <div class="shot-card">
        <div class="shot-chrome">
          <div class="shot-dots">
            <span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span>
            <span class="shot-chrome-title">Asli Live Portal Screen (Sabz ▶ Tab + 1, 2, 3 Highlights)</span>
          </div>
          <div class="shot-legends">
            ${p.legends.map(legendBadgeHtml).join('')}
          </div>
        </div>
        <div class="shot-img-wrap ${p.isPortrait ? 'shot-portrait-wrap' : ''}">
          <img src="${dataUri}" alt="${p.title}" class="${p.isPortrait ? 'shot-img-portrait' : 'shot-img'}" />
        </div>
      </div>

      <div class="note-box">
        <b>Aham Note:</b> ${p.note}
      </div>
    </div>

    <div class="page-footer">
      <span>Manzar General Clinic &amp; Maternity Home — Complete A-to-Z ERP Tutorial Guide</span>
      <span>Page ${pageNum} of ${TOTAL_PAGES}</span>
    </div>
  </section>`;
}

function renderAllPrintsPage(pageNum: number): string {
  const prints = [
    ['1', 'Owner Dashboard', 'Print Summary (Top Banner)', 'A4 Portrait / A5', 'Aaj ki sales, profit, udhaar, alerts & staff summary'],
    ['2', 'Pharmacy POS Sale', 'Edit & Print Invoice (Receipt Modal)', 'Thermal 80mm / A5 / A4', 'Customer invoice, Doctor/Rx note, batches, paid/udhaar'],
    ['3', 'Pharmacy POS Sale', 'Quick 80mm PDF / Quick A4 PDF', 'Thermal 80mm / A4', '1-click instant thermal ya A4 PDF download'],
    ['4', "Today's Sold Medicines", 'Edit & Print (Top Bar)', 'A4 Landscape / A4', 'Rozana sold medicines list + Sold By (Staff) column'],
    ['5', "Today's Sold Medicines", 'Edit Print / 80mm / A4 (Har Invoice)', 'Thermal 80mm / A5 / A4', 'Kisi bhi purane bill ka editable ya quick reprint'],
    ['6', 'Available Medicine Stock', 'Edit & Print / Excel / PDF', 'A4 Landscape / A4', 'Complete A–Z stock sheet + Entered By & Date + status'],
    ['7', 'Available Medicine Stock', 'Edit & Print (Stock Ledger Modal)', 'A4 Landscape', 'Har medicine ki complete IN/OUT movement history'],
    ['8', 'Purchases & Suppliers', 'Print (Har Purchase Invoice Row)', 'A4 Portrait / A5', 'Supplier purchase invoice, 10+1 bonus, net/paid/due'],
    ['9', 'Purchases & Suppliers', 'Edit & Print (Supplier Ledger Modal)', 'A4 Portrait', 'Distributor ki tamam purchases & payments statement'],
    ['10', 'Reports & Cash Closing', 'Edit & Print / Excel / PDF (Sales)', 'A4 Portrait / Landscape', 'Daily/Weekly/Monthly/Custom Sales & Owner Profit'],
    ['11', 'Reports & Cash Closing', 'Print Slip (Daily Cash Closing)', 'Thermal 80mm / A5', 'Shift cash closing expected vs counted + variance + sign'],
    ['12', 'Reports & Cash Closing', 'Edit & Print Udhaar List & Slip', 'A4 / Thermal 80mm', 'Tamam udhaar customers ki list ya single customer slip'],
    ['13', 'Reports & Cash Closing', 'Edit & Print Register (Controlled)', 'A4 Landscape', 'Official DRAP Controlled / Narcotic Drugs register'],
    ['14', 'Staff Logins & Audit', 'Edit & Print Audit + Staff Login Slip', 'A4 Landscape / A5', 'Tamper-proof audit log report & staff login credential slip'],
  ];

  return `
  <section class="page">
    <div class="top-bar">
      <span class="tb-left"><b>MANZAR CLINIC ERP</b> &nbsp;|&nbsp; Reference Directory: All 14 Connected Prints &amp; Exports</span>
      <span class="tb-pill">ALL ERP PRINTS</span>
    </div>

    <div class="page-inner">
      <div class="step-header">
        <div class="step-circle">★</div>
        <div class="step-title">ERP Ke Tamam 14 Connected Prints, Paper Formats Aur Direct Exports Ki Mukammal Fehrist</div>
        <div class="step-right-pill" style="background:#0d9488;">14 Print Points</div>
      </div>

      <div class="purpose-box">
        <b>Har Print Editable Hai:</b> Neeche diye gaye tamam 14 print points hamare universal <b>Editable Print &amp; PDF Studio</b> se jude hain — aap print ya PDF nikalne se pehle clinic header, title, doctor name, koi bhi table line, Rx note aur signature box edit kar sakte hain!
      </div>

      <table class="ref-table" style="margin-top:8px;">
        <thead>
          <tr>
            <th style="width:5%;">#</th>
            <th style="width:20%;">Module / Screen</th>
            <th style="width:25%;">Button Ka Naam</th>
            <th style="width:17%;">Default Paper</th>
            <th style="width:33%;">Kya Print / Edit Hota Hai</th>
          </tr>
        </thead>
        <tbody>
          ${prints
            .map(
              (r) => `
            <tr>
              <td style="text-align:center;font-weight:800;">${r[0]}</td>
              <td><b>${r[1]}</b></td>
              <td><code>${r[2]}</code></td>
              <td><span class="rm-tag" style="background:#e0f2fe;color:#0369a1;">${r[3]}</span></td>
              <td>${r[4]}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>

      <div class="outcome-box" style="margin-top:12px;">
        <b>Owner Tip ("Save Default" Feature):</b> Agar aap Clinic ka naam, phone number, DRAP license number ya receipt ke neeche likha footer message hamesha ke liye badalna chahein, to kisi bhi print studio mein edit kar ke <b>Save Default</b> click kar dein — agle tamam prints khud-ba-khud naye header ke sath niklein ge!
      </div>

      <div class="note-box" style="margin-top:10px;">
        <b>Printer Setup Tip:</b> Thermal 80mm POS printer ke liye Print Dialog mein Paper Size <b>80mm</b> aur Margins <b>None / Minimum</b> select karein. A4 laser printer ke liye Default A4 settings bilkul perfect print deti hain.
      </div>
    </div>

    <div class="page-footer">
      <span>Manzar General Clinic &amp; Maternity Home — Complete A-to-Z ERP Tutorial Guide</span>
      <span>Page ${pageNum} of ${TOTAL_PAGES}</span>
    </div>
  </section>`;
}

function renderFinalSopPage(pageNum: number): string {
  return `
  <section class="page">
    <div class="top-bar">
      <span class="tb-left"><b>MANZAR CLINIC ERP</b> &nbsp;|&nbsp; Daily Clinic Routine SOP, Shortcuts &amp; Safety Cheat Sheet</span>
      <span class="tb-pill">DAILY SOP &amp; KEYS</span>
    </div>

    <div class="page-inner">
      <div class="step-header">
        <div class="step-circle">✓</div>
        <div class="step-title">Clinic Chalane Ka Rozana Tariqa-Kaar (Morning -> Day -> Night SOP) &amp; Keyboard Shortcuts</div>
        <div class="step-right-pill" style="background:#059669;">Daily Checklist</div>
      </div>

      <div class="sop-grid">
        <div class="sop-card">
          <div class="sop-head" style="background:#0f766e;">1. Subah Clinic Khulte Waqt (Morning Opening)</div>
          <ul>
            <li>Har staff apne <b>apne alag username/password</b> se login kare (kabhi shared login istemal na karein).</li>
            <li><b>Owner Dashboard</b> par <b>Low / Out Stock</b> aur <b>Expiry Alerts</b> check kar ke distributor ka order list kar lein.</li>
            <li>Aankhon ke sukoon ke liye apni pasand ka <b>Display Mode</b> chunein (auto-saved rehta hai).</li>
          </ul>
        </div>
        <div class="sop-card">
          <div class="sop-head" style="background:#0369a1;">2. Din Bhar Counter Billing (Busy POS Routine)</div>
          <ul>
            <li><b>Pharmacy POS Sale</b> kholein — <code>F2</code> daba kar naam/barcode scan karein aur <code>Enter</code> se quick-add karein.</li>
            <li>Cash lete waqt <b>Rs.500 / Rs.1000 / Rs.5000</b> button se auto Change dekhein aur <code>F9</code> se bill complete karein.</li>
            <li>Customer ruke to <code>F4</code> se <b>Hold Bill</b> karein; OPD/Delivery dawaiyon ke liye <b>Clinic Internal Use</b> mode lagayein.</li>
          </ul>
        </div>
        <div class="sop-card">
          <div class="sop-head" style="background:#b45309;">3. Naya Maal Aane Par (Stock &amp; Purchases)</div>
          <ul>
            <li>Distributor ka poora bill <b>Purchases &amp; Suppliers</b> mein <b>10+1 Bonus</b> ke sath enter karein.</li>
            <li>Koi bilkul nayi dawa ho to <b>+ Add Medicine</b> ke 3 slots bharein (duplicate warning zaroor dekhein).</li>
            <li>Pehle se maujood dawa ka naya batch aaye to usi row par <b>+Batch</b> click karein — duplicate na banayein!</li>
          </ul>
        </div>
        <div class="sop-card">
          <div class="sop-head" style="background:#6d28d9;">4. Shaam / Raat Closing (Owner Control)</div>
          <ul>
            <li>Har staff <b>Reports -> Daily Cash Closing</b> mein galla gin kar closing submit kare aur <b>Print Slip</b> nikal le.</li>
            <li>Owner <b>Today's Sold Medicines</b> (Sold By Staff), <b>Dashboard Net Profit</b> aur <b>Pending Approvals</b> check kare.</li>
            <li>Hafte mein ek baar <b>Staff Logins &amp; Audit -> Backup JSON</b> download kar ke USB/PC mein rakh lein aur <b>Sign Out</b> karein!</li>
          </ul>
        </div>
      </div>

      <div class="roadmap-heading" style="margin-top:12px;">FAST KEYBOARD SHORTCUTS CHEAT SHEET (COUNTER SPEED BOOST)</div>
      <table class="ref-table">
        <thead>
          <tr>
            <th style="width:22%;">Shortcut Key</th>
            <th style="width:30%;">Kahan Kaam Karta Hai</th>
            <th style="width:48%;">Kya Hota Hai</th>
          </tr>
        </thead>
        <tbody>
          <tr><td><code>F2</code></td><td>Pharmacy POS Sale</td><td>Seedha Search / Barcode box par cursor le aata hai</td></tr>
          <tr><td><code>Enter</code></td><td>POS Search Box</td><td>Pehli matching available medicine foran Bill (Cart) mein add kar deta hai</td></tr>
          <tr><td><code>F4</code></td><td>Pharmacy POS Sale</td><td>Maujooda bill ko foran Hold par rakh kar agle customer ke liye bill khali kar deta hai</td></tr>
          <tr><td><code>F9</code></td><td>Pharmacy POS Sale</td><td>Current bill ko foran Complete Sale kar ke Invoice &amp; Receipt modal khol deta hai</td></tr>
          <tr><td><code>Ctrl + Shift + R</code></td><td>Kisi Bhi Page Par</td><td>Browser ka purana cache saaf kar ke portal ka sabse naya version load karta hai</td></tr>
        </tbody>
      </table>

      <div class="welcome-card" style="margin-top:12px;border-left:5px solid #0d9488;">
        <h2 style="margin-bottom:4px;">Offline Safety &amp; Cloud Auto-Sync Guarantee</h2>
        <p style="margin:0;">
          Agar clinic mein kabhi internet slow ya band ho jaye to bilkul na ghabrayein — Manzar Clinic ERP <b>Offline-First Persistent Cache</b> par chalta hai. Aapki billing aur entries foran local device par mehfooz ho jati hain aur jaise hi Wi-Fi ya mobile data wapis aata hai, tamam records automatically Google Cloud Firestore par sync ho jate hain.
        </p>
      </div>
    </div>

    <div class="page-footer">
      <span>Manzar General Clinic &amp; Maternity Home — Complete A-to-Z ERP Tutorial Guide</span>
      <span>Page ${pageNum} of ${TOTAL_PAGES}</span>
    </div>
  </section>`;
}

const FULL_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Manzar Clinic ERP — Complete A-to-Z Tutorial Guide</title>
<style>
  @page {
    size: A4 portrait;
    margin: 0;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  body {
    margin: 0;
    padding: 0;
    font-family: 'Segoe UI', 'Inter', system-ui, -apple-system, sans-serif;
    background: #ffffff;
    color: #0f172a;
  }
  code {
    font-family: 'Consolas', 'Courier New', monospace;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    padding: 0.5px 4px;
    border-radius: 4px;
    font-size: 9.2px;
    color: #0f766e;
    font-weight: 700;
  }
  .page {
    width: 210mm;
    height: 297mm;
    padding: 9mm 10mm 11mm 10mm;
    position: relative;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
    display: flex;
    flex-direction: column;
    background: #ffffff;
  }
  .page:last-child {
    page-break-after: auto;
    break-after: auto;
  }

  /* Cover Banner */
  .cover-banner {
    background: linear-gradient(135deg, #0b1f2a 0%, #0f3d4c 55%, #0d6e6e 100%);
    color: #ffffff;
    border-radius: 14px;
    padding: 14px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-bottom: 4px solid #f59e0b;
    margin-bottom: 11px;
  }
  .cover-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .brand-logo {
    width: 38px;
    height: 38px;
    border-radius: 10px;
    background: linear-gradient(135deg, #10b981, #0d9488);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 26px;
    font-weight: 900;
    color: #fff;
    box-shadow: 0 3px 10px rgba(0,0,0,0.3);
  }
  .brand-name {
    font-size: 13px;
    font-weight: 900;
    letter-spacing: 0.04em;
    line-height: 1.1;
  }
  .brand-sub {
    font-size: 9.5px;
    color: #a7f3d0;
    font-weight: 600;
  }
  .cover-title-block {
    flex: 1;
    border-left: 1px solid rgba(255,255,255,0.2);
    padding-left: 12px;
  }
  .cover-kicker {
    font-size: 8.5px;
    font-weight: 800;
    color: #fbbf24;
    letter-spacing: 0.08em;
    margin-bottom: 3px;
  }
  .cover-title-block h1 {
    margin: 0;
    font-size: 14.5px;
    font-weight: 900;
    line-height: 1.25;
  }
  .cover-meta {
    font-size: 9px;
    color: #cbd5e1;
    margin-top: 4px;
  }
  .cover-status {
    background: rgba(255,255,255,0.12);
    border: 1px solid rgba(255,255,255,0.22);
    border-radius: 10px;
    padding: 7px 11px;
    text-align: center;
    flex-shrink: 0;
  }
  .cs-top { font-size: 7.5px; font-weight: 800; color: #fbbf24; letter-spacing: 0.06em; }
  .cs-mid { font-size: 11px; font-weight: 900; color: #fff; margin: 2px 0; }
  .cs-bot { font-size: 8.5px; color: #cbd5e1; }

  /* Welcome & Credentials */
  .welcome-card {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 12px;
    padding: 11px 14px;
    margin-bottom: 10px;
  }
  .welcome-card h2 {
    margin: 0 0 5px 0;
    font-size: 12.5px;
    font-weight: 800;
    color: #0f172a;
  }
  .welcome-card p {
    margin: 0 0 5px 0;
    font-size: 10.2px;
    line-height: 1.48;
    color: #334155;
  }
  .welcome-card p:last-child { margin-bottom: 0; }

  .cred-row {
    display: flex;
    gap: 10px;
    margin-bottom: 11px;
  }
  .cred-box {
    flex: 1.55;
    background: #fffbeb;
    border: 1.5px solid #fcd34d;
    border-radius: 11px;
    padding: 9px 12px;
  }
  .cred-kicker {
    font-size: 8.2px;
    font-weight: 800;
    color: #b45309;
    letter-spacing: 0.05em;
  }
  .cred-url {
    font-size: 13px;
    font-weight: 900;
    color: #0f172a;
    margin: 2px 0 5px 0;
  }
  .cred-list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: 9.2px;
    color: #334155;
  }
  .tip-box-right {
    flex: 1;
    background: #fefce8;
    border: 1.5px solid #fde047;
    border-radius: 11px;
    padding: 9px 11px;
    text-align: center;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .tip-kicker { font-size: 8px; font-weight: 800; color: #a16207; letter-spacing: 0.04em; }
  .tip-main { font-size: 10.2px; font-weight: 800; color: #0f172a; margin: 4px 0; line-height: 1.35; }
  .tip-sub { font-size: 8.5px; color: #64748b; }

  /* Roadmap */
  .roadmap-heading {
    font-size: 9.8px;
    font-weight: 900;
    color: #0369a1;
    letter-spacing: 0.04em;
    margin: 4px 0 6px 0;
  }
  .roadmap-list {
    display: flex;
    flex-direction: column;
    gap: 6.5px;
    margin-bottom: 10px;
  }
  .rm-item {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 7.5px 10px;
  }
  .rm-num {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    background: #0f172a;
    color: #ffffff;
    font-size: 11px;
    font-weight: 900;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .rm-body { flex: 1; min-width: 0; }
  .rm-title { font-size: 10.5px; font-weight: 800; color: #0f172a; line-height: 1.25; }
  .rm-desc { font-size: 9.1px; color: #475569; margin-top: 2px; line-height: 1.32; }
  .rm-right { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
  .rm-tag { font-size: 8.3px; font-weight: 800; padding: 3px 7px; border-radius: 999px; white-space: nowrap; }
  .rm-pages { font-size: 8.5px; font-weight: 800; background: #0284c7; color: #fff; padding: 3px 8px; border-radius: 999px; white-space: nowrap; }

  .legend-banner {
    background: #ecfdf5;
    border: 1.5px solid #86efac;
    border-radius: 10px;
    padding: 9px 12px;
    font-size: 9.5px;
    color: #166534;
    line-height: 1.42;
    margin-top: auto;
    margin-bottom: 10px;
  }

  /* Inner Tutorial Pages */
  .top-bar {
    background: linear-gradient(90deg, #0b1f2a 0%, #0f3d4c 100%);
    color: #ffffff;
    border-radius: 9px;
    padding: 7px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 3px solid #f59e0b;
    margin-bottom: 8px;
    flex-shrink: 0;
  }
  .tb-left { font-size: 9.8px; color: #e2e8f0; }
  .tb-left b { color: #ffffff; letter-spacing: 0.03em; }
  .tb-pill {
    background: rgba(255,255,255,0.16);
    border: 1px solid rgba(255,255,255,0.28);
    color: #ffffff;
    font-size: 8.2px;
    font-weight: 800;
    padding: 2.5px 9px;
    border-radius: 999px;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .page-inner {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .step-header {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-bottom: 6px;
  }
  .step-circle {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    background: #0f172a;
    color: #ffffff;
    font-size: 11px;
    font-weight: 900;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .step-title {
    flex: 1;
    font-size: 12.2px;
    font-weight: 900;
    color: #0f172a;
    line-height: 1.24;
  }
  .step-right-pill {
    color: #ffffff;
    font-size: 8.5px;
    font-weight: 800;
    padding: 3.5px 9px;
    border-radius: 999px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .purpose-box {
    background: #f0f9ff;
    border: 1px solid #bae6fd;
    border-left: 4px solid #0284c7;
    border-radius: 8px;
    padding: 6px 10px;
    font-size: 9.5px;
    line-height: 1.4;
    color: #0c4a6e;
    margin-bottom: 6px;
  }

  .nav-path-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }
  .nav-path-pill {
    background: #059669;
    color: #ffffff;
    font-size: 8.5px;
    font-weight: 800;
    padding: 3px 9px;
    border-radius: 999px;
    letter-spacing: 0.03em;
    white-space: nowrap;
  }
  .nav-path-txt {
    font-size: 9.5px;
    font-weight: 800;
    color: #0f172a;
  }

  .bullet-list {
    margin: 0 0 6px 0;
    padding-left: 16px;
    font-size: 9.6px;
    line-height: 1.42;
    color: #1e293b;
  }
  .bullet-list li {
    margin-bottom: 3.5px;
  }
  .bullet-list li::marker {
    color: #0d9488;
    font-weight: 900;
  }

  .outcome-box {
    background: #ecfdf5;
    border: 1px solid #86efac;
    border-left: 4px solid #059669;
    border-radius: 8px;
    padding: 6px 10px;
    font-size: 9.5px;
    line-height: 1.38;
    color: #14532d;
    margin-bottom: 7px;
  }

  /* Live Screenshot Frame Card */
  .shot-card {
    border: 1.5px solid #cbd5e1;
    border-radius: 12px;
    overflow: hidden;
    background: #ffffff;
    box-shadow: 0 2px 10px rgba(15,23,42,0.06);
    margin-bottom: 7px;
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .shot-chrome {
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    padding: 5px 9px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
    flex-shrink: 0;
  }
  .shot-dots {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .dot-r, .dot-y, .dot-g {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    display: inline-block;
  }
  .dot-r { background: #ef4444; }
  .dot-y { background: #f59e0b; }
  .dot-g { background: #10b981; }
  .shot-chrome-title {
    font-size: 8.7px;
    font-weight: 800;
    color: #334155;
    margin-left: 4px;
  }
  .shot-legends {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  .leg-pill {
    font-size: 7.8px;
    font-weight: 800;
    padding: 2px 6px;
    border-radius: 999px;
    border: 1px solid;
    white-space: nowrap;
  }
  .leg-tab { background: #ecfdf5; color: #047857; border-color: #6ee7b7; }
  .leg-1 { background: #fef2f2; color: #b91c1c; border-color: #fca5a5; }
  .leg-2 { background: #fffbeb; color: #b45309; border-color: #fcd34d; }
  .leg-3 { background: #eff6ff; color: #1d4ed8; border-color: #93c5fd; }

  .shot-img-wrap {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f1f5f9;
    padding: 5px;
    overflow: hidden;
  }
  .shot-img {
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 6px;
    border: 1px solid #cbd5e1;
    display: block;
  }
  .shot-portrait-wrap {
    background: linear-gradient(135deg, #e2e8f0 0%, #f1f5f9 100%);
  }
  .shot-img-portrait {
    max-height: 100%;
    max-width: 68%;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 14px;
    border: 4px solid #1e293b;
    box-shadow: 0 8px 24px rgba(15,23,42,0.22);
    display: block;
  }

  .note-box {
    background: #fffbeb;
    border: 1px solid #fde68a;
    border-left: 4px solid #d97706;
    border-radius: 8px;
    padding: 5.5px 10px;
    font-size: 9px;
    line-height: 1.38;
    color: #92400e;
    flex-shrink: 0;
  }

  /* Tables & SOP */
  .ref-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 9.2px;
  }
  .ref-table th {
    background: #0f2933;
    color: #ffffff;
    text-align: left;
    padding: 6px 8px;
    font-weight: 800;
    border: 1px solid #0f2933;
  }
  .ref-table td {
    padding: 5.5px 8px;
    border: 1px solid #e2e8f0;
    color: #1e293b;
    vertical-align: top;
  }
  .ref-table tr:nth-child(even) td {
    background: #f8fafc;
  }

  .sop-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 6px;
  }
  .sop-card {
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    overflow: hidden;
    background: #ffffff;
  }
  .sop-head {
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
    padding: 6px 10px;
  }
  .sop-card ul {
    margin: 0;
    padding: 8px 12px 8px 24px;
    font-size: 9.3px;
    line-height: 1.44;
    color: #334155;
  }
  .sop-card li {
    margin-bottom: 4px;
  }

  .page-footer {
    position: absolute;
    left: 10mm;
    right: 10mm;
    bottom: 4.5mm;
    border-top: 1px solid #e2e8f0;
    padding-top: 4px;
    display: flex;
    justify-content: space-between;
    font-size: 8.2px;
    color: #64748b;
    font-weight: 600;
  }
</style>
</head>
<body>
  ${renderCoverPage1()}
  ${renderCoverPage2()}
  ${PAGES.map((p, idx) => renderTutorialPage(p, idx + 3)).join('\n')}
  ${renderAllPrintsPage(PAGES.length + 3)}
  ${renderFinalSopPage(PAGES.length + 4)}
</body>
</html>`;

async function buildPdf() {
  console.log(`\n=== Building ${TOTAL_PAGES}-Page Ultra-HD A4 Client Tutorial Guide PDF ===\n`);
  fs.writeFileSync(HTML_OUT, FULL_HTML, 'utf8');
  console.log(`  WROTE  HTML (${(Buffer.byteLength(FULL_HTML) / 1024 / 1024).toFixed(2)} MB)`);

  fs.mkdirSync(path.dirname(PDF_OUT), { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath });
  const page = await browser.newPage();
  try {
    await page.goto(`file:///${HTML_OUT.replace(/\\/g, '/')}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(500);
    await page.pdf({
      path: PDF_OUT,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    });
    const stat = fs.statSync(PDF_OUT);
    console.log(`  SAVED  ${PDF_OUT}`);
    console.log(`  SIZE   ${(stat.size / 1024 / 1024).toFixed(2)} MB (${TOTAL_PAGES} A4 Pages)\n`);
  } finally {
    await browser.close();
  }
}

buildPdf().catch((err) => {
  console.error('PDF BUILD FAILED:', err);
  process.exit(1);
});
