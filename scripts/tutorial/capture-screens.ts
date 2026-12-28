import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from 'playwright-core';

const LIVE_URL = 'https://manzar-clinic-erp-pk.web.app';
const OUT_DIR = path.resolve(process.cwd(), 'scripts/tutorial/shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error('Chrome/Edge not found.');

export interface HighlightSpec {
  selector: string;
  nth?: number;
  kind: 'tab' | '1' | '2' | '3' | '4';
  label: string;
  place?: 'top' | 'bottom' | 'left' | 'right' | 'top-right' | 'bottom-right';
  pad?: number;
}

const STYLES: Record<HighlightSpec['kind'], { border: string; bg: string; badgeBg: string; num: string }> = {
  tab: { border: '#10b981', bg: 'rgba(16,185,129,0.14)', badgeBg: '#059669', num: '▶' },
  '1': { border: '#ef4444', bg: 'rgba(239,68,68,0.10)', badgeBg: '#dc2626', num: '1' },
  '2': { border: '#f59e0b', bg: 'rgba(245,158,11,0.12)', badgeBg: '#d97706', num: '2' },
  '3': { border: '#2563eb', bg: 'rgba(37,99,235,0.10)', badgeBg: '#1d4ed8', num: '3' },
  '4': { border: '#7c3aed', bg: 'rgba(124,58,237,0.10)', badgeBg: '#6d28d9', num: '4' },
};

async function annotateAndShot(
  page: Page,
  filename: string,
  highlights: HighlightSpec[],
  waitMs = 220
): Promise<void> {
  if (waitMs > 0) await page.waitForTimeout(waitMs);

  // Measure real bounding boxes via Playwright locator (supports :has-text, etc.!)
  const resolved: Array<{
    rect: { x: number; y: number; width: number; height: number };
    kind: HighlightSpec['kind'];
    label: string;
    place: HighlightSpec['place'];
    pad: number;
  }> = [];

  for (const h of highlights) {
    try {
      const loc = page.locator(h.selector).nth(h.nth ?? 0);
      const count = await page.locator(h.selector).count();
      if (count === 0) {
        console.warn(`  [WARN] ${filename}: selector not found -> ${h.selector}`);
        continue;
      }
      const box = await loc.boundingBox({ timeout: 2500 });
      if (!box || box.width < 2 || box.height < 2) {
        console.warn(`  [WARN] ${filename}: zero box -> ${h.selector}`);
        continue;
      }
      resolved.push({
        rect: box,
        kind: h.kind,
        label: h.label,
        place: h.place || (h.kind === 'tab' ? 'top' : 'top'),
        pad: h.pad ?? 4,
      });
    } catch {
      console.warn(`  [WARN] ${filename}: could not measure -> ${h.selector}`);
    }
  }

  // Inject pixel-perfect highlighter overlay
  await page.evaluate(
    ({ items, styles }) => {
      document.getElementById('__erp_tutorial_overlay__')?.remove();
      const root = document.createElement('div');
      root.id = '__erp_tutorial_overlay__';
      root.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,sans-serif;';
      document.body.appendChild(root);

      const vw = window.innerWidth;
      const vh = window.innerHeight;

      for (const it of items) {
        const st = styles[it.kind];
        const x = Math.max(2, it.rect.x - it.pad);
        const y = Math.max(2, it.rect.y - it.pad);
        const w = Math.min(vw - x - 2, it.rect.width + it.pad * 2);
        const h = Math.min(vh - y - 2, it.rect.height + it.pad * 2);

        const box = document.createElement('div');
        box.style.cssText = `
          position:fixed;
          left:${x}px;top:${y}px;width:${w}px;height:${h}px;
          border:3px solid ${st.border};
          background:${st.bg};
          border-radius:10px;
          box-shadow:0 0 0 2px rgba(255,255,255,0.85), 0 4px 14px rgba(0,0,0,0.18);
          box-sizing:border-box;
        `;
        root.appendChild(box);

        // Label badge pill
        const pill = document.createElement('div');
        pill.style.cssText = `
          position:fixed;left:0px;top:0px;
          display:inline-flex;align-items:center;gap:5px;
          background:${st.badgeBg};color:#fff;
          font-size:11.5px;font-weight:800;line-height:1;
          padding:4px 9px 4px 5px;border-radius:999px;
          box-shadow:0 3px 10px rgba(0,0,0,0.28), 0 0 0 2px #fff;
          white-space:nowrap;letter-spacing:0.01em;
        `;
        const dot = document.createElement('span');
        dot.textContent = st.num;
        dot.style.cssText = `
          display:inline-flex;align-items:center;justify-content:center;
          width:17px;height:17px;border-radius:999px;
          background:rgba(255,255,255,0.24);color:#fff;font-size:11px;font-weight:900;
        `;
        const txt = document.createElement('span');
        txt.textContent = it.label;
        pill.appendChild(dot);
        pill.appendChild(txt);
        root.appendChild(pill);

        const pr = pill.getBoundingClientRect();
        let px = x;
        let py = y - pr.height - 6;

        if (it.place === 'bottom') {
          px = x;
          py = y + h + 6;
        } else if (it.place === 'top-right') {
          px = x + w - pr.width;
          py = y - pr.height - 6;
        } else if (it.place === 'bottom-right') {
          px = x + w - pr.width;
          py = y + h + 6;
        } else if (it.place === 'right') {
          px = x + w + 8;
          py = y + Math.max(0, (h - pr.height) / 2);
        } else if (it.place === 'left') {
          px = x - pr.width - 8;
          py = y + Math.max(0, (h - pr.height) / 2);
        }

        // Flip if off top or bottom
        if (py < 4) py = y + h + 6;
        if (py + pr.height > vh - 4) py = Math.max(4, y - pr.height - 6);
        px = Math.max(6, Math.min(vw - pr.width - 8, px));

        pill.style.left = `${px}px`;
        pill.style.top = `${py}px`;
      }
    },
    { items: resolved, styles: STYLES }
  );

  await page.screenshot({ path: path.join(OUT_DIR, filename), type: 'png' });

  await page.evaluate(() => {
    document.getElementById('__erp_tutorial_overlay__')?.remove();
  });
  console.log(`  CAPTURED  ${filename} (${resolved.length} highlights)`);
}

async function setTheme(page: Page, targetName: string) {
  for (let i = 0; i < 12; i++) {
    const txt = (await page.locator('header button:has-text("Display Mode")').textContent()) || '';
    if (txt.includes(targetName)) return;
    await page.click('header button:has-text("Display Mode")');
    await page.waitForTimeout(180);
  }
}

async function run() {
  console.log('\n=== Capturing 42 Ultra-HD Annotated Live Screenshots from Firebase ===\n');
  const browser = await chromium.launch({ headless: true, executablePath });
  const context = await browser.newContext({
    viewport: { width: 1366, height: 820 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  try {
    // =========================================================================
    // CHAPTER 1: LOGIN, DISPLAY MODES, SIDEBAR & SECURITY (01 - 04)
    // =========================================================================
    await page.goto(LIVE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('button:has-text("Sign In")', { timeout: 20000 });
    await page.waitForTimeout(400);

    // 01: Login Screen
    await annotateAndShot(page, '01-login-screen.png', [
      { selector: 'button:has-text("Display Mode")', kind: '1', label: '1-Click Color Mode', place: 'bottom-right' },
      { selector: 'input[placeholder*="owner"]', kind: '2', label: 'Staff Username & Password', place: 'top' },
      { selector: 'button:has-text("Sign In")', kind: '3', label: 'Sign In Karein', place: 'bottom' },
    ]);

    // 02: Login Wrong Password Security Guard
    await page.fill('input[placeholder*="owner"]', 'owner');
    await page.fill('input[type="password"]', 'WrongPass123');
    await page.click('button:has-text("Sign In")');
    await page.waitForSelector('[role="alert"]', { timeout: 10000 });
    await annotateAndShot(page, '02-login-security-lockout.png', [
      { selector: '[role="alert"]', kind: '1', label: '5-Attempt Lockout Warning', place: 'top' },
      { selector: 'button:has-text("Dr. Manzar")', kind: '2', label: 'Quick Staff Login Buttons', place: 'bottom' },
    ]);

    // Login as Owner
    await page.click('button:has-text("Dr. Manzar")');
    await page.click('button:has-text("Sign In")');
    await page.waitForSelector('text=Live Pharmacy Overview', { timeout: 25000 });
    await setTheme(page, 'Medical Teal');
    await page.waitForTimeout(400);

    // 03: Display Mode Switcher (Dark Mode Showcase - Night Obsidian)
    await setTheme(page, 'Night Obsidian');
    await page.waitForTimeout(350);
    await page.click('header button[aria-label="Choose Specific Display Mode"]');
    await page.waitForTimeout(250);
    await annotateAndShot(page, '03-display-mode-10-themes.png', [
      { selector: 'header button:has-text("Display Mode")', kind: '1', label: '1-Click Next Color Mode', place: 'left' },
      { selector: 'div[aria-label="All 10 Display Modes"]', kind: '2', label: '10 Light & Dark Themes List', place: 'left' },
    ]);
    // Switch back to crisp Medical Teal Light Mode for readable print screenshots
    await page.click('div[aria-label="All 10 Display Modes"] button:has-text("Medical Teal")');
    await page.waitForTimeout(350);

    // 04: Sidebar Navigation & Live Cloud Sync
    await annotateAndShot(page, '04-sidebar-cloud-sync.png', [
      { selector: 'aside span:has-text("Cloud Firestore")', kind: '1', label: 'Live Cloud / Offline Sync Status', place: 'right' },
      { selector: 'aside nav', kind: '2', label: 'Tamam ERP Modules Menu', place: 'right' },
      { selector: 'aside button:has-text("Sign Out")', kind: '3', label: 'Logged-In Staff & Sign Out', place: 'right' },
    ]);

    // =========================================================================
    // CHAPTER 2: OWNER DASHBOARD (05 - 07)
    // =========================================================================
    // 05: Hero Sales & True Net Profit Banner
    await annotateAndShot(page, '05-dashboard-hero-profit.png', [
      { selector: 'aside button:has-text("Owner Dashboard")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: '.hero-banner', kind: '1', label: 'Live Today Sales, Profit & Monthly Totals', place: 'bottom' },
      { selector: 'button:has-text("Print Summary")', kind: '2', label: 'Edit & Print Daily Summary', place: 'bottom-right' },
    ]);

    // 06: KPI Cards & Quick Access Shortcuts
    await annotateAndShot(page, '06-dashboard-kpis-shortcuts.png', [
      { selector: 'aside button:has-text("Owner Dashboard")', kind: 'tab', label: 'Owner Dashboard', place: 'top' },
      { selector: 'main button:has-text("Low / Out Stock")', kind: '1', label: 'Clickable Live Alert Cards', place: 'top' },
      { selector: 'main button:has-text("+ Add Medicine")', kind: '2', label: '1-Click Add New Medicine', place: 'bottom' },
      { selector: 'main button:has-text("+ Staff Login")', kind: '3', label: '1-Click Create Staff Login', place: 'bottom-right' },
    ]);

    // 07: Dashboard Lower Half — Charts, Staff Accountability & Modular Phases
    await page.evaluate(() => {
      const m = document.querySelector('main');
      if (m) m.scrollTop = 9999;
    });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '07-dashboard-staff-modules.png', [
      { selector: 'h3:has-text("Owner Daily Staff Summary")', kind: '1', label: 'Har Staff Ki Aaj Ki Sales & Entries', place: 'top' },
      { selector: 'h3:has-text("Stock & FEFO Expiry Alerts")', kind: '2', label: 'Low Stock & Expiry Warning List', place: 'top' },
      { selector: 'h3:has-text("Modular ERP Architecture")', kind: '3', label: 'Future OPD / Lab / Maternity Plug-ins', place: 'top' },
    ]);

    // =========================================================================
    // CHAPTER 3: PHARMACY POS SALE COUNTER (08 - 13)
    // =========================================================================
    await page.click('aside button:has-text("Pharmacy POS Sale")');
    await page.waitForSelector('input[aria-label="Search medicines for POS"]');
    await page.waitForTimeout(350);

    // 08: POS Search, FEFO Badges & Multi-Unit Buttons
    await annotateAndShot(page, '08-pos-search-fefo-units.png', [
      { selector: 'aside button:has-text("Pharmacy POS Sale")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'input[aria-label="Search medicines for POS"]', kind: '1', label: 'F2 Barcode / Name Search + Enter Quick-Add', place: 'bottom' },
      { selector: 'main .grid .surface >> nth=0', kind: '2', label: 'FEFO Auto Earliest Expiry + Strip/Tablet/Box', place: 'bottom' },
      { selector: 'main h3:has-text("Current Pharmacy Bill")', kind: '3', label: 'Live Bill & Auto Staff Tag', place: 'bottom-right' },
    ]);

    // Add 2 items to cart for rich billing screenshots
    await page.fill('input[aria-label="Search medicines for POS"]', 'Panadol');
    await page.press('input[aria-label="Search medicines for POS"]', 'Enter');
    await page.waitForTimeout(150);
    await page.fill('input[aria-label="Search medicines for POS"]', 'Augmentin');
    await page.press('input[aria-label="Search medicines for POS"]', 'Enter');
    await page.waitForTimeout(200);

    // 09: Cart, Patient/Customer Selection, Unit Switch & Discount
    await annotateAndShot(page, '09-pos-cart-customer-discount.png', [
      { selector: 'aside button:has-text("Pharmacy POS Sale")', kind: 'tab', label: 'Pharmacy POS Sale', place: 'top' },
      { selector: 'select[aria-label="Select Registered Patient"]', kind: '1', label: 'Walk-in ya Registered Patient Chunein', place: 'top' },
      { selector: 'input[aria-label="Discount Percentage"]', kind: '2', label: 'Role-Capped Discount %', place: 'left' },
      { selector: 'input[aria-label="Paid Amount"]', kind: '3', label: 'Full Paid ya Partial Udhaar', place: 'top-right' },
    ]);

    // 10: Cash Tender & Return Change Calculator
    await page.click('button:has-text("Rs.1000")');
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const el = document.querySelector('input[aria-label="Cash Received"]');
      el?.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(200);
    await annotateAndShot(page, '10-pos-cash-tender-change.png', [
      { selector: 'aside button:has-text("Pharmacy POS Sale")', kind: 'tab', label: 'Pharmacy POS Sale', place: 'top' },
      { selector: 'input[aria-label="Cash Received"]', kind: '1', label: 'Customer Se Mila Cash Likhein / Click Karein', place: 'top-right' },
      { selector: 'span:has-text("Change:")', kind: '2', label: 'Auto Baqaya (Return Change) Hisab', place: 'top' },
      { selector: 'button:has-text("Complete Sale")', kind: '3', label: 'F9 ya Click -> Bill Complete!', place: 'top-right' },
    ]);

    // 11: Hold Bill (F4) & Resume Held Bill
    await page.fill('input[aria-label="Customer Name"]', 'Haji Imran (Waiting)');
    await page.click('button:has-text("Hold Bill")');
    await page.waitForSelector('button:has-text("Haji Imran")', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '11-pos-hold-resume-bill.png', [
      { selector: 'aside button:has-text("Pharmacy POS Sale")', kind: 'tab', label: 'Pharmacy POS Sale', place: 'top' },
      { selector: 'text=Held Bills', kind: '1', label: 'Hold Kiye Hue Bills Ki Patti', place: 'bottom' },
      { selector: 'button:has-text("Haji Imran")', kind: '2', label: '1 Click Par Wapis Resume Karein', place: 'bottom' },
    ]);
    // Resume & clear cleanly so we don't leave a stray held bill
    await page.click('button:has-text("Haji Imran")');
    await page.waitForTimeout(250);

    // 12: Clinic Internal Use Mode (OPD / Delivery Room)
    await page.click('button:has-text("Clinic Internal Use")');
    await page.waitForTimeout(200);
    await page.fill('input[placeholder*="Delivery Room"]', 'Delivery Room — Normal Delivery Case');
    await annotateAndShot(page, '12-pos-clinic-internal-use.png', [
      { selector: 'aside button:has-text("Pharmacy POS Sale")', kind: 'tab', label: 'Pharmacy POS Sale', place: 'top' },
      { selector: 'button:has-text("Clinic Internal Use")', kind: '1', label: 'Clinic Internal Use Mode Active', place: 'bottom' },
      { selector: 'input[placeholder*="Delivery Room"]', kind: '2', label: 'OPD / Ward / Delivery Note Likhein', place: 'top' },
      { selector: 'button:has-text("Issue Stock for Clinic Internal Use")', kind: '3', label: 'Rs. 0 Par Stock Issue (Profit Safe)', place: 'top-right' },
    ]);

    // Switch back to Retail and complete 1 real Panadol 1-tablet bill for the live Receipt Modal shot!
    await page.click('button:has-text("Retail Pharmacy POS")');
    await page.waitForTimeout(200);
    // Clear existing cart items and add 1 Panadol tablet
    while ((await page.locator('button[aria-label^="Remove "]').count()) > 0) {
      await page.locator('button[aria-label^="Remove "]').first().click();
    }
    await page.fill('input[aria-label="Search medicines for POS"]', 'Panadol');
    await page.press('input[aria-label="Search medicines for POS"]', 'Enter');
    await page.waitForSelector('button:has-text("Complete Sale")');
    await page.click('button:has-text("Complete Sale")');
    await page.waitForSelector('text=Sale Completed', { timeout: 15000 });
    await page.waitForTimeout(250);

    // 13: Sale Completed Receipt Modal
    await annotateAndShot(page, '13-pos-receipt-modal.png', [
      { selector: 'text=Sale Completed', kind: '1', label: 'Invoice # + Auto FEFO Batches Deducted', place: 'bottom' },
      { selector: 'button:has-text("Edit & Print Invoice")', kind: '2', label: 'Print Se Pehle Edit & Print Studio', place: 'top' },
      { selector: 'button:has-text("Quick 80mm")', kind: '3', label: '1-Click Thermal 80mm / A4 PDF', place: 'bottom' },
    ]);
    await page.click('button:has-text("New Sale")');
    await page.waitForTimeout(200);

    // =========================================================================
    // CHAPTER 4: TODAY'S SOLD MEDICINES & RETURNS (14 - 16)
    // =========================================================================
    await page.click('aside button:has-text("Today\'s Sold Medicines")');
    await page.waitForSelector('th:has-text("Sold By (Staff)")', { timeout: 15000 });
    await page.waitForTimeout(300);

    // 14: Today's Sold Medicines List + Sold By Staff Column
    await annotateAndShot(page, '14-today-sold-medicines.png', [
      { selector: 'aside button:has-text("Today\'s Sold Medicines")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'input[aria-label="Select Date for Sold Medicines"]', kind: '1', label: 'Kisi Bhi Date Ki Sale Check Karein', place: 'bottom' },
      { selector: 'select[aria-label="Filter Sold Medicines by Staff"]', kind: '2', label: 'Staff Ke Naam Se Filter Karein', place: 'top' },
      { selector: 'th:has-text("Sold By (Staff)")', kind: '3', label: 'Har Dawa Kis Staff Ne Sale Ki!', place: 'bottom' },
    ]);

    // 15: Invoices & Returns Tab
    await page.click('button:has-text("Invoices & Returns")');
    await page.waitForSelector('th:has-text("Invoice #")');
    await page.waitForTimeout(250);
    await annotateAndShot(page, '15-today-sold-invoices.png', [
      { selector: 'aside button:has-text("Today\'s Sold Medicines")', kind: 'tab', label: 'Today\'s Sold Medicines', place: 'top' },
      { selector: 'button:has-text("Invoices & Returns")', kind: '1', label: 'Aaj Ke Tamam Bills Tab', place: 'bottom' },
      { selector: 'tbody tr >> nth=0 >> td >> nth=2', kind: '2', label: 'Har Bill Par Staff Ka Naam', place: 'bottom' },
      { selector: 'tbody tr >> nth=0 >> button:has-text("Edit Print")', kind: '3', label: 'Edit Print / 80mm / A4 / Return', place: 'left' },
    ]);

    // 16: Customer Return / Cancel Modal
    await page.locator('button:has-text("Return/Cancel")').first().click();
    await page.waitForSelector('text=Return / Cancel —', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '16-return-cancel-modal.png', [
      { selector: 'text=Return / Cancel —', kind: '1', label: 'Partial Return ya Full Bill Cancel', place: 'bottom' },
      { selector: 'input[placeholder*="reason" i], textarea[placeholder*="reason" i]', kind: '2', label: 'Wajah (Mandatory Reason) Likhein', place: 'top' },
      { selector: 'button:has-text("Cancel Full")', kind: '3', label: 'Stock Original Batch Mein Wapis!', place: 'top-right' },
    ]);
    await page.click('button:has-text("Close")');
    await page.waitForTimeout(200);

    // =========================================================================
    // CHAPTER 5: AVAILABLE MEDICINE STOCK — A-Z, ADD, EDIT, DELETE, RECOVER (17 - 25)
    // =========================================================================
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('tr:has-text("Panadol")', { timeout: 15000 });
    await page.waitForTimeout(300);

    // 17: Available Stock Overview (By Name, By Entry Date, Entered By Staff, Filters)
    await annotateAndShot(page, '17-stock-overview-az-date.png', [
      { selector: 'aside button:has-text("Available Medicine Stock")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'button:has-text("Add Medicine")', kind: '1', label: '+ Nayi Medicine Enter Karein', place: 'bottom' },
      { selector: 'button:has-text("By Entry Date")', kind: '2', label: 'By Name (A-Z) / By Entry Date / By Expiry', place: 'top' },
      { selector: 'select[aria-label="Filter Stock by Entered Staff"]', kind: '3', label: 'Kis Staff Ne Enter Ki — Filter Karein', place: 'top-right' },
    ]);

    // 18: Add New Medicine Modal — Slot 1 (Name, Duplicate Guard, Rack)
    await page.click('button:has-text("Add Medicine")');
    await page.waitForSelector('text=Slot 1 · Medicine Name', { timeout: 10000 });
    await page.fill('input[placeholder="e.g. Disprin 300mg"]', 'Panadol');
    await page.waitForTimeout(250);
    await annotateAndShot(page, '18-stock-add-slot1-duplicate.png', [
      { selector: 'text=Auto-Tagged:', kind: '1', label: 'Staff Ka Naam Khud Record Hoga!', place: 'bottom-right' },
      { selector: 'text=Similar medicines already exist', kind: '2', label: 'Live Duplicate Guard Warning!', place: 'bottom' },
      { selector: 'input[placeholder="Rack A-01"]', kind: '3', label: 'Rack / Shelf Slot & Min Stock', place: 'top-right' },
    ]);

    // 19: Add New Medicine Modal — Slot 2 & Slot 3 (Entry Date, Auto Batch, Opening Stock)
    await page.fill('input[placeholder="e.g. Disprin 300mg"]', 'Disprin 300mg');
    await page.evaluate(() => {
      const el = document.querySelector('input[aria-label="Medicine Entry Date"]');
      el?.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '19-stock-add-slot2-slot3.png', [
      { selector: 'text=Slot 2 · Packing Units', kind: '1', label: 'Slot 2: Strip/Box Packing & Fridge/Ctrl', place: 'top' },
      { selector: 'input[aria-label="Medicine Entry Date"]', kind: '2', label: 'Slot 3: Entry Date (By Date)', place: 'top' },
      { selector: 'button:has-text("Save Medicine")', kind: '3', label: 'Save -> Foran Stock & POS Mein Ready!', place: 'top-right' },
    ]);
    await page.click('button:has-text("Close")');
    await page.waitForTimeout(200);

    // 20: Expanded Batches (FEFO) + Price / Adjust Buttons
    await page.locator('tr:has-text("Augmentin 625mg") button').first().click();
    await page.waitForSelector('text=Batches for Augmentin 625mg', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '20-stock-batches-fefo.png', [
      { selector: 'aside button:has-text("Available Medicine Stock")', kind: 'tab', label: 'Available Medicine Stock', place: 'top' },
      { selector: 'tr:has-text("Augmentin 625mg") button:has-text("+Batch")', kind: '1', label: 'Naya Batch Add Karein (Zero Duplicate)', place: 'top-right' },
      { selector: 'text=Batches for Augmentin 625mg', kind: '2', label: 'FEFO Expiry Order Batches & Entered By', place: 'top' },
      { selector: 'button:has-text("Adjust / Write-off") >> nth=0', kind: '3', label: 'Price Edit ya Expired Write-Off', place: 'left' },
    ]);
    // Collapse back
    await page.locator('tr:has-text("Augmentin 625mg") button').first().click();
    await page.waitForTimeout(150);

    // 21: Edit Medicine Modal
    await page.locator('tr:has-text("Augmentin 625mg") button:has-text("Edit")').click();
    await page.waitForSelector('text=Edit Medicine —', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '21-stock-edit-medicine.png', [
      { selector: 'h3:has-text("Edit Medicine —")', kind: '1', label: 'Medicine Name, Company, Packing Edit Karein', place: 'bottom' },
      { selector: 'input[aria-label="Edit Rack No"]', kind: '2', label: 'Rack, Barcode, Min Alert Update', place: 'top' },
      { selector: 'button:has-text("Save Changes")', kind: '3', label: 'Save (Audit Trail Mein Auto Record)', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Close")');
    await page.waitForTimeout(200);

    // 22: Safe Delete Confirmation Modal (Does NOT delete — closes safely after shot!)
    await page.locator('tr:has-text("Augmentin 625mg") button:has-text("Delete")').click();
    await page.waitForSelector('text=Delete Medicine (Safe Recoverable)', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '22-stock-safe-delete-modal.png', [
      { selector: 'text=Delete Medicine (Safe Recoverable)', kind: '1', label: 'Safe Soft-Delete (Purani Sales 100% Safe)', place: 'bottom' },
      { selector: 'button:has-text("Confirm Delete")', kind: '2', label: 'Deleted / Recover Bin Mein Bhejein', place: 'top-right' },
    ]);
    await page.click('button:has-text("Cancel")');
    await page.waitForTimeout(200);

    // 23: Deleted / Recover Bin Tab
    await page.click('button:has-text("Deleted / Recover")');
    await page.waitForSelector('text=Deleted / Recover Bin:', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '23-stock-recover-bin.png', [
      { selector: 'aside button:has-text("Available Medicine Stock")', kind: 'tab', label: 'Available Medicine Stock', place: 'top' },
      { selector: 'button:has-text("Deleted / Recover")', kind: '1', label: 'Owner-Only Deleted / Recover Bin', place: 'top' },
      { selector: 'text=Deleted / Recover Bin:', kind: '2', label: 'Kisi Bhi Deleted Dawa Ko 1 Click Recover Karein', place: 'bottom' },
    ]);
    await page.click('button:has-text("Back to Active Stock")');
    await page.waitForTimeout(200);

    // 24: Stock Movement Ledger Modal
    await page.click('button:has-text("Ledger") >> nth=0');
    await page.waitForSelector('text=Stock Movement Ledger', { timeout: 10000 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '24-stock-movement-ledger.png', [
      { selector: 'text=Stock Movement Ledger', kind: '1', label: 'Har Stock IN / OUT Movement Ka Mukammal Record', place: 'bottom' },
      { selector: 'div.fixed button:has-text("Edit & Print")', kind: '2', label: 'Ledger Print / PDF Nikalein', place: 'bottom-right' },
    ]);
    await page.click('div.fixed button:has-text("Close")');
    await page.waitForTimeout(200);
    console.log('\nPART 1 (01-24) CAPTURED CLEANLY!\n');
    return;

    // 25: Physical Stock Audit Modal
    await page.click('button:has-text("Audit") >> nth=0');
    await page.waitForSelector('text=Physical Stock Count Audit', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '25-stock-physical-audit.png', [
      { selector: 'h3:has-text("Physical Stock Count Audit")', kind: '1', label: 'Shelf Ginti vs System Stock Compare Karein', place: 'bottom' },
      { selector: 'div.fixed input[type="number"] >> nth=0', kind: '2', label: 'Asli Physical Qty Likhein', place: 'left' },
      { selector: 'button:has-text("Save Stock Audit")', kind: '3', label: 'Mismatch Report Audit Log Mein Save', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Close")');
    await page.waitForTimeout(200);

    // =========================================================================
    // CHAPTER 6: PURCHASES & SUPPLIERS (26 - 29)
    // =========================================================================
    await page.click('aside button:has-text("Purchases & Suppliers")');
    await page.waitForSelector('h3:has-text("New Multi-Item Purchase Invoice")', { timeout: 15000 });
    await page.waitForTimeout(350);

    // 26: Multi-Item Purchase Entry Form (Bonus 10+1 & Trade Discount)
    await annotateAndShot(page, '26-purchases-new-invoice.png', [
      { selector: 'aside button:has-text("Purchases & Suppliers")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'h3:has-text("New Multi-Item Purchase Invoice")', kind: '1', label: 'Supplier, Invoice # & Paid Amount', place: 'bottom' },
      { selector: 'button:has-text("Add Another Medicine Line")', kind: '2', label: 'Multi-Item + 10+1 Bonus Scheme', place: 'bottom' },
      { selector: 'button:has-text("Save Purchase & Update Stock")', kind: '3', label: 'Save -> Stock & Supplier Khata Auto Update', place: 'top-right' },
    ]);

    // 27: Suppliers List & Recent Purchase Invoices
    await page.evaluate(() => {
      const m = document.querySelector('main');
      if (m) m.scrollTop = 9999;
    });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '27-purchases-suppliers-history.png', [
      { selector: 'aside button:has-text("Purchases & Suppliers")', kind: 'tab', label: 'Purchases & Suppliers', place: 'top' },
      { selector: 'h3:has-text("Suppliers & Payable Ledger")', kind: '1', label: 'Har Supplier Ka Baqaya (Payable)', place: 'top' },
      { selector: 'button:has-text("Ledger / Pay") >> nth=0', kind: '2', label: 'Supplier Khata & Payment', place: 'left' },
      { selector: 'h3:has-text("Recent Purchase Invoices")', kind: '3', label: 'Purane Purchase Bills + Print', place: 'top' },
    ]);

    // 28: Supplier Ledger & Payment Modal
    await page.locator('button:has-text("Ledger / Pay")').first().click();
    await page.waitForSelector('text=Current Payable:', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '28-supplier-ledger-modal.png', [
      { selector: 'text=Current Payable:', kind: '1', label: 'Supplier Ka Live Payable Balance', place: 'bottom' },
      { selector: 'button:has-text("Pay Supplier")', kind: '2', label: 'Payment Record Karein', place: 'bottom-right' },
      { selector: 'div.fixed button:has-text("Edit & Print")', kind: '3', label: 'Supplier Statement Print Karein', place: 'top' },
    ]);
    await page.click('div.fixed button:has-text("Close")');
    await page.waitForTimeout(200);

    // =========================================================================
    // CHAPTER 7: REPORTS, CASH CLOSING, UDHAAR & CONTROLLED DRUGS (29 - 32)
    // =========================================================================
    await page.click('aside button:has-text("Reports & Cash Closing")');
    await page.waitForSelector('text=Medicine-Wise Sales History', { timeout: 15000 });
    await page.waitForTimeout(350);

    // 29: Sales & Profit Report
    await annotateAndShot(page, '29-reports-sales-profit.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'button:has-text("Weekly")', kind: '1', label: 'Daily / Weekly / Monthly / Yearly / Custom', place: 'bottom' },
      { selector: 'text=True Net Profit', kind: '2', label: 'Owner-Only True Batch Profit & Margin %', place: 'top-right' },
      { selector: 'main button:has-text("Edit & Print")', kind: '3', label: 'Edit & Print / Excel / PDF Export', place: 'top' },
    ]);

    // 30: Daily Cash Closing & Shift Handover
    await page.click('button:has-text("Daily Cash Closing")');
    await page.waitForSelector('text=Submit Daily Cash Closing', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '30-reports-cash-closing.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Reports & Cash Closing', place: 'top' },
      { selector: 'text=Expected Cash in Drawer:', kind: '1', label: 'System Calculated Expected Cash', place: 'top' },
      { selector: 'button:has-text("Submit Cash Closing")', kind: '2', label: 'Counted Cash Likhein & Shift Close Karein', place: 'top' },
      { selector: 'button:has-text("Print Slip") >> nth=0', kind: '3', label: 'Thermal Closing Slip Print Karein', place: 'top-right' },
    ]);

    // 31: Customers & Udhaar Khata
    await page.click('button:has-text("Customers & Udhaar")');
    await page.waitForSelector('button:has-text("Collect Due")', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '31-reports-udhaar-khata.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Reports & Cash Closing', place: 'top' },
      { selector: 'button:has-text("Customers & Udhaar")', kind: '1', label: 'Customers Udhaar (Khata) Tab', place: 'bottom' },
      { selector: 'button:has-text("Collect Due") >> nth=0', kind: '2', label: 'Udhaar Vasooli Record Karein', place: 'left' },
      { selector: 'button:has-text("Edit & Print Udhaar List")', kind: '3', label: 'Full Udhaar List / Customer Slip Print', place: 'bottom-right' },
    ]);

    // 32: Controlled Drugs Register (DRAP)
    await page.click('button:has-text("Controlled Drugs")');
    await page.waitForSelector('button:has-text("Edit & Print Register")', { timeout: 10000 });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '32-reports-controlled-drugs.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Reports & Cash Closing', place: 'top' },
      { selector: 'button:has-text("Controlled Drugs")', kind: '1', label: 'DRAP Controlled Drugs Register', place: 'bottom' },
      { selector: 'button:has-text("Edit & Print Register")', kind: '2', label: 'Official Register Print / PDF', place: 'bottom-right' },
    ]);

    // =========================================================================
    // CHAPTER 8: STAFF LOGINS, OWNER APPROVALS, SETTINGS & AUDIT (33 - 37)
    // =========================================================================
    await page.click('aside button:has-text("Staff Logins & Owner Audit")');
    await page.waitForSelector('text=Staff ko Login Dene Ka 3-Step Tareeqa', { timeout: 15000 });
    await page.waitForTimeout(350);

    // 33: Approvals, Staff Logins Guide & Clinic Settings
    await annotateAndShot(page, '33-owner-approvals-staff-logins.png', [
      { selector: 'aside button:has-text("Staff Logins & Owner Audit")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'button:has-text("Approve") >> nth=0', kind: '1', label: 'Staff Requests Approve / Reject Karein', place: 'left' },
      { selector: 'button:has-text("Create Staff Login")', kind: '2', label: '+ Naye Staff Ka Alag Login Banayein', place: 'top' },
      { selector: 'button:has-text("Password / Share") >> nth=0', kind: '3', label: 'Password Reset & WhatsApp Share', place: 'top' },
    ]);

    // 34: Create Individual Staff Login Modal
    await page.click('button:has-text("Create Staff Login")');
    await page.waitForSelector('text=Create Individual Staff Login', { timeout: 10000 });
    await page.fill('input[placeholder*="kamran"]', 'usman');
    await page.fill('input[placeholder*="Kamran"]', 'Usman (Evening Pharmacist)');
    await page.fill('input[placeholder*="Phone"]', '0300-5551234');
    await page.fill('input[type="password"]', 'Usman@123');
    await page.waitForTimeout(200);
    await annotateAndShot(page, '34-owner-create-staff-modal.png', [
      { selector: 'input[placeholder*="kamran"]', kind: '1', label: 'Staff Username & Full Name Likhein', place: 'top' },
      { selector: 'div.fixed select', kind: '2', label: 'Role Chunein (Pharmacist / Purchase / Owner)', place: 'right' },
      { selector: 'button:has-text("Create Account")', kind: '3', label: 'Create -> WhatsApp Login Card Khul Jayega!', place: 'top-right' },
    ]);
    await page.click('button:has-text("Cancel")');
    await page.waitForTimeout(200);

    // 35: Permanent Tamper-Proof Audit Trail (Scrolled down)
    await page.evaluate(() => {
      const m = document.querySelector('main');
      if (m) m.scrollTop = 9999;
    });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '35-owner-audit-trail.png', [
      { selector: 'aside button:has-text("Staff Logins & Owner Audit")', kind: 'tab', label: 'Staff Logins & Owner Audit', place: 'top' },
      { selector: 'select[aria-label="Filter Audit by Staff"]', kind: '1', label: 'Har Staff Ka Record Alag Filter Karein', place: 'top-right' },
      { selector: 'h3:has-text("Permanent Staff Activity")', kind: '2', label: 'Tamper-Proof Before -> After Log (Zero Delete!)', place: 'top' },
    ]);

    // =========================================================================
    // CHAPTER 9: UNIVERSAL EDITABLE PRINT & PDF STUDIO (36 - 38)
    // =========================================================================
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('button:has-text("Edit & Print")');
    await page.click('button:has-text("Edit & Print")');
    await page.waitForSelector('text=Editable Print & PDF Studio', { timeout: 10000 });
    await page.waitForTimeout(350);

    // 36: Editable Print Studio — A4 Live Editor & Preview
    await annotateAndShot(page, '36-print-studio-a4-editor.png', [
      { selector: 'button:has-text("Thermal 80mm")', kind: '1', label: '4 Paper Sizes (80mm / A5 / A4)', place: 'bottom' },
      { selector: 'input[aria-label="Print Document Title"]', kind: '2', label: 'Header, Title, Custom Fields & Note Edit Karein', place: 'top' },
      { selector: 'button:has-text("Print Now")', kind: '3', label: 'Direct Print ya Exact Edited PDF Download', place: 'bottom-right' },
    ]);

    // 37: Inline Edit Lines + Custom Note + Thermal 80mm Preview
    await page.click('button:has-text("Edit Lines")');
    await page.fill('textarea[aria-label="Custom Print Note"]', 'Checked & Verified by Dr. Manzar — Monthly Clinic Stock Audit');
    await page.click('button:has-text("Thermal 80mm")');
    await page.waitForTimeout(300);
    await annotateAndShot(page, '37-print-studio-thermal-editlines.png', [
      { selector: 'button:has-text("Hide Rows")', kind: '1', label: 'Har Print Line Ko Edit ya Remove Karein', place: 'top-right' },
      { selector: 'textarea[aria-label="Custom Print Note"]', kind: '2', label: 'Custom Rx / Audit Note Add Karein', place: 'top' },
      { selector: 'text=Checked & Verified by Dr. Manzar', kind: '3', label: 'Live Thermal 80mm Preview!', place: 'top' },
    ]);
    await page.click('button[aria-label="Close Print Studio"]');
    await page.waitForTimeout(200);

    // =========================================================================
    // CHAPTER 10: PHARMACIST RBAC VIEW (38) + MOBILE & TABLET VIEWS (39 - 40)
    // =========================================================================
    // 38: Pharmacist Login (Bilal) — Showing Restricted Access (No Buy Price / No Profit / No Delete / No Owner Tab!)
    await page.click('aside button:has-text("Sign Out")');
    await page.waitForSelector('button:has-text("Bilal (Pharmacist)")', { timeout: 10000 });
    await page.click('button:has-text("Bilal (Pharmacist)")');
    await page.click('button:has-text("Sign In")');
    await page.waitForSelector('aside button:has-text("Available Medicine Stock")', { timeout: 20000 });
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('tr:has-text("Panadol")', { timeout: 15000 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '38-pharmacist-rbac-restricted.png', [
      { selector: 'aside nav', kind: '1', label: 'Owner Audit Tab Automatically Hidden!', place: 'right' },
      { selector: 'th:has-text("Sale Price")', kind: '2', label: 'Buy Price & Profit Bilkul Hide!', place: 'bottom' },
      { selector: 'tr:has-text("Panadol") td:last-child', kind: '3', label: 'Delete Button Blocked (Staff Nahi Hata Sakta)', place: 'left' },
    ]);

    // Log back in as Owner for Mobile & Tablet responsive shots
    await page.click('aside button:has-text("Sign Out")');
    await page.waitForSelector('button:has-text("Dr. Manzar")');
    await page.click('button:has-text("Dr. Manzar")');
    await page.click('button:has-text("Sign In")');
    await page.waitForSelector('aside button:has-text("Available Medicine Stock")', { timeout: 20000 });
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('tr:has-text("Panadol")', { timeout: 15000 });
    await setTheme(page, 'Medical Teal');

    // 39: Mobile Phone Responsive View (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(350);
    await annotateAndShot(page, '39-mobile-390-stock-cards.png', [
      { selector: 'button[aria-label="Open Navigation Menu"]', kind: '1', label: 'Mobile Menu', place: 'bottom' },
      { selector: 'header button:has-text("Medical Teal")', kind: '2', label: '1-Click Theme', place: 'bottom-right' },
      { selector: 'main .lg\\:hidden .surface >> nth=0', kind: '3', label: 'Mobile Medicine Card (Edit / Delete / Batches)', place: 'bottom' },
    ]);

    // 40: Tablet Responsive View (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(350);
    await annotateAndShot(page, '40-tablet-768-grid.png', [
      { selector: 'button:has-text("By Entry Date")', kind: '1', label: 'By Name / By Entry Date', place: 'top' },
      { selector: 'main .lg\\:hidden .surface >> nth=0', kind: '2', label: 'Clean 2-Column Tablet Card Grid', place: 'bottom' },
      { selector: 'main .lg\\:hidden .surface >> nth=1', kind: '3', label: 'Entered By + Date + Full Action Buttons', place: 'bottom' },
    ]);

    console.log('\nALL 40 ULTRA-HD ANNOTATED LIVE SCREENSHOTS CAPTURED SUCCESSFULLY!\n');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('CAPTURE FAILED:', err);
  process.exit(1);
});
