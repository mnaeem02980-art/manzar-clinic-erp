import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import { setDbPath, closeDb } from '../../backend/src/core/db/database.js';
import { createApp } from '../../backend/src/server.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const EVIDENCE_DIR = path.join(ROOT, 'tests', 'evidence', 'v1.0.0');
const TEST_DB = path.join(ROOT, 'data', 'test_e2e_erp.db');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) {
  throw new Error('No Chrome/Edge browser found for Playwright visual DOM tests.');
}

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

async function captureEvidence(
  page: any,
  moduleName: string,
  tcId: string,
  stage: string,
  extraData: Record<string, unknown> = {}
) {
  const dir = path.join(EVIDENCE_DIR, moduleName, tcId);
  ensureDir(dir);

  // Desktop 1366x768 screenshot + DOM + ARIA (per TESTING_POLICY.md)
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(dir, `${stage}.desktop.png`), fullPage: false });

  const domHtml = await page.content();
  fs.writeFileSync(path.join(dir, `${stage}.dom.html`), domHtml, 'utf8');

  const aria = await page.locator('body').ariaSnapshot();
  fs.writeFileSync(path.join(dir, `${stage}.aria.yml`), aria, 'utf8');

  // Mobile 390x844 screenshot (Owner Mobile View per TESTING_POLICY.md)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(dir, `${stage}.mobile.png`), fullPage: false });

  // Restore Desktop viewport
  await page.setViewportSize({ width: 1366, height: 768 });

  if (Object.keys(extraData).length > 0) {
    fs.writeFileSync(path.join(dir, 'data-check.json'), JSON.stringify(extraData, null, 2), 'utf8');
  }
}

for (const ext of ['', '-wal', '-shm']) {
  if (fs.existsSync(TEST_DB + ext)) fs.unlinkSync(TEST_DB + ext);
}
setDbPath(TEST_DB);

const app = createApp();
const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const port = (server.address() as AddressInfo).port;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true, executablePath });
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await context.newPage();

const consoleErrors: string[] = [];
page.on('pageerror', (e) => consoleErrors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});

try {
  console.log('\n=== Manzar Clinic ERP — Playwright Visual + DOM + ARIA + Data Check Suite ===\n');

  // 1. TC-CO-001: Login Screen & Owner Authentication
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await captureEvidence(page, 'core', 'TC-CO-001', '01-before-login');

  await page.fill('#login-username', 'owner');
  await page.fill('#login-password', 'Owner@123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Live Pharmacy Overview');
  await captureEvidence(page, 'core', 'TC-CO-001', '02-after-dashboard', {
    loggedInAs: 'owner',
    role: 'OWNER',
    url: page.url(),
  });
  console.log('  PASS  [TC-CO-001] Owner Login & Live Dashboard (Desktop + Mobile + DOM + ARIA)');

  // 2. TC-CO-011: Verify 1-Click Display Mode Button cycles ALL 10 Complete Color Themes + Persistence
  const expectedCycle = ['sage', 'paper', 'sky', 'sand', 'navy', 'indigo', 'obsidian', 'slatedark', 'forestdark', 'teal'];
  const themeChecks: Array<{ theme: string; domAttr: string | null; bgApp: string; bgSidebar: string; accent: string }> = [];
  const modeBtn = page.locator('button[aria-label="Change Display Mode"]');

  for (const expectedTheme of expectedCycle) {
    await modeBtn.click();
    await page.waitForTimeout(150);
    const info = await page.evaluate(() => ({
      domAttr: document.documentElement.getAttribute('data-theme'),
      bgApp: getComputedStyle(document.documentElement).getPropertyValue('--bg-app').trim(),
      bgSidebar: getComputedStyle(document.documentElement).getPropertyValue('--bg-sidebar').trim(),
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    }));
    assert.equal(info.domAttr, expectedTheme);
    assert.ok(info.bgApp.length > 0 && info.bgSidebar.length > 0 && info.accent.length > 0);
    themeChecks.push({ theme: expectedTheme, ...info });

    if (expectedTheme === 'sage' || expectedTheme === 'paper' || expectedTheme === 'obsidian' || expectedTheme === 'forestdark') {
      await captureEvidence(page, 'core', 'TC-CO-011', `theme-${expectedTheme}`);
    }
  }

  // Click once more -> switches to 'sage', wait for debounced save, reload to verify persistence
  await modeBtn.click();
  await page.waitForTimeout(800);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=Live Pharmacy Overview');
  const persistedTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  assert.equal(persistedTheme, 'sage');
  await captureEvidence(page, 'core', 'TC-CO-011', '02-after-persisted', {
    verifiedThemeCount: themeChecks.length,
    persistedAfterReload: persistedTheme,
    themeChecks,
  });

  // Open direct picker popover and switch back to Teal
  await page.click('button[aria-label="Choose Specific Display Mode"]');
  await page.click('button[role="menuitem"]:has-text("1. Medical Teal Clean")');
  console.log('  PASS  [TC-CO-011] 1-Click Display Mode Button cycles all 10 Complete Color Themes & persists');

  // 3. TC-PH-010 & TC-PH-016: Pharmacy POS Sale (FEFO auto-split) -> Today's Sold Medicines auto-update
  await page.click('button:has-text("Pharmacy POS Sale")');
  await page.waitForSelector('text=Current Pharmacy Bill');
  await captureEvidence(page, 'pharmacy', 'TC-PH-010', '01-before-pos');

  await page.fill('input[aria-label="Search medicines for POS"]', 'Panadol');
  await page.waitForTimeout(150);
  // Click "+ Strip" on Panadol 500mg
  await page.locator('button:has-text("+ Strip")').first().click();
  // Change qty to 8 strips (80 tablets -> triggers FEFO auto-split: 50 PAN-A + 30 PAN-B!)
  await page.fill('input[aria-label="Quantity for Panadol 500mg"]', '8');
  await page.fill('input[aria-label="Customer Name"]', 'Playwright FEFO Patient');
  await page.click('button:has-text("Complete Sale & Generate Invoice")');

  await page.waitForSelector('text=Sale Completed');
  const receiptText = await page.locator('body').innerText();
  assert.match(receiptText, /PAN-A/);
  assert.match(receiptText, /PAN-B/);
  assert.match(receiptText, /Thermal 80mm Receipt/);
  assert.match(receiptText, /A4 Professional Invoice/);
  await captureEvidence(page, 'pharmacy', 'TC-PH-010', '02-after-receipt', {
    fefoBatchesVerified: ['PAN-A', 'PAN-B'],
    dualPrintOptions: ['Thermal 80mm', 'A4 Invoice'],
  });
  console.log('  PASS  [TC-PH-010] POS FEFO Auto-Split + Thermal 80mm & A4 Invoice Receipt Modal');

  // Jump straight to SEPARATE "Today's Sold Medicines" section
  await page.click('button:has-text("View in Today\'s Sold Medicines")');
  await page.waitForSelector('h2:has-text("Today\'s Sold Medicines")');
  const soldText = await page.locator('body').innerText();
  assert.match(soldText, /Panadol 500mg/);
  assert.match(soldText, /Total Daily Sales Amount/);
  await captureEvidence(page, 'pharmacy', 'TC-PH-016', '02-after-today-sold', {
    sectionTitle: "Today's Sold Medicines",
    containsPanadol: true,
  });
  console.log("  PASS  [TC-PH-016/017] Separate Today's Sold Medicines live-updated & verified");

  // 4. TC-PH-001: SEPARATE "Available Medicine Stock (A–Z)" section
  await page.click('button:has-text("Available Medicine Stock")');
  await page.waitForSelector('h2:has-text("Available Medicine Stock (A–Z)")');
  // Expand Panadol row to show batch breakdown
  await page.click('button:has-text("Panadol 500mg")');
  await page.waitForSelector('text=Batches for Panadol 500mg');
  await captureEvidence(page, 'pharmacy', 'TC-PH-001', '02-after-stock-az', {
    sectionTitle: 'Available Medicine Stock (A–Z)',
    expandedMedicine: 'Panadol 500mg',
  });
  console.log('  PASS  [TC-PH-001] Separate Available Medicine Stock (A–Z) + Batch Expansion verified');

  // 5. Purchases, Reports, and Owner Audit Trail
  await page.click('button:has-text("Purchases & Suppliers")');
  await page.waitForSelector('h2:has-text("Purchase Invoices & Suppliers")');
  await captureEvidence(page, 'pharmacy', 'TC-PH-006', '02-after-purchases');

  await page.click('button:has-text("Reports & Cash Closing")');
  await page.waitForSelector('h2:has-text("Reports, Cash Closing")');
  await captureEvidence(page, 'pharmacy', 'TC-PH-025', '02-after-reports');

  await page.click('button:has-text("Owner Audit & Staff")');
  await page.waitForSelector('h2:has-text("Owner Control, Staff & Tamper-Proof Audit Trail")');
  await captureEvidence(page, 'core', 'TC-CO-008', '02-after-owner-audit');
  console.log('  PASS  [TC-PH-006/025/CO-008] Purchases, Reports, and Owner Audit Trail screens verified');

  // 6. Verify ZERO uncaught frontend runtime errors
  assert.equal(consoleErrors.length, 0, `Unexpected browser console/page errors: ${consoleErrors.join('; ')}`);
  console.log('\nALL PLAYWRIGHT VISUAL + DOM + ARIA + DATA CHECKS PASSED (0 CONSOLE ERRORS)!\n');
  console.log(`Evidence saved to: ${EVIDENCE_DIR}`);
} finally {
  await browser.close();
  server.close();
  closeDb();
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(TEST_DB + ext)) fs.unlinkSync(TEST_DB + ext);
  }
}
