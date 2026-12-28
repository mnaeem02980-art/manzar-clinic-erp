import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { setDbPath, getDb, closeDb } from '../../backend/src/core/db/database.js';
import { createApp } from '../../backend/src/server.js';

const testDbPath = path.resolve(import.meta.dirname, '../../data/test_api_erp.db');
for (const ext of ['', '-wal', '-shm']) {
  if (fs.existsSync(testDbPath + ext)) fs.unlinkSync(testDbPath + ext);
}
setDbPath(testDbPath);

const app = createApp();
const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const port = (server.address() as AddressInfo).port;
const baseUrl = `http://127.0.0.1:${port}`;

async function api(p: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${p}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    return { status: res.status, data: (await res.json()) as any, headers: res.headers };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, data: buf, headers: res.headers };
}

const results: Array<{ id: string; name: string; pass: boolean }> = [];

async function test(id: string, name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  PASS  [${id}] ${name}`);
    results.push({ id, name, pass: true });
  } catch (err: any) {
    console.error(`  FAIL  [${id}] ${name}:`, err.message);
    results.push({ id, name, pass: false });
    throw err;
  }
}

try {
  console.log('\n=== Manzar Clinic ERP — Automated API & Business Rules Test Suite ===\n');

  let ownerToken = '';
  let bilalToken = '';
  let ahmedToken = '';

  await test('TC-CO-001', 'Valid individual staff logins (Owner, Pharmacist, Purchase)', async () => {
    const o = await api('/api/auth/login', { method: 'POST', body: { username: 'owner', password: 'Owner@123' } });
    assert.equal(o.status, 200);
    ownerToken = o.data.token;
    assert.equal(o.data.user.role, 'OWNER');

    const b = await api('/api/auth/login', { method: 'POST', body: { username: 'bilal', password: 'Bilal@123' } });
    assert.equal(b.status, 200);
    bilalToken = b.data.token;
    assert.equal(b.data.user.role, 'PHARMACIST');

    const a = await api('/api/auth/login', { method: 'POST', body: { username: 'ahmed', password: 'Ahmed@123' } });
    assert.equal(a.status, 200);
    ahmedToken = a.data.token;
  });

  await test('TC-CO-002', 'Wrong password error & 5-attempt account lockout', async () => {
    // Create temporary staff account to test lockout cleanly
    const created = await api('/api/core/users', {
      method: 'POST',
      token: ownerToken,
      body: { username: 'locktest', fullName: 'Lock Test User', role: 'PHARMACIST', password: 'Password123' },
    });
    assert.equal(created.status, 201);

    for (let i = 1; i <= 4; i++) {
      const fail = await api('/api/auth/login', { method: 'POST', body: { username: 'locktest', password: 'wrong' } });
      assert.equal(fail.status, 401);
    }
    const fifth = await api('/api/auth/login', { method: 'POST', body: { username: 'locktest', password: 'wrong' } });
    assert.equal(fifth.status, 423);
  });

  await test('TC-CO-006/007', 'RBAC: Pharmacist blocked from Audit, Profit, Buy Price, and Delete', async () => {
    const auditTry = await api('/api/core/audit', { token: bilalToken });
    assert.equal(auditTry.status, 403);

    const dash = await api('/api/pharmacy/reports/dashboard', { token: bilalToken });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.kpis.todayProfit, undefined);

    const meds = await api('/api/pharmacy/medicines', { token: bilalToken });
    assert.equal(meds.status, 200);
    assert.equal(meds.data.medicines[0].purchase_price_base, undefined);

    const delTry = await api(`/api/pharmacy/medicines/${meds.data.medicines[0].id}`, {
      method: 'DELETE',
      token: bilalToken,
    });
    assert.equal(delTry.status, 403);
  });

  await test('TC-CO-009', 'Tamper-proof Audit Log: SQL UPDATE and DELETE blocked by DB triggers', async () => {
    const db = getDb();
    assert.throws(() => db.prepare("UPDATE audit_logs SET summary = 'tampered' WHERE id = 1").run(), /immutable/i);
    assert.throws(() => db.prepare('DELETE FROM audit_logs WHERE id = 1').run(), /immutable/i);
  });

  await test('TC-CO-011', 'All 10 Eye-Comfort Color Themes persist via API & invalid rejected', async () => {
    const themes = ['teal', 'sage', 'paper', 'sky', 'sand', 'navy', 'indigo', 'obsidian', 'slatedark', 'forestdark'];
    for (const th of themes) {
      const r = await api('/api/auth/theme', { method: 'PATCH', token: ownerToken, body: { theme: th } });
      assert.equal(r.status, 200);
      assert.equal(r.data.theme, th);
    }
    const bad = await api('/api/auth/theme', { method: 'PATCH', token: ownerToken, body: { theme: 'neonpink' } });
    assert.equal(bad.status, 400);
    await api('/api/auth/theme', { method: 'PATCH', token: ownerToken, body: { theme: 'teal' } });
  });

  await test('TC-PH-001/002', 'A-Z default stock sorting + Duplicate medicine prevention (409)', async () => {
    const comps = await api('/api/pharmacy/companies', { token: ownerToken });
    const gskId = comps.data.companies.find((c: any) => c.short_code === 'GSK').id;

    // Duplicate Panadol 500mg Tablet GSK must be rejected
    const dup = await api('/api/pharmacy/medicines', {
      method: 'POST',
      token: ownerToken,
      body: { name: 'Panadol 500mg', strength: '500mg', dosageForm: 'Tablet', companyId: gskId },
    });
    assert.equal(dup.status, 409);

    // Add 'Amlodipine 5mg' -> must appear first alphabetically!
    const added = await api('/api/pharmacy/medicines', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Amlodipine 5mg',
        genericName: 'Amlodipine',
        strength: '5mg',
        dosageForm: 'Tablet',
        companyId: gskId,
        unitsPerStrip: 10,
        stripsPerBox: 2,
      },
    });
    assert.equal(added.status, 201);

    const list = await api('/api/pharmacy/medicines', { token: ownerToken });
    assert.equal(list.data.medicines[0].name, 'Amlodipine 5mg');
  });

  await test('TC-PH-006/007', 'Multi-item purchase with 10+1 Bonus & Trade Discount updates stock ledger', async () => {
    const sups = await api('/api/pharmacy/suppliers', { token: ahmedToken });
    const meds = await api('/api/pharmacy/medicines', { token: ahmedToken });
    const amlo = meds.data.medicines.find((m: any) => m.name === 'Amlodipine 5mg');

    const pur = await api('/api/pharmacy/purchases', {
      method: 'POST',
      token: ahmedToken,
      body: {
        supplierId: sups.data.suppliers[0].id,
        supplierInvoiceNo: 'INV-BONUS-101',
        paidAmount: 1800,
        items: [
          {
            medicineId: amlo.id,
            batchNo: 'AML-2028',
            expiryDate: '2028-09-30',
            unitType: 'BOX',
            qtyPaidUnits: 10,
            bonusUnits: 1, // 10+1 bonus! (11 boxes * 20 tabs = 220 tabs)
            costPerUnit: 200,
            tradeDiscountPct: 10,
            salePriceBase: 14,
          },
        ],
      },
    });
    assert.equal(pur.status, 201);
    assert.equal(pur.data.netTotal, 1800);

    const check = await api('/api/pharmacy/medicines?q=Amlodipine', { token: ownerToken });
    assert.equal(check.data.medicines[0].total_qty_base, 220);
  });

  await test('TC-PH-010', 'TRUE FEFO Auto-Split: selling 8 strips Panadol splits 5 from PAN-A + 3 from PAN-B', async () => {
    const meds = await api('/api/pharmacy/medicines?q=Panadol', { token: bilalToken });
    const pan = meds.data.medicines[0];
    assert.equal(pan.batches[0].batch_no, 'PAN-A');
    assert.equal(pan.batches[0].qty_base, 50);

    const sale = await api('/api/pharmacy/sales', {
      method: 'POST',
      token: bilalToken,
      body: {
        customerName: 'FEFO Test Patient',
        items: [{ medicineId: pan.id, sellUnit: 'STRIP', qtyInput: 8 }], // 80 tablets!
      },
    });
    assert.equal(sale.status, 201);
    assert.equal(sale.data.items.length, 2);
    assert.equal(sale.data.items[0].batchNo, 'PAN-A');
    assert.equal(sale.data.items[0].qtyBase, 50);
    assert.equal(sale.data.items[1].batchNo, 'PAN-B');
    assert.equal(sale.data.items[1].qtyBase, 30);

    // Verify Today's Sold Medicines auto-updated!
    const sold = await api('/api/pharmacy/sales/today-sold', { token: bilalToken });
    assert.equal(sold.status, 200);
    const panSold = sold.data.medicines.find((m: any) => m.medicine_name === 'Panadol 500mg');
    assert.ok(panSold && panSold.qty_sold_base >= 100);
  });

  await test('TC-PH-011/012', 'Expired batch strictly blocked & Oversell rejected cleanly', async () => {
    const meds = await api('/api/pharmacy/medicines?q=Ceftriaxone', { token: bilalToken });
    const cef = meds.data.medicines[0];
    // 6 valid + 4 expired = attempting 7 MUST FAIL
    const fail = await api('/api/pharmacy/sales', {
      method: 'POST',
      token: bilalToken,
      body: { items: [{ medicineId: cef.id, sellUnit: 'BASE', qtyInput: 7 }] },
    });
    assert.equal(fail.status, 400);
    assert.match(fail.data.error, /expired stock is blocked/i);
  });

  await test('TC-PH-014', 'Staff discount limit enforced (Pharmacist max 5% blocked at 12%)', async () => {
    const meds = await api('/api/pharmacy/medicines?q=Risek', { token: bilalToken });
    const fail = await api('/api/pharmacy/sales', {
      method: 'POST',
      token: bilalToken,
      body: {
        discountPct: 12,
        items: [{ medicineId: meds.data.medicines[0].id, sellUnit: 'STRIP', qtyInput: 1 }],
      },
    });
    assert.equal(fail.status, 403);
  });

  await test('TC-PH-021/037', 'Sale Cancellation submitted by Staff -> Owner Approves -> Stock restored', async () => {
    const medsBefore = await api('/api/pharmacy/medicines?q=Risek', { token: ownerToken });
    const risek = medsBefore.data.medicines[0];
    const qtyBefore = risek.total_qty_base;

    const sale = await api('/api/pharmacy/sales', {
      method: 'POST',
      token: bilalToken,
      body: { items: [{ medicineId: risek.id, sellUnit: 'STRIP', qtyInput: 2 }] }, // 14 capsules
    });
    assert.equal(sale.status, 201);

    const reqCancel = await api('/api/pharmacy/approvals', {
      method: 'POST',
      token: bilalToken,
      body: {
        requestType: 'SALE_CANCEL',
        entityType: 'INVOICE',
        entityId: sale.data.id,
        summary: `Cancel ${sale.data.invoiceNo}`,
        reason: 'Wrong item billed',
        payload: { invoiceId: sale.data.id },
      },
    });
    assert.equal(reqCancel.status, 201);
    assert.equal(reqCancel.data.status, 'PENDING');

    const approve = await api(`/api/pharmacy/approvals/${reqCancel.data.id}/decide`, {
      method: 'POST',
      token: ownerToken,
      body: { decision: 'APPROVED', reviewNote: 'Verified' },
    });
    assert.equal(approve.status, 200);

    const medsAfter = await api('/api/pharmacy/medicines?q=Risek', { token: ownerToken });
    assert.equal(medsAfter.data.medicines[0].total_qty_base, qtyBefore);
  });

  await test('TC-PH-029/030/036/CO-010', 'Real Excel (.xlsx), PDF Reports, Thermal 80mm & A4 Invoice PDFs, JSON Backup', async () => {
    const xl = await api('/api/pharmacy/reports/export/excel?type=today-sold', { token: ownerToken });
    assert.equal(xl.status, 200);
    assert.equal(xl.data[0], 0x50); // 'P'
    assert.equal(xl.data[1], 0x4b); // 'K' (valid zip/xlsx)

    const pdfRep = await api('/api/pharmacy/reports/export/pdf?type=sales&period=weekly', { token: ownerToken });
    assert.equal(pdfRep.status, 200);
    assert.equal(pdfRep.data.subarray(0, 4).toString('ascii'), '%PDF');

    const invs = await api('/api/pharmacy/sales?limit=1', { token: ownerToken });
    const invId = invs.data.invoices[0].id;
    const thermal = await api(`/api/pharmacy/sales/${invId}/pdf?format=thermal`, { token: ownerToken });
    assert.equal(thermal.status, 200);
    assert.equal(thermal.data.subarray(0, 4).toString('ascii'), '%PDF');

    const a4 = await api(`/api/pharmacy/sales/${invId}/pdf?format=a4`, { token: ownerToken });
    assert.equal(a4.status, 200);
    assert.equal(a4.data.subarray(0, 4).toString('ascii'), '%PDF');

    const backup = await api('/api/core/backup/json', { token: ownerToken });
    assert.equal(backup.status, 200);
    assert.ok(backup.data.tables.medicines.length > 0);
  });

  console.log(`\nALL ${results.length} API TEST GROUPS PASSED!\n`);
} finally {
  server.close();
  closeDb();
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(testDbPath + ext)) fs.unlinkSync(testDbPath + ext);
  }
}
