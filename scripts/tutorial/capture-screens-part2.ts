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

interface HighlightSpec {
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

async function annotateAndShot(page: Page, filename: string, highlights: HighlightSpec[], waitMs = 220): Promise<void> {
  if (waitMs > 0) await page.waitForTimeout(waitMs);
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
      if ((await page.locator(h.selector).count()) === 0) {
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
        place: h.place || 'top',
        pad: h.pad ?? 4,
      });
    } catch {
      console.warn(`  [WARN] ${filename}: could not measure -> ${h.selector}`);
    }
  }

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
          position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;
          border:3px solid ${st.border};background:${st.bg};border-radius:10px;
          box-shadow:0 0 0 2px rgba(255,255,255,0.85), 0 4px 14px rgba(0,0,0,0.18);
          box-sizing:border-box;
        `;
        root.appendChild(box);

        const pill = document.createElement('div');
        pill.style.cssText = `
          position:fixed;left:0px;top:0px;display:inline-flex;align-items:center;gap:5px;
          background:${st.badgeBg};color:#fff;font-size:11.5px;font-weight:800;line-height:1;
          padding:4px 9px 4px 5px;border-radius:999px;
          box-shadow:0 3px 10px rgba(0,0,0,0.28), 0 0 0 2px #fff;white-space:nowrap;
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
        if (it.place === 'bottom') { px = x; py = y + h + 6; }
        else if (it.place === 'top-right') { px = x + w - pr.width; py = y - pr.height - 6; }
        else if (it.place === 'bottom-right') { px = x + w - pr.width; py = y + h + 6; }
        else if (it.place === 'right') { px = x + w + 8; py = y + Math.max(0, (h - pr.height) / 2); }
        else if (it.place === 'left') { px = x - pr.width - 8; py = y + Math.max(0, (h - pr.height) / 2); }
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
  await page.evaluate(() => document.getElementById('__erp_tutorial_overlay__')?.remove());
  console.log(`  CAPTURED  ${filename} (${resolved.length} highlights)`);
}

async function setTheme(page: Page, targetName: string) {
  await page.click('header button[aria-label="Choose Specific Display Mode"]');
  await page.waitForSelector('div[aria-label="All 10 Display Modes"]');
  await page.click(`div[aria-label="All 10 Display Modes"] button:has-text("${targetName}")`);
  await page.waitForTimeout(250);
}

async function run() {
  console.log('\n=== Capturing Part 2 (Shots 16 + 25 to 41 = 21 HD Screenshots) ===\n');
  const browser = await chromium.launch({ headless: true, executablePath });
  const context = await browser.newContext({ viewport: { width: 1366, height: 820 }, deviceScaleFactor: 2 });
  const page = await context.newPage();

  try {
    await page.goto(LIVE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('button:has-text("Sign In")', { timeout: 20000 });
    await page.click('button:has-text("Dr. Manzar")');
    await page.click('button:has-text("Sign In")');
    await page.waitForSelector('text=Live Pharmacy Overview', { timeout: 25000 });
    await setTheme(page, 'Medical Teal');

    // Re-capture 16 with all 3 crisp highlights!
    await page.click('aside button:has-text("Today\'s Sold Medicines")');
    await page.waitForSelector('button:has-text("Invoices & Returns")', { timeout: 15000 });
    await page.click('button:has-text("Invoices & Returns")');
    await page.waitForSelector('button:has-text("Return/Cancel")');
    await page.locator('button:has-text("Return/Cancel")').first().click();
    await page.waitForSelector('text=Return / Cancel —', { timeout: 10000 });
    await page.fill('input[placeholder*="unopened"]', 'Customer returned 1 unopened strip');
    await annotateAndShot(page, '16-return-cancel-modal.png', [
      { selector: 'text=Return / Cancel —', kind: '1', label: 'Partial Return ya Full Bill Cancel', place: 'bottom' },
      { selector: 'input[placeholder*="unopened"]', kind: '2', label: 'Wajah (Mandatory Reason) Likhein', place: 'top' },
      { selector: 'button:has-text("Cancel Full")', kind: '3', label: 'Stock Original Batch Mein Wapis!', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Close")');
    await page.waitForTimeout(200);

    // 25: Physical Stock Count Audit Modal
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('main button:has-text("Audit")', { timeout: 15000 });
    await page.click('main button:has-text("Audit")');
    await page.waitForSelector('text=Physical Stock Count Audit', { timeout: 10000 });
    await annotateAndShot(page, '25-stock-physical-audit.png', [
      { selector: 'h3:has-text("Physical Stock Count Audit")', kind: '1', label: 'Shelf Ginti vs System Stock Compare Karein', place: 'bottom' },
      { selector: 'div.fixed input[type="number"] >> nth=0', kind: '2', label: 'Asli Physical Qty Likhein', place: 'left' },
      { selector: 'button:has-text("Save Stock Audit")', kind: '3', label: 'Mismatch Report Audit Log Mein Save', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Close")');
    await page.waitForTimeout(200);

    // 25b: Owner Merge Duplicate Medicines Modal
    await page.click('main button:has-text("Merge")');
    await page.waitForSelector('text=Merge Duplicate', { timeout: 10000 });
    await annotateAndShot(page, '25b-stock-merge-modal.png', [
      { selector: 'div.fixed h3', kind: '1', label: 'Owner-Only Duplicate Merge Tool', place: 'bottom' },
      { selector: 'div.fixed select >> nth=0', kind: '2', label: 'Ghalti Se Bani Duplicate Dawa Chunein', place: 'top' },
      { selector: 'div.fixed button[type="submit"]', kind: '3', label: 'Saare Batches Asli Dawa Mein Shift!', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Cancel")');
    await page.waitForTimeout(200);

    // 26: Multi-Item Purchase Entry Form
    await page.click('aside button:has-text("Purchases & Suppliers")');
    await page.waitForSelector('h3:has-text("New Multi-Item Purchase Invoice")', { timeout: 15000 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '26-purchases-new-invoice.png', [
      { selector: 'aside button:has-text("Purchases & Suppliers")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'h3:has-text("New Multi-Item Purchase Invoice")', kind: '1', label: 'Supplier, Invoice # & Paid Amount', place: 'bottom' },
      { selector: 'button:has-text("Add Another Medicine Line")', kind: '2', label: 'Multi-Item + 10+1 Bonus Scheme', place: 'bottom' },
      { selector: 'button:has-text("Save Purchase & Update Stock")', kind: '3', label: 'Save -> Stock & Supplier Khata Update', place: 'top-right' },
    ]);

    // 27: Suppliers & Recent Purchases
    await page.locator('h3:has-text("Suppliers & Payable Ledger")').scrollIntoViewIfNeeded();
    await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = Math.max(0, m.scrollTop - 80); });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '27-purchases-suppliers-history.png', [
      { selector: 'aside button:has-text("Purchases & Suppliers")', kind: 'tab', label: 'Purchases & Suppliers', place: 'top' },
      { selector: 'h3:has-text("Suppliers & Payable Ledger")', kind: '1', label: 'Har Supplier Ka Baqaya (Payable)', place: 'top' },
      { selector: 'button:has-text("Ledger / Pay") >> nth=0', kind: '2', label: 'Supplier Khata & Payment', place: 'left' },
      { selector: 'h3:has-text("Recent Purchase Invoices")', kind: '3', label: 'Purane Purchase Bills + Print', place: 'top' },
    ]);

    // 28: Supplier Ledger & Payment Modal
    await page.locator('button:has-text("Ledger / Pay")').first().click();
    await page.waitForSelector('text=Current Payable:', { timeout: 10000 });
    await annotateAndShot(page, '28-supplier-ledger-modal.png', [
      { selector: 'text=Current Payable:', kind: '1', label: 'Supplier Ka Live Payable Balance', place: 'bottom' },
      { selector: 'button:has-text("Pay Supplier")', kind: '2', label: 'Payment Record Karein', place: 'bottom-right' },
      { selector: 'div.fixed button:has-text("Edit & Print")', kind: '3', label: 'Supplier Statement Print Karein', place: 'top' },
    ]);
    await page.click('div.fixed button:has-text("Close")');
    await page.waitForTimeout(200);

    // 28b: Add New Supplier Modal
    await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; });
    await page.click('main button:has-text("Supplier") >> nth=0');
    await page.waitForSelector('text=Add New Supplier / Distributor', { timeout: 10000 });
    await annotateAndShot(page, '28b-add-supplier-modal.png', [
      { selector: 'h3:has-text("Add New Supplier")', kind: '1', label: 'Naya Distributor / Wholesaler Add Karein', place: 'bottom' },
      { selector: 'button:has-text("Save Supplier")', kind: '2', label: 'Save -> Foran Purchase Dropdown Mein Ready', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Cancel")');
    await page.waitForTimeout(200);

    // 29: Sales & Profit Report
    await page.click('aside button:has-text("Reports & Cash Closing")');
    await page.waitForSelector('text=Medicine-Wise Sales History', { timeout: 15000 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '29-reports-sales-profit.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'button:has-text("Weekly")', kind: '1', label: 'Daily / Weekly / Monthly / Yearly / Custom', place: 'bottom' },
      { selector: 'text=True Net Profit', kind: '2', label: 'Owner-Only True Batch Profit & Margin %', place: 'top-right' },
      { selector: 'main button:has-text("Edit & Print")', kind: '3', label: 'Edit & Print / Excel / PDF Export', place: 'top' },
    ]);

    // 30: Daily Cash Closing
    await page.click('button:has-text("Daily Cash Closing")');
    await page.waitForSelector('text=Submit Daily Cash Closing', { timeout: 10000 });
    await annotateAndShot(page, '30-reports-cash-closing.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Reports & Cash Closing', place: 'top' },
      { selector: 'text=Expected Cash in Drawer:', kind: '1', label: 'System Calculated Expected Cash', place: 'top' },
      { selector: 'button:has-text("Submit Cash Closing")', kind: '2', label: 'Counted Cash Likhein & Shift Close Karein', place: 'top' },
      { selector: 'button:has-text("Print Slip") >> nth=0', kind: '3', label: 'Thermal Closing Slip Print Karein', place: 'top-right' },
    ]);

    // 31: Customers & Udhaar Khata
    await page.click('button:has-text("Customers & Udhaar")');
    await page.waitForSelector('button:has-text("Collect Due")', { timeout: 10000 });
    await annotateAndShot(page, '31-reports-udhaar-khata.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Reports & Cash Closing', place: 'top' },
      { selector: 'button:has-text("Customers & Udhaar")', kind: '1', label: 'Customers Udhaar (Khata) Tab', place: 'bottom' },
      { selector: 'button:has-text("Collect Due") >> nth=0', kind: '2', label: 'Udhaar Vasooli Record Karein', place: 'left' },
      { selector: 'button:has-text("Edit & Print Udhaar List")', kind: '3', label: 'Full Udhaar List / Customer Slip Print', place: 'bottom-right' },
    ]);

    // 31b: Collect Udhaar Payment Modal
    await page.locator('button:has-text("Collect Due")').first().click();
    await page.waitForSelector('div.fixed h3', { timeout: 10000 });
    await annotateAndShot(page, '31b-collect-udhaar-modal.png', [
      { selector: 'div.fixed h3', kind: '1', label: 'Customer Udhaar Vasooli Form', place: 'bottom' },
      { selector: 'div.fixed input[type="number"]', kind: '2', label: 'Vasool Ki Hui Raqam Likhein (FIFO Auto Clear)', place: 'top' },
      { selector: 'div.fixed button[type="submit"]', kind: '3', label: 'Save -> Balance Khud Kam Ho Jayega!', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Cancel")');
    await page.waitForTimeout(200);

    // 32: Controlled Drugs Register
    await page.click('button:has-text("Controlled Drugs")');
    await page.waitForSelector('button:has-text("Edit & Print Register")', { timeout: 10000 });
    await annotateAndShot(page, '32-reports-controlled-drugs.png', [
      { selector: 'aside button:has-text("Reports & Cash Closing")', kind: 'tab', label: 'Reports & Cash Closing', place: 'top' },
      { selector: 'button:has-text("Controlled Drugs")', kind: '1', label: 'DRAP Controlled Drugs Register', place: 'bottom' },
      { selector: 'button:has-text("Edit & Print Register")', kind: '2', label: 'Official Register Print / PDF', place: 'bottom-right' },
    ]);

    // 33: Staff Logins, Pending Approvals & Clinic Settings
    await page.click('aside button:has-text("Staff Logins & Owner Audit")');
    await page.waitForSelector('text=Staff ko Login Dene Ka 3-Step Tareeqa', { timeout: 15000 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '33-owner-approvals-staff-logins.png', [
      { selector: 'aside button:has-text("Staff Logins & Owner Audit")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
      { selector: 'button:has-text("Approve") >> nth=0', kind: '1', label: 'Staff Requests Approve / Reject Karein', place: 'left' },
      { selector: 'button:has-text("Create Staff Login")', kind: '2', label: '+ Naye Staff Ka Alag Login Banayein', place: 'top' },
      { selector: 'button:has-text("Password / Share") >> nth=0', kind: '3', label: 'Password Reset & WhatsApp Share', place: 'top' },
    ]);

    // 34: Create Staff Login Modal
    await page.click('button:has-text("Create Staff Login")');
    await page.waitForSelector('text=Create Individual Staff Login', { timeout: 10000 });
    await page.fill('input[placeholder*="kamran"]', 'usman');
    await page.fill('input[placeholder*="Kamran"]', 'Usman (Evening Pharmacist)');
    await page.fill('input[placeholder*="Phone"]', '0300-5551234');
    await page.fill('input[type="password"]', 'Usman@123');
    await annotateAndShot(page, '34-owner-create-staff-modal.png', [
      { selector: 'input[placeholder*="kamran"]', kind: '1', label: 'Staff Username & Full Name Likhein', place: 'top' },
      { selector: 'div.fixed select', kind: '2', label: 'Role Chunein (Pharmacist / Purchase / Owner)', place: 'right' },
      { selector: 'button:has-text("Create Account")', kind: '3', label: 'Create -> WhatsApp Login Card Khul Jayega!', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Cancel")');
    await page.waitForTimeout(200);

    // 34b: Password Reset / Share Login Modal
    await page.locator('button:has-text("Password / Share")').first().click();
    await page.waitForSelector('text=Set Password & Share Login', { timeout: 10000 });
    await page.fill('div.fixed input[placeholder*="new password"]', 'Bilal@2026');
    await annotateAndShot(page, '34b-owner-password-share-modal.png', [
      { selector: 'text=Set Password & Share Login', kind: '1', label: 'Maujooda Staff Ka Password Reset Karein', place: 'bottom' },
      { selector: 'button:has-text("Save & Show Share Card")', kind: '2', label: '1-Click WhatsApp Copy & Print Login Card', place: 'top-right' },
    ]);
    await page.click('div.fixed button:has-text("Cancel")');
    await page.waitForTimeout(200);

    // 35: Permanent Tamper-Proof Audit Trail
    await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 9999; });
    await page.waitForTimeout(250);
    await annotateAndShot(page, '35-owner-audit-trail.png', [
      { selector: 'aside button:has-text("Staff Logins & Owner Audit")', kind: 'tab', label: 'Staff Logins & Owner Audit', place: 'top' },
      { selector: 'select[aria-label="Filter Audit by Staff"]', kind: '1', label: 'Har Staff Ka Record Alag Filter Karein', place: 'top-right' },
      { selector: 'h3:has-text("Permanent Staff Activity")', kind: '2', label: 'Tamper-Proof Before -> After Log (Zero Delete!)', place: 'top' },
    ]);

    // 36: Editable Print Studio — A4 Live Editor & Preview
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('main button:has-text("Edit & Print")', { timeout: 15000 });
    await page.click('main button:has-text("Edit & Print")');
    await page.waitForSelector('text=Editable Print & PDF Studio', { timeout: 10000 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '36-print-studio-a4-editor.png', [
      { selector: 'button:has-text("Thermal 80mm")', kind: '1', label: '4 Paper Sizes (80mm / A5 / A4)', place: 'bottom' },
      { selector: 'input[aria-label="Print Document Title"]', kind: '2', label: 'Header, Title, Custom Fields & Note Edit Karein', place: 'top' },
      { selector: 'button:has-text("Print Now")', kind: '3', label: 'Direct Print ya Exact Edited PDF Download', place: 'bottom-right' },
    ]);

    // 37: Inline Edit Lines + Custom Note + Thermal 80mm Preview
    await page.click('button:has-text("Edit Lines")');
    await page.fill('textarea[aria-label="Custom Print Note"]', 'Checked & Verified by Dr. Manzar — Monthly Clinic Stock Audit');
    await page.click('button:has-text("Thermal 80mm")');
    await page.waitForTimeout(250);
    await annotateAndShot(page, '37-print-studio-thermal-editlines.png', [
      { selector: 'button:has-text("Hide Rows")', kind: '1', label: 'Har Print Line Ko Edit ya Remove Karein', place: 'top-right' },
      { selector: 'textarea[aria-label="Custom Print Note"]', kind: '2', label: 'Custom Rx / Audit Note Add Karein', place: 'top' },
      { selector: 'text=Checked & Verified by Dr. Manzar', kind: '3', label: 'Live Thermal 80mm Preview!', place: 'top' },
    ]);
    await page.click('button[aria-label="Close Print Studio"]');
    await page.waitForTimeout(200);

    // 38: Pharmacist RBAC View (Bilal)
    await page.click('aside button:has-text("Sign Out")');
    await page.waitForSelector('button:has-text("Bilal (Pharmacist)")', { timeout: 10000 });
    await page.click('button:has-text("Bilal (Pharmacist)")');
    await page.click('button:has-text("Sign In")');
    await page.waitForSelector('aside button:has-text("Available Medicine Stock")', { timeout: 20000 });
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('tbody tr', { timeout: 15000 });
    await annotateAndShot(page, '38-pharmacist-rbac-restricted.png', [
      { selector: 'aside nav', kind: '1', label: 'Owner Audit Tab Automatically Hidden!', place: 'right' },
      { selector: 'th:has-text("Sale Price")', kind: '2', label: 'Buy Price & Profit Bilkul Hide!', place: 'bottom' },
      { selector: 'tbody tr >> nth=0 >> td:last-child', kind: '3', label: 'Delete Button Blocked (Staff Nahi Hata Sakta)', place: 'left' },
    ]);

    // Back to Owner for Mobile & Tablet responsive shots
    await page.click('aside button:has-text("Sign Out")');
    await page.waitForSelector('button:has-text("Dr. Manzar")');
    await page.click('button:has-text("Dr. Manzar")');
    await page.click('button:has-text("Sign In")');
    await page.waitForSelector('aside button:has-text("Available Medicine Stock")', { timeout: 20000 });
    await setTheme(page, 'Medical Teal');
    await page.click('aside button:has-text("Available Medicine Stock")');
    await page.waitForSelector('tbody tr', { timeout: 15000 });

    // 39: Mobile 390x844 Stock Cards
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '39-mobile-390-stock-cards.png', [
      { selector: 'button[aria-label="Open Navigation Menu"]', kind: '1', label: 'Mobile Menu', place: 'bottom' },
      { selector: 'header button[aria-label="Change Display Mode"]', kind: '2', label: '1-Click Theme', place: 'bottom-right' },
      { selector: 'main .lg\\:hidden .surface >> nth=0', kind: '3', label: 'Mobile Card (Edit / Delete / Batches)', place: 'bottom' },
    ]);

    // 40: Tablet 768x1024 2-Column Card Grid
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(300);
    await annotateAndShot(page, '40-tablet-768-grid.png', [
      { selector: 'button:has-text("By Entry Date")', kind: '1', label: 'By Name / By Entry Date', place: 'top' },
      { selector: 'main .lg\\:hidden .surface >> nth=0', kind: '2', label: 'Clean 2-Column Tablet Grid', place: 'bottom' },
      { selector: 'main .lg\\:hidden .surface >> nth=1', kind: '3', label: 'Entered By + Date + Actions', place: 'bottom' },
    ]);

    // 41: Mobile 390x844 POS Billing
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('button[aria-label="Open Navigation Menu"]');
    await page.waitForTimeout(200);
    await page.click('div.fixed button:has-text("Pharmacy POS Sale")');
    await page.waitForSelector('input[aria-label="Search medicines for POS"]');
    await page.waitForTimeout(300);
    await annotateAndShot(page, '41-mobile-390-pos-billing.png', [
      { selector: 'input[aria-label="Search medicines for POS"]', kind: '1', label: 'Mobile Search & Barcode Scan', place: 'bottom' },
      { selector: 'main .surface button:has-text("+ Strip") >> nth=0', kind: '2', label: '1-Tap Strip / Tablet Add', place: 'bottom' },
    ]);

    console.log('\nALL PART-2 ULTRA-HD ANNOTATED SCREENSHOTS CAPTURED SUCCESSFULLY!\n');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('PART 2 CAPTURE FAILED:', err);
  process.exit(1);
});
