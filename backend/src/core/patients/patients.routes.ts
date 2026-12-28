import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth, getClientIp } from '../auth/security.js';
import { logAudit } from '../audit/audit.service.js';
import { getPktIsoNow, getPktToday, roundMoney } from '../utils/time.js';

export const patientsRouter = Router();

// Search patients/customers by phone or name (supports shared family numbers!)
patientsRouter.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const q = String(req.query.q ?? '').trim();
  const onlyDue = req.query.onlyDue === '1';

  const clauses = ['branch_id = ?', 'is_active = 1'];
  const params: Array<string | number> = [req.user!.branchId];

  if (q) {
    clauses.push('(full_name LIKE ? OR phone LIKE ? OR patient_code LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (onlyDue) {
    clauses.push('balance_due > 0');
  }

  const rows = db
    .prepare(
      `SELECT id, patient_code, full_name, phone, gender, age, balance_due, notes, created_at
       FROM patients
       WHERE ${clauses.join(' AND ')}
       ORDER BY balance_due DESC, full_name COLLATE NOCASE ASC
       LIMIT 100`
    )
    .all(...params);

  res.json({ patients: rows });
});

patientsRouter.post('/', requireAuth, (req, res) => {
  const { fullName, phone = '', gender = 'Unspecified', age = null, notes = '' } = req.body ?? {};
  if (!fullName || !String(fullName).trim()) {
    res.status(400).json({ error: 'Patient/Customer full name is required.' });
    return;
  }

  const db = getDb();
  const now = getPktIsoNow();
  const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM patients').get() as { m: number };
  const code = `PT-${1001 + maxRow.m}`;

  const id = Number(
    db
      .prepare(
        `INSERT INTO patients (branch_id, patient_code, full_name, phone, gender, age, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.branchId,
        code,
        String(fullName).trim(),
        String(phone).trim(),
        String(gender),
        age !== null && age !== '' ? Number(age) : null,
        String(notes).trim(),
        req.user!.id,
        now,
        now
      ).lastInsertRowid
  );

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'PATIENT_CREATE',
    entityType: 'PATIENT',
    entityId: id,
    summary: `Registered patient/customer ${fullName} (${code})`,
    after: { code, fullName, phone },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({ id, patient_code: code, full_name: String(fullName).trim(), phone: String(phone).trim(), balance_due: 0 });
});

// Patient complete visit & pharmacy invoice history + payment ledger
patientsRouter.get('/:id/history', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const patient = db
    .prepare('SELECT * FROM patients WHERE id = ? AND branch_id = ?')
    .get(id, req.user!.branchId);

  if (!patient) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  const invoices = db
    .prepare(
      `SELECT i.id, i.invoice_no, i.module, i.sale_type, i.sale_date, i.net_total,
              i.paid_amount, i.due_amount, i.payment_status, i.payment_method, i.created_at,
              u.full_name as staff_name
       FROM invoices i
       JOIN users u ON u.id = i.created_by
       WHERE i.patient_id = ? AND i.branch_id = ?
       ORDER BY i.id DESC
       LIMIT 50`
    )
    .all(id, req.user!.branchId);

  const payments = db
    .prepare(
      `SELECT p.id, p.invoice_id, p.amount, p.method, p.direction, p.payment_date, p.reference_note, p.created_at,
              u.full_name as staff_name
       FROM payments p
       JOIN users u ON u.id = p.created_by
       WHERE p.patient_id = ? AND p.branch_id = ?
       ORDER BY p.id DESC
       LIMIT 50`
    )
    .all(id, req.user!.branchId);

  res.json({ patient, invoices, payments });
});

// Collect Udhaar (Khata) payment from customer
patientsRouter.post('/:id/collect-due', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { amount, method = 'CASH', referenceNote = '' } = req.body ?? {};
  const payAmt = roundMoney(Number(amount));
  if (!payAmt || payAmt <= 0) {
    res.status(400).json({ error: 'Valid positive payment amount is required.' });
    return;
  }

  const result = withTransaction((db) => {
    const patient = db
      .prepare('SELECT id, full_name, balance_due FROM patients WHERE id = ? AND branch_id = ?')
      .get(id, req.user!.branchId) as { id: number; full_name: string; balance_due: number } | undefined;

    if (!patient) {
      throw Object.assign(new Error('Customer not found.'), { status: 404 });
    }
    if (payAmt > roundMoney(patient.balance_due) + 0.01) {
      throw Object.assign(
        new Error(`Payment Rs. ${payAmt} exceeds customer outstanding Udhaar balance Rs. ${patient.balance_due}.`),
        { status: 400 }
      );
    }

    const now = getPktIsoNow();
    const today = getPktToday();
    const newBal = Math.max(0, roundMoney(patient.balance_due - payAmt));

    db.prepare('UPDATE patients SET balance_due = ?, updated_at = ? WHERE id = ?').run(newBal, now, id);

    // Apply payment FIFO to unpaid/partial invoices of this customer
    let remaining = payAmt;
    const openInvoices = db
      .prepare(
        `SELECT id, paid_amount, due_amount FROM invoices
         WHERE patient_id = ? AND due_amount > 0 AND payment_status IN ('PARTIAL', 'UNPAID')
         ORDER BY id ASC`
      )
      .all(id) as Array<{ id: number; paid_amount: number; due_amount: number }>;

    for (const inv of openInvoices) {
      if (remaining <= 0) break;
      const apply = roundMoney(Math.min(remaining, inv.due_amount));
      const nextPaid = roundMoney(inv.paid_amount + apply);
      const nextDue = Math.max(0, roundMoney(inv.due_amount - apply));
      const nextStatus = nextDue <= 0 ? 'PAID' : 'PARTIAL';
      db.prepare('UPDATE invoices SET paid_amount = ?, due_amount = ?, payment_status = ? WHERE id = ?').run(
        nextPaid,
        nextDue,
        nextStatus,
        inv.id
      );
      remaining = roundMoney(remaining - apply);
    }

    db.prepare(
      `INSERT INTO payments (branch_id, invoice_id, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
       VALUES (?, NULL, ?, ?, ?, 'IN', ?, ?, ?, ?)`
    ).run(
      req.user!.branchId,
      id,
      payAmt,
      String(method),
      today,
      referenceNote || `Udhaar collection from ${patient.full_name}`,
      req.user!.id,
      now
    );

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'UDHAAR_COLLECTION',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Collected Rs. ${payAmt} Udhaar payment from ${patient.full_name} (Remaining: Rs. ${newBal})`,
      before: { balance_due: patient.balance_due },
      after: { balance_due: newBal, collected: payAmt, method },
      ipAddress: getClientIp(req),
    });

    return { previousBalance: patient.balance_due, collected: payAmt, newBalance: newBal };
  });

  res.json(result);
});
