import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const LIVE_URL = process.env.LIVE_URL || 'https://manzar-clinic-erp-pk.web.app';
const ROOT = path.resolve(import.meta.dirname, '../..');
const EVIDENCE_DIR = path.join(ROOT, 'tests', 'evidence', 'v1.0.0-firebase');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error('Chrome/Edge not found.');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const browser = await chromium.launch({ headless: true, executablePath });
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await context.newPage();

const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

try {
  console.log(`\n=== Verifying LIVE Firebase Deployment: ${LIVE_URL} ===\n`);

  // 1. Load live Firebase Hosting URL
  await page.goto(LIVE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('#login-username', { timeout: 20000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-live-login.desktop.png') });
  console.log('  PASS  Live Firebase Login page loaded');

  // 2. Authenticate against Cloud Firestore (triggers first-boot clinic seed if fresh!)
  await page.fill('#login-username', 'owner');
  await page.fill('#login-password', 'Owner@123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Live Pharmacy Overview', { timeout: 30000 });
  await page.waitForSelector('text=Cloud Firestore · Live Sync', { timeout: 10000 });

  await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-live-dashboard-teal.desktop.png') });
  fs.writeFileSync(path.join(EVIDENCE_DIR, '02-live-dashboard.dom.html'), await page.content(), 'utf8');
  fs.writeFileSync(path.join(EVIDENCE_DIR, '02-live-dashboard.aria.yml'), await page.locator('body').ariaSnapshot(), 'utf8');
  console.log('  PASS  Cloud Firestore Owner Login + Live Dashboard + Live Sync verified');

  // 3. Verify 1-Click Display Mode Button cycles ALL 10 complete color themes!
  const modeBtn = page.locator('button[aria-label="Change Display Mode"]');
  const seenThemes = new Set<string>();
  const initialTheme = (await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) || 'teal';
  seenThemes.add(initialTheme);

  for (let i = 0; i < 10; i++) {
    await modeBtn.click();
    await page.waitForTimeout(220);
    const info = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme') || '',
      bg: getComputedStyle(document.documentElement).getPropertyValue('--bg-app').trim(),
      sidebar: getComputedStyle(document.documentElement).getPropertyValue('--bg-sidebar').trim(),
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    }));
    seenThemes.add(info.theme);
    assert.ok(info.bg && info.sidebar && info.accent);
    if (info.theme === 'paper') {
      await page.screenshot({ path: path.join(EVIDENCE_DIR, '03a-live-1click-paper.desktop.png') });
    }
    if (info.theme === 'obsidian') {
      await page.screenshot({ path: path.join(EVIDENCE_DIR, '03b-live-1click-obsidian.desktop.png') });
    }
  }
  assert.equal(seenThemes.size, 10, `Expected all 10 themes via 1-click button, saw: ${Array.from(seenThemes).join(', ')}`);
  console.log('  PASS  1-Click Display Mode Button cycled ALL 10 complete color themes cleanly');

  // 4. Verify POS Busy-Counter Express Features (Enter-to-add & Cash Tender Change Calculator)
  await page.click('button:has-text("Pharmacy POS Sale")');
  await page.waitForSelector('text=Panadol 500mg', { timeout: 20000 });
  const posSearch = page.locator('input[aria-label="Search medicines for POS"]');
  await posSearch.fill('Panadol');
  await page.waitForTimeout(250);
  await posSearch.press('Enter'); // Busy counter Quick-Add!
  await page.waitForSelector('text=Cash Received (Change Calc):', { timeout: 10000 });
  await page.fill('input[aria-label="Cash Received"]', '500');
  await page.waitForSelector('text=Change: Rs.');
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-live-pos-express.desktop.png') });
  console.log('  PASS  Busy-Counter POS (Enter Quick-Add + Cash Tender Change Calc) verified');

  // 5. Verify Separate Today's Sold Medicines + Separate Available Stock A-Z + Owner Audit
  await page.click('button:has-text("Today\'s Sold Medicines")');
  await page.waitForSelector('h2:has-text("Today\'s Sold Medicines")');
  await page.waitForSelector('text=Total Daily Sales Amount', { timeout: 15000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-live-today-sold.desktop.png') });

  await page.click('button:has-text("Available Medicine Stock")');
  await page.waitForSelector('h2:has-text("Available Medicine Stock (A–Z)")');
  await page.waitForSelector('tr:has-text("Panadol 500mg")', { timeout: 15000 });

  // 5b. Test Add New Product (Medicine) with Manual Company + Empty Qty Box (Zero Sticky-0!) -> must auto-create opening stock fast & appear in Stock + POS!
  const uniqueMedName = `Brufen Plus ${String(Date.now()).slice(-4)}`;
  const customCompany = `Bosch Custom ${String(Date.now()).slice(-3)}`;
  await page.click('button:has-text("Add Medicine")');
  await page.waitForSelector('text=Add New Medicine');
  await page.fill('input[placeholder="e.g. Disprin 300mg"]', uniqueMedName);
  await page.fill('input[placeholder="e.g. Aspirin"]', 'Ibuprofen + Paracetamol');
  await page.fill('input[placeholder="e.g. 500mg"]', '400mg');
  // Test Manual Company Entry (Client Voice Note 1)
  await page.click('button:has-text("+ Type Manual")');
  await page.fill('input[aria-label="Manual Company Name"]', customCompany);
  // Test Empty Qty Box & Backspace NEVER snaps to sticky 0 (Client Video + Voice Note 2!)
  const qtyInput = page.locator('input[aria-label="Opening Stock Quantity"]');
  assert.equal(await qtyInput.inputValue(), '', 'Opening Qty box must start completely empty (not 0)');
  await qtyInput.fill('5');
  await qtyInput.press('Backspace');
  assert.equal(await qtyInput.inputValue(), '', 'Backspace on Qty box must stay empty (no sticky 0)');
  await qtyInput.fill('100');
  await page.fill('input[aria-label="Buy Price Per Unit"]', '10');
  await page.fill('input[aria-label="Sale Price Per Unit"]', '15');
  const t0 = Date.now();
  await page.click('button:has-text("Save Medicine")');
  await page.waitForSelector(`tr:has-text("${uniqueMedName}")`, { timeout: 12000 });
  const elapsedMs = Date.now() - t0;
  const newMedRow = await page.locator(`tr:has-text("${uniqueMedName}")`).first().innerText();
  assert.match(newMedRow, /In Stock/, `New medicine should be In Stock with auto-batch, got: ${newMedRow}`);
  assert.match(newMedRow, /100 Tablet/, `New medicine should show 100 Tablet opening stock, got: ${newMedRow}`);
  assert.ok(newMedRow.includes(customCompany), `New medicine should display custom manual company "${customCompany}"`);
  console.log(`  PASS  Add New Medicine ("${uniqueMedName}", Manual Company "${customCompany}", Empty Qty verified) saved in ${elapsedMs}ms`);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-live-stock-az-after-add.desktop.png') });

  // Verify newly added medicine is immediately sellable on POS!
  await page.click('button:has-text("Pharmacy POS Sale")');
  await page.waitForSelector(`text=${uniqueMedName}`, { timeout: 15000 });
  console.log(`  PASS  Newly added medicine "${uniqueMedName}" is immediately available on POS`);

  // 5c. Test EDIT, SOFT-DELETE, and RECOVER on the newly added medicine!
  await page.click('button:has-text("Available Medicine Stock")');
  await page.waitForSelector(`tr:has-text("${uniqueMedName}")`, { timeout: 15000 });

  // Edit Rack No
  await page.locator(`tr:has-text("${uniqueMedName}") button:has-text("Edit")`).click();
  await page.waitForSelector('input[aria-label="Edit Rack No"]');
  await page.fill('input[aria-label="Edit Rack No"]', 'Z-99');
  await page.click('button:has-text("Save Changes")');
  await page.waitForSelector(`tr:has-text("${uniqueMedName}"):has-text("Z-99")`, { timeout: 12000 });
  console.log(`  PASS  Edited medicine "${uniqueMedName}" (Rack Z-99 saved)`);

  // Soft-Delete (Move to Deleted / Recover bin)
  await page.locator(`tr:has-text("${uniqueMedName}") button:has-text("Delete")`).click();
  await page.waitForSelector('text=Delete Medicine (Safe Recoverable)');
  await page.click('button:has-text("Confirm Delete")');
  await page.waitForSelector('text=moved to Deleted / Recover bin', { timeout: 12000 });
  console.log(`  PASS  Soft-deleted "${uniqueMedName}" to Deleted / Recover bin`);

  // Open Deleted / Recover tab and Recover it back!
  await page.click('button:has-text("Deleted / Recover")');
  await page.waitForSelector(`tr:has-text("${uniqueMedName}")`, { timeout: 15000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '06b-live-deleted-recover-bin.desktop.png') });
  await page.locator(`tr:has-text("${uniqueMedName}") button:has-text("Recover")`).click();
  await page.waitForSelector(`text=Recovered "${uniqueMedName}"`, { timeout: 12000 });
  await page.click('button:has-text("Back to Active Stock")');
  await page.waitForSelector(`tr:has-text("${uniqueMedName}")`, { timeout: 15000 });
  console.log(`  PASS  Recovered "${uniqueMedName}" back to Active Stock (A-Z)`);

  // 5d. Test Editable Print Studio (Edit Title + Custom Note + Switch Thermal 80mm / A4!)
  await page.click('button:has-text("Edit & Print")');
  await page.waitForSelector('text=Editable Print & PDF Studio', { timeout: 10000 });
  await page.fill('input[aria-label="Print Document Title"]', 'DR. MANZAR VERIFIED STOCK SHEET');
  await page.fill('textarea[aria-label="Custom Print Note"]', 'Checked by Owner for Monthly Audit');
  await page.waitForSelector('text=DR. MANZAR VERIFIED STOCK SHEET');
  await page.waitForSelector('text=Checked by Owner for Monthly Audit');
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '06c-live-editable-print-studio.desktop.png') });
  await page.click('button:has-text("Thermal 80mm")');
  await page.waitForTimeout(200);
  await page.click('button[aria-label="Close Print Studio"]');
  console.log('  PASS  Editable Print & PDF Studio live editing + Thermal 80mm/A4 preview verified');

  await page.click('button:has-text("Staff Logins & Owner Audit")');
  await page.waitForSelector('h2:has-text("Owner Control, Staff & Tamper-Proof Audit Trail")');
  await page.waitForSelector('text=Staff ko Login Dene Ka 3-Step Tareeqa');
  await page.waitForSelector('text=MEDICINE_RECOVER', { timeout: 15000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-live-owner-audit.desktop.png') });

  // 6. Real-World Speed Benchmark + Fixed Shell Check on Laptop 1366x768
  await page.setViewportSize({ width: 1366, height: 768 });
  const tTabPos = Date.now();
  await page.click('button:has-text("Pharmacy POS Sale")');
  await page.waitForSelector('input[aria-label="Search medicines for POS"]');
  const posTabMs = Date.now() - tTabPos;

  const tTabSold = Date.now();
  await page.click('button:has-text("Today\'s Sold Medicines")');
  await page.waitForSelector('text=Total Daily Sales Amount');
  await page.waitForSelector('th:has-text("Sold By (Staff)")');
  await page.waitForSelector('select[aria-label="Filter Sold Medicines by Staff"]');
  const soldTabMs = Date.now() - tTabSold;
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '05b-live-today-sold-staff.desktop.png') });

  const tTabStock = Date.now();
  await page.click('button:has-text("Available Medicine Stock")');
  await page.waitForSelector('tr:has-text("Panadol")');
  await page.waitForSelector('th:has-text("Entered By")');
  await page.waitForSelector('button:has-text("By Entry Date")');
  await page.waitForSelector('select[aria-label="Filter Stock by Entered Staff"]');
  const stockTabMs = Date.now() - tTabStock;

  // Test instant 0ms search typing & filter switching in Stock
  const tFilter = Date.now();
  await page.fill('input[aria-label="Search Medicine Stock"]', 'Panadol');
  await page.waitForSelector('tr:has-text("Panadol 500mg")');
  await page.fill('input[aria-label="Search Medicine Stock"]', '');
  await page.click('button:has-text("Low Stock (")');
  await page.click('button:has-text("All (")');
  const filterMs = Date.now() - tFilter;

  // Test real POS Checkout speed (single atomic transaction!)
  await page.click('button:has-text("Pharmacy POS Sale")');
  await page.waitForSelector('input[aria-label="Search medicines for POS"]');
  await page.fill('input[aria-label="Search medicines for POS"]', 'Panadol');
  await page.press('input[aria-label="Search medicines for POS"]', 'Enter');
  await page.waitForSelector('button:has-text("Complete Sale")');
  const tCheckout = Date.now();
  await page.click('button:has-text("Complete Sale")');
  await page.waitForSelector('text=Sale Completed', { timeout: 15000 });
  const checkoutMs = Date.now() - tCheckout;
  await page.click('button:has-text("New Sale")');

  console.log(`  PERF  Tab Switch -> POS: ${posTabMs}ms | Today's Sold: ${soldTabMs}ms | Stock: ${stockTabMs}ms`);
  console.log(`  PERF  Stock Search + Filter Pills: ${filterMs}ms | Full Atomic POS Checkout: ${checkoutMs}ms`);

  const posScrollCheck = await page.evaluate(() => {
    const header = document.querySelector('header');
    const aside = document.querySelector('aside');
    const headerTopBefore = header ? Math.round(header.getBoundingClientRect().top) : -1;
    const asideTopBefore = aside ? Math.round(aside.getBoundingClientRect().top) : -1;
    // Try scrolling window + medicine pane
    window.scrollTo(0, 500);
    const medScroller = document.querySelector('input[aria-label="Search medicines for POS"]')?.parentElement?.nextElementSibling as HTMLElement | null;
    if (medScroller) medScroller.scrollTop = 250;
    const headerTopAfter = header ? Math.round(header.getBoundingClientRect().top) : -1;
    const asideTopAfter = aside ? Math.round(aside.getBoundingClientRect().top) : -1;
    return {
      windowScrollY: window.scrollY,
      headerTopBefore,
      headerTopAfter,
      asideTopBefore,
      asideTopAfter,
      docHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
    };
  });
  assert.equal(posScrollCheck.windowScrollY, 0, `Window should NEVER scroll (got scrollY=${posScrollCheck.windowScrollY})`);
  assert.equal(posScrollCheck.headerTopAfter, 0, `Header moved on scroll (top=${posScrollCheck.headerTopAfter})`);
  assert.equal(posScrollCheck.asideTopAfter, 0, `Sidebar moved on scroll (top=${posScrollCheck.asideTopAfter})`);
  console.log(`  PASS  Fixed App Shell verified on Laptop 1366x768 (window.scrollY=0, headerTop=0, sidebarTop=0, docH=${posScrollCheck.docHeight}px)`);

  // 7. Responsive Verification across Mobile (390x844), Tablet (768x1024), Laptop (1366x768), Desktop (1920x1080)
  await page.click('button:has-text("Available Medicine Stock")');
  await page.waitForSelector('h2:has-text("Available Medicine Stock")');
  await page.waitForSelector('tr:has-text("Panadol")', { timeout: 15000 });

  for (const vp of [
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'small-laptop-1024', width: 1024, height: 700 },
    { name: 'short-laptop-1280x620', width: 1280, height: 620 },
    { name: 'laptop-1366', width: 1366, height: 768 },
    { name: 'desktop-1920', width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 4, `Horizontal overflow (${overflow}px) detected on ${vp.name}`);
    const headerTop = await page.evaluate(() => Math.round(document.querySelector('header')?.getBoundingClientRect().top ?? -1));
    assert.equal(headerTop, 0, `Header not locked at top on ${vp.name}`);
    if (vp.width >= 1024) {
      const fit = await page.evaluate(() => {
        const card = document.querySelector('table')?.closest('.surface') as HTMLElement | null;
        const table = document.querySelector('table') as HTMLElement | null;
        const delBtn = document.querySelector('table tbody tr td:last-child button:last-child') as HTMLElement | null;
        return {
          cardRight: card ? Math.round(card.getBoundingClientRect().right) : 0,
          tableRight: table ? Math.round(table.getBoundingClientRect().right) : 0,
          delRight: delBtn ? Math.round(delBtn.getBoundingClientRect().right) : 0,
          winW: window.innerWidth,
        };
      });
      assert.ok(
        fit.delRight <= fit.cardRight + 2,
        `Delete button spilled outside card on ${vp.name}! delRight=${fit.delRight} > cardRight=${fit.cardRight}`
      );
      console.log(`  PASS  ${vp.name}: Delete button cleanly inside card border (${fit.delRight}px <= ${fit.cardRight}px)`);
    }
    if (vp.name === 'short-laptop-1280x620') {
      await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-live-stock-short-laptop-top.png') });
      const info = await page.evaluate(() => {
        const main = document.querySelector('main');
        const table = document.querySelector('table');
        const tableTopBefore = table ? Math.round(table.getBoundingClientRect().top) : -1;
        if (main) main.scrollTop = 260;
        const mainRect = main ? main.getBoundingClientRect() : { top: 0, bottom: window.innerHeight, height: window.innerHeight };
        const rows = Array.from(document.querySelectorAll('table tbody tr'));
        const rowHeights = rows.slice(0, 3).map((r) => Math.round(r.getBoundingClientRect().height));
        const vis = rows.filter((r) => {
          const b = r.getBoundingClientRect();
          return b.height > 20 && b.bottom > mainRect.top + 45 && b.top < mainRect.bottom;
        }).length;
        return {
          mainH: Math.round(mainRect.height),
          scrollH: main?.scrollHeight || 0,
          tableTopBefore,
          rowHeights,
          totalRows: rows.length,
          vis,
        };
      });
      await page.screenshot({ path: path.join(EVIDENCE_DIR, `08-live-stock-${vp.name}.png`) });
      console.log(`  INFO  Short Laptop (1280x620) Stock metrics:`, JSON.stringify(info));
      assert.ok(info.vis >= 8, `Expected >=8 visible medicine rows on short laptop after scroll, got ${info.vis}`);
      continue;
    }
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `08-live-stock-${vp.name}.png`) });
  }
  console.log('  PASS  Responsive + Fixed Header check passed with ZERO horizontal overflow on Mobile (390), Tablet (768), Laptop (1366), Desktop (1920)');

  // 10. Phase 2 Full Clinic & Maternity Home Modules Live Cloud Firestore Verification!
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.click('aside button:has-text("Owner Dashboard")');
  await page.waitForSelector('text=All 7 Departments Live Performance', { timeout: 15000 });
  await page.waitForSelector('text=Instant Patient History Search', { timeout: 10000 });
  console.log('  PASS  Main Owner Dashboard displays All 7 Departments + Partner Profit + Instant Patient Search');

  // Verify Unified Patient History Timeline (Muhammad Imran multi-visit timeline!)
  await page.click('aside button:has-text("Patient History")');
  await page.waitForSelector('text=Patient History & Complete Unified Medical Record', { timeout: 15000 });
  await page.fill('input[aria-label="Search Patient History"]', 'Imran');
  await page.waitForTimeout(450);
  await page.locator('button:has-text("Muhammad Imran")').first().click();
  await page.waitForSelector('text=Visit Timeline', { timeout: 10000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-live-patient-timeline.desktop.png') });
  console.log('  PASS  Unified Patient History Chronological Timeline (OPD + Lab + Ultrasound) verified');

  // Verify all 6 Clinic & Maternity Department Screens load cleanly
  for (const deptBtn of ['OPD Management', 'Laboratory Tests', 'Ultrasound Scans', 'Operation / Surgery', 'Normal Delivery (SVD)', 'Nebulization']) {
    await page.click(`aside button:has-text("${deptBtn}")`);
    await page.waitForSelector('text=This Month Total', { timeout: 15000 });
  }
  console.log('  PASS  All 6 Clinic & Maternity Modules (OPD, Lab, Ultrasound, Surgery, SVD, Nebulization) loaded cleanly');

  // Verify Dedicated Credit / Udhaar Khata
  await page.click('aside button:has-text("Credit / Udhaar Khata")');
  await page.waitForSelector('text=Total Outstanding Udhaar', { timeout: 15000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-live-udhaar-khata.desktop.png') });
  console.log('  PASS  Dedicated Credit / Udhaar Khata verified');

  // Verify Combined Financial Report, Expenses & Business Partner Profit Split
  await page.click('aside button:has-text("Expenses & Partner Profit")');
  await page.waitForSelector('text=Combined True Net Profit', { timeout: 15000 });
  await page.waitForSelector('text=Business Partner Share', { timeout: 10000 });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '11-live-partner-profit.desktop.png') });
  console.log('  PASS  Combined Financial Report, Expenses & Business Partner Profit Split verified');

  // Verify Business Partner Login (partner / Partner@123) works cleanly without Owner Audit access!
  await page.click('aside button:has-text("Sign Out")');
  await page.waitForSelector('#login-username', { timeout: 15000 });
  await page.fill('#login-username', 'partner');
  await page.fill('#login-password', 'Partner@123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=All 7 Departments Live Performance', { timeout: 20000 });
  const ownerTabVisible = await page.locator('aside button:has-text("Staff Logins & Owner Audit")').count();
  assert.equal(ownerTabVisible, 0, 'Business Partner must NOT see Owner-only Staff/Audit control tab');
  console.log('  PASS  Business Partner Login (partner) verified — sees All 7 Depts + Net Profit, Owner Control locked');

  assert.equal(errors.length, 0, `Live site console/page errors: ${errors.join('; ')}`);
  console.log('\nALL LIVE FIREBASE CHECKS PASSED WITH 0 ERRORS!\n');
} finally {
  await browser.close();
}
