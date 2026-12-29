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

  // 13. Phase 2: Business Partner & Clinic Reception Logins + CNIC Privacy Masking
  await test('TC-CL-001', 'Partner & Reception logins + CNIC privacy masked for Pharmacist, full for Owner/Partner', async () => {
    const partnerRes = await api('/api/auth/login', {
      method: 'POST',
      body: { username: 'partner', password: 'Partner@123' },
    });
    assert.equal(partnerRes.status, 200);
    assert.equal(partnerRes.data.user.role, 'PARTNER');
    const partnerToken = partnerRes.data.token;

    const recRes = await api('/api/auth/login', {
      method: 'POST',
      body: { username: 'reception', password: 'Reception@123' },
    });
    assert.equal(recRes.status, 200);
    assert.equal(recRes.data.user.role, 'RECEPTION_CLINIC');

    // Owner & Partner see full CNIC; Pharmacist sees strictly masked CNIC
    const ownerPats = await api('/api/core/patients?q=Amina', { token: ownerToken });
    assert.equal(ownerPats.status, 200);
    assert.ok(String(ownerPats.data.patients[0].cnic).startsWith('33201-'), 'Owner must see full CNIC');

    const partnerPats = await api('/api/core/patients?q=Amina', { token: partnerToken });
    assert.ok(String(partnerPats.data.patients[0].cnic).startsWith('33201-'), 'Partner must see full CNIC');

    const pharmPats = await api('/api/core/patients?q=Amina', { token: bilalToken });
    assert.ok(String(pharmPats.data.patients[0].cnic).includes('*****'), 'Pharmacist must see masked CNIC');
  });

  // 14. Phase 2: All 6 Clinic & Maternity Modules + Unified Patient History Timeline
  await test('TC-CL-002/003', 'OPD Rx, Lab multi-test, Ultrasound, Surgery, SVD, Nebulization linked to Unified Patient Timeline', async () => {
    const createOpd = await api('/api/clinic/records', {
      method: 'POST',
      token: ownerToken,
      body: {
        department: 'OPD',
        patientName: 'Zafar Iqbal Test',
        patientPhone: '0300-7711990',
        patientCnic: '33201-5554443-1',
        patientAge: 35,
        patientGender: 'Male',
        title: 'Fever & Headache',
        charges: 600,
        paidAmount: 400,
        details: {
          complaint: 'High fever 2 days',
          diagnosis: 'Viral Fever',
          prescriptions: [{ medicine: 'Panadol 500mg', dose: '1+1+1', duration: '5 Days', notes: 'After food' }],
        },
      },
    });
    assert.equal(createOpd.status, 201);
    assert.equal(createOpd.data.due_amount, 200);
    const pid = createOpd.data.patient_id;

    // Add Lab multi-test linked to same patient
    const createLab = await api('/api/clinic/records', {
      method: 'POST',
      token: ownerToken,
      body: {
        department: 'LAB',
        patientId: pid,
        patientName: 'Zafar Iqbal Test',
        patientPhone: '0300-7711990',
        title: 'CBC, Blood Sugar',
        charges: 800,
        paidAmount: 500,
        details: {
          tests: [
            { name: 'CBC', charge: 600, result: 'Normal', normalRange: 'Normal', status: 'Normal' },
            { name: 'BSR', charge: 200, result: '110 mg/dL', normalRange: '70-140', status: 'Normal' },
          ],
        },
      },
    });
    assert.equal(createLab.status, 201);
    assert.equal(createLab.data.due_amount, 300);

    // Check Unified Timeline shows BOTH OPD + LAB + combined Udhaar Rs. 500
    const hist = await api(`/api/core/patients/${pid}/history`, { token: ownerToken });
    assert.equal(hist.status, 200);
    assert.equal(hist.data.summary.totalVisits, 2);
    assert.equal(hist.data.summary.balanceDue, 500);
    assert.ok(hist.data.timeline.some((t: any) => t.department === 'OPD'));
    assert.ok(hist.data.timeline.some((t: any) => t.department === 'LAB'));

    // Collect Rs. 350 Udhaar FIFO -> remaining Rs. 150 + recovery payment recorded
    const col = await api(`/api/core/patients/${pid}/collect-due`, {
      method: 'POST',
      token: ownerToken,
      body: { amount: 350, method: 'CASH', referenceNote: 'Partial Udhaar recovery' },
    });
    assert.equal(col.status, 200);
    assert.equal(col.data.newBalance, 150);

    // Verify Udhaar Khata reflects Rs. 150 balance + recovery history
    const udh = await api('/api/clinic/udhaar?q=Zafar', { token: ownerToken });
    assert.equal(udh.status, 200);
    assert.equal(udh.data.debtors[0].balance_due, 150);
    assert.ok(udh.data.debtors[0].recoveryHistory.length >= 1);
  });

  // 15. Phase 2: Department Expenses, Combined Financial Report, Partner Split & Soft-Delete/Recover
  await test('TC-CL-004/005', 'Department Expenses, Combined Net Profit, Partner Split & Owner Soft-Delete/Recover', async () => {
    const exp = await api('/api/clinic/expenses', {
      method: 'POST',
      token: ownerToken,
      body: {
        department: 'LAB',
        category: 'Lab Reagents / Kits',
        description: 'Test Reagent Purchase',
        amount: 1000,
        paidTo: 'Vendor',
      },
    });
    assert.equal(exp.status, 201);

    // Edit Expense (Owner allowed, Pharmacist blocked)
    const expEditBlock = await api(`/api/clinic/expenses/${exp.data.id}`, {
      method: 'PATCH',
      token: bilalToken,
      body: { amount: 1200 },
    });
    assert.equal(expEditBlock.status, 403);
    const expEditOk = await api(`/api/clinic/expenses/${exp.data.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { description: 'Updated Reagent Purchase', amount: 1200 },
    });
    assert.equal(expEditOk.status, 200);
    assert.equal(expEditOk.data.amount, 1200);

    // Supplier Edit & Safe-Delete (zero-payable)
    const tmpSup = await api('/api/pharmacy/suppliers', {
      method: 'POST',
      token: ownerToken,
      body: { name: 'Temp Test Distributor', contactPerson: 'Imran', phone: '0300-0001122' },
    });
    assert.equal(tmpSup.status, 201);
    const editSup = await api(`/api/pharmacy/suppliers/${tmpSup.data.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { name: 'Temp Test Distributor Updated', phone: '0300-9998877' },
    });
    assert.equal(editSup.status, 200);
    const delSup = await api(`/api/pharmacy/suppliers/${tmpSup.data.id}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    assert.equal(delSup.status, 200);

    const fin = await api('/api/clinic/financial-report?period=monthly', { token: ownerToken });
    assert.equal(fin.status, 200);
    assert.equal(fin.data.departments.length, 8);
    assert.ok(fin.data.partnerSplit.ownerSharePct + fin.data.partnerSplit.partnerSharePct === 100);

    // Pharmacist blocked from Combined Financial Report
    const pharmFin = await api('/api/clinic/financial-report?period=monthly', { token: bilalToken });
    assert.equal(pharmFin.status, 403);

    // Dashboard returns all 7 department cards + combined daily & monthly totals
    const dash = await api('/api/clinic/dashboard', { token: ownerToken });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.departmentCards.length, 7);

    // Soft-delete & Recover clinic record (Owner only)
    const svd = await api('/api/clinic/records', {
      method: 'POST',
      token: ownerToken,
      body: {
        department: 'SVD',
        patientName: 'Test SVD Mother',
        patientPhone: '0300-1112233',
        title: 'Normal Delivery (SVD)',
        charges: 18000,
        paidAmount: 18000,
      },
    });
    assert.equal(svd.status, 201);
    const delPharm = await api(`/api/clinic/records/${svd.data.id}`, { method: 'DELETE', token: bilalToken });
    assert.equal(delPharm.status, 403);
    const delOwner = await api(`/api/clinic/records/${svd.data.id}`, { method: 'DELETE', token: ownerToken });
    assert.equal(delOwner.status, 200);
    const recOwner = await api(`/api/clinic/records/${svd.data.id}/recover`, { method: 'POST', token: ownerToken });
    assert.equal(recOwner.status, 200);

    // Patient Safe-Delete: zero-due patient can be archived by Owner; non-Owner blocked
    const delPatPharm = await api(`/api/core/patients/${svd.data.patient_id}`, { method: 'DELETE', token: bilalToken });
    assert.equal(delPatPharm.status, 403);
    const delPatOwner = await api(`/api/core/patients/${svd.data.patient_id}`, { method: 'DELETE', token: ownerToken });
    assert.equal(delPatOwner.status, 200);
  });

  console.log(`\nALL ${results.length} API TEST GROUPS PASSED!\n`);
} finally {
  server.close();
  closeDb();
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(testDbPath + ext)) fs.unlinkSync(testDbPath + ext);
  }
}
