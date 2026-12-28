import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from 'playwright-core';

const LIVE_URL = 'https://manzar-clinic-erp-pk.web.app';
const OUT_DIR = path.resolve(process.cwd(), 'scripts/tutorial/shots');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p))!;

const STYLES: Record<string, { border: string; bg: string; badgeBg: string; num: string }> = {
  tab: { border: '#10b981', bg: 'rgba(16,185,129,0.14)', badgeBg: '#059669', num: '▶' },
  '1': { border: '#ef4444', bg: 'rgba(239,68,68,0.10)', badgeBg: '#dc2626', num: '1' },
  '2': { border: '#f59e0b', bg: 'rgba(245,158,11,0.12)', badgeBg: '#d97706', num: '2' },
  '3': { border: '#2563eb', bg: 'rgba(37,99,235,0.10)', badgeBg: '#1d4ed8', num: '3' },
};

async function annotateAndShot(page: Page, filename: string, highlights: Array<{ selector: string; kind: string; label: string; place?: string }>) {
  await page.waitForTimeout(250);
  const resolved: any[] = [];
  for (const h of highlights) {
    const loc = page.locator(h.selector).first();
    const box = await loc.boundingBox({ timeout: 2500 }).catch(() => null);
    if (box && box.width > 2 && box.height > 2) resolved.push({ rect: box, kind: h.kind, label: h.label, place: h.place || 'top', pad: 4 });
  }
  await page.evaluate(({ items, styles }) => {
    document.getElementById('__erp_tutorial_overlay__')?.remove();
    const root = document.createElement('div');
    root.id = '__erp_tutorial_overlay__';
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,sans-serif;';
    const vw = window.innerWidth, vh = window.innerHeight;
    for (const it of items) {
      const st = styles[it.kind];
      const x = Math.max(2, it.rect.x - it.pad), y = Math.max(2, it.rect.y - it.pad);
      const w = Math.min(vw - x - 2, it.rect.width + it.pad * 2), h = Math.min(vh - y - 2, it.rect.height + it.pad * 2);
      const box = document.createElement('div');
      box.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border:3px solid ${st.border};background:${st.bg};border-radius:10px;box-shadow:0 0 0 2px rgba(255,255,255,0.85),0 4px 14px rgba(0,0,0,0.18);box-sizing:border-box;`;
      root.appendChild(box);
      const pill = document.createElement('div');
      pill.style.cssText = `position:fixed;left:0;top:0;display:inline-flex;align-items:center;gap:5px;background:${st.badgeBg};color:#fff;font-size:11px;font-weight:800;line-height:1;padding:4px 9px 4px 5px;border-radius:999px;box-shadow:0 3px 10px rgba(0,0,0,0.28),0 0 0 2px #fff;white-space:nowrap;`;
      pill.innerHTML = `<span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:999px;background:rgba(255,255,255,0.24);font-size:10.5px;font-weight:900;">${st.num}</span><span>${it.label}</span>`;
      root.appendChild(pill);
      const pr = pill.getBoundingClientRect();
      let px = x, py = it.place === 'bottom' ? y + h + 8 : y - pr.height - 8;
      if (it.place === 'right') { px = x + w + 8; py = y + Math.max(0, (h - pr.height) / 2); }
      if (it.place === 'top-right') { px = x + w - pr.width; py = y - pr.height - 8; }
      if (it.place === 'bottom-right') { px = x + w - pr.width; py = y + h + 8; }
      if (py < 4) py = y + h + 8;
      if (py + pr.height > vh - 4) py = Math.max(4, y - pr.height - 8);
      px = Math.max(6, Math.min(vw - pr.width - 8, px));
      pill.style.left = `${px}px`; pill.style.top = `${py}px`;
    }
    document.body.appendChild(root);
  }, { items: resolved, styles: STYLES });
  await page.screenshot({ path: path.join(OUT_DIR, filename), type: 'png' });
  await page.evaluate(() => document.getElementById('__erp_tutorial_overlay__')?.remove());
  console.log(`  CAPTURED  ${filename} (${resolved.length} highlights)`);
}

const browser = await chromium.launch({ headless: true, executablePath });
const context = await browser.newContext({ viewport: { width: 1366, height: 820 }, deviceScaleFactor: 2 });
const page = await context.newPage();
try {
  // Re-shoot 17 as Owner with zero pill overlap!
  await page.goto(LIVE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('button:has-text("Dr. Manzar")');
  await page.click('button:has-text("Dr. Manzar")');
  await page.click('button:has-text("Sign In")');
  await page.waitForSelector('aside button:has-text("Available Medicine Stock")', { timeout: 20000 });
  await page.click('header button[aria-label="Choose Specific Display Mode"]');
  await page.click('div[aria-label="All 10 Display Modes"] button:has-text("Medical Teal")');
  await page.click('aside button:has-text("Available Medicine Stock")');
  await page.waitForSelector('tr:has-text("Panadol")');
  await annotateAndShot(page, '17-stock-overview-az-date.png', [
    { selector: 'aside button:has-text("Available Medicine Stock")', kind: 'tab', label: 'Pehle Yeh Tab Kholein', place: 'top' },
    { selector: 'main button:has-text("Add Medicine")', kind: '1', label: '+ Add Medicine', place: 'top' },
    { selector: 'button:has-text("By Entry Date")', kind: '2', label: 'By Name / Entry Date', place: 'bottom' },
    { selector: 'select[aria-label="Filter Stock by Entered Staff"]', kind: '3', label: 'Entered By Staff Filter', place: 'top-right' },
  ]);

  // Sign out and capture Purchase Staff RBAC view
  await page.click('aside button:has-text("Sign Out")');
  await page.waitForSelector('button:has-text("Ahmed (Purchase)")');
  await page.click('button:has-text("Ahmed (Purchase)")');
  await page.click('button:has-text("Sign In")');
  await page.waitForSelector('aside button:has-text("Purchases & Suppliers")', { timeout: 20000 });
  await page.click('aside button:has-text("Available Medicine Stock")');
  await page.waitForSelector('tr:has-text("Panadol")');
  await annotateAndShot(page, '42-purchase-staff-rbac.png', [
    { selector: 'aside nav', kind: '1', label: 'Purchase Staff Ka Dedicated Access', place: 'right' },
    { selector: 'th:has-text("Buy / Sale")', kind: '2', label: 'Buy Cost & Excel Import Allowed', place: 'bottom' },
    { selector: 'main label:has-text("Import")', kind: '3', label: 'Excel Opening Stock Import', place: 'bottom' },
  ]);

  // Mobile POS shot
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('button[aria-label="Open Navigation Menu"]');
  await page.waitForSelector('div.fixed button:has-text("Pharmacy POS Sale")');
  await page.click('div.fixed button:has-text("Pharmacy POS Sale")');
  await page.waitForSelector('input[aria-label="Search medicines for POS"]');
  await annotateAndShot(page, '41-mobile-390-pos-billing.png', [
    { selector: 'input[aria-label="Search medicines for POS"]', kind: '1', label: 'Mobile Search & Barcode', place: 'bottom' },
    { selector: 'main .surface button:has-text("+ Strip")', kind: '2', label: '1-Tap Strip / Tablet Add', place: 'bottom' },
  ]);
} finally {
  await browser.close();
}
