import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth, getClientIp, maskCnicForUser } from '../auth/security.js';
import { logAudit } from '../audit/audit.service.js';
import { getPktIsoNow, getPktToday, roundMoney } from '../utils/time.js';

export const patientsRouter = Router();

// Search patients/customers by phone, name, CNIC, or patient code (supports shared family numbers!)
patientsRouter.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const q = String(req.query.q ?? '').trim();
  const onlyDue = req.query.onlyDue === '1';

  const clauses = ['p.branch_id = ?', 'p.is_active = 1'];
  const params: Array<string | number> = [req.user!.branchId];

  if (q) {
    clauses.push('(p.full_name LIKE ? OR p.phone LIKE ? OR p.patient_code LIKE ? OR p.cnic LIKE ? OR p.guardian_name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (onlyDue) {
    clauses.push('p.balance_due > 0');
  }

  const rows = (
    db
      .prepare(
        `SELECT p.id, p.patient_code, p.full_name, p.phone, p.cnic, p.guardian_name,
                p.address, p.blood_group, p.allergies, p.gender, p.age, p.balance_due, p.notes, p.created_at,
                (SELECT COUNT(*) FROM clinic_records cr WHERE cr.patient_id = p.id AND cr.is_deleted = 0) +
                (SELECT COUNT(*) FROM invoices i WHERE i.patient_id = p.id AND i.payment_status != 'CANCELLED') AS visit_count,
                COALESCE(
                  (SELECT MAX(d) FROM (
                    SELECT MAX(visit_date) AS d FROM clinic_records cr2 WHERE cr2.patient_id = p.id AND cr2.is_deleted = 0
                    UNION ALL
                    SELECT MAX(sale_date) AS d FROM invoices i2 WHERE i2.patient_id = p.id AND i2.payment_status != 'CANCELLED'
                  )),
                  substr(p.created_at, 1, 10)
                ) AS last_visit_date
         FROM patients p
         WHERE ${clauses.join(' AND ')}
         ORDER BY p.balance_due DESC, last_visit_date DESC, p.full_name COLLATE NOCASE ASC
         LIMIT 200`
      )
      .all(...params) as any[]
  ).map((p) => ({
    ...p,
    cnic: maskCnicForUser(p.cnic, req.user),
  }));

  res.json({ patients: rows });
});

// Create unified patient profile
patientsRouter.post('/', requireAuth, (req, res) => {
  const {
    fullName,
    phone = '',
    cnic = '',
    guardianName = '',
    address = '',
    bloodGroup = '',
    allergies = '',
    gender = 'Unspecified',
    age = null,
    notes = '',
  } = req.body ?? {};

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
        `INSERT INTO patients (
           branch_id, patient_code, full_name, phone, cnic, guardian_name,
           address, blood_group, allergies, gender, age, notes,
           created_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.branchId,
        code,
        String(fullName).trim(),
        String(phone).trim(),
        String(cnic).trim(),
        String(guardianName).trim(),
        String(address).trim(),
        String(bloodGroup).trim(),
        String(allergies).trim(),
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
    summary: `Registered unified patient ${fullName} (${code})`,
    after: { code, fullName, phone },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({
    id,
    patient_code: code,
    full_name: String(fullName).trim(),
    phone: String(phone).trim(),
    cnic: maskCnicForUser(String(cnic).trim(), req.user),
    guardian_name: String(guardianName).trim(),
    age: age !== null && age !== '' ? Number(age) : null,
    gender: String(gender),
    balance_due: 0,
  });
});

// Update patient profile details
patientsRouter.patch('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM patients WHERE id = ? AND branch_id = ?')
    .get(id, req.user!.branchId) as any;

  if (!existing) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  const { fullName, phone, cnic, guardianName, address, bloodGroup, allergies, gender, age, notes } = req.body ?? {};
  const next = {
    full_name: fullName !== undefined ? String(fullName).trim() : existing.full_name,
    phone: phone !== undefined ? String(phone).trim() : existing.phone,
    cnic: cnic !== undefined && !String(cnic).includes('*') ? String(cnic).trim() : existing.cnic,
    guardian_name: guardianName !== undefined ? String(guardianName).trim() : existing.guardian_name || '',
    address: address !== undefined ? String(address).trim() : existing.address || '',
    blood_group: bloodGroup !== undefined ? String(bloodGroup).trim() : existing.blood_group || '',
    allergies: allergies !== undefined ? String(allergies).trim() : existing.allergies || '',
    gender: gender !== undefined ? String(gender) : existing.gender,
    age: age !== undefined ? (age === '' || age === null ? null : Number(age)) : existing.age,
    notes: notes !== undefined ? String(notes).trim() : existing.notes,
  };

  db.prepare(
    `UPDATE patients
     SET full_name = ?, phone = ?, cnic = ?, guardian_name = ?, address = ?,
         blood_group = ?, allergies = ?, gender = ?, age = ?, notes = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    next.full_name,
    next.phone,
    next.cnic,
    next.guardian_name,
    next.address,
    next.blood_group,
    next.allergies,
    next.gender,
    next.age,
    next.notes,
    getPktIsoNow(),
    id
  );

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'PATIENT_UPDATE',
    entityType: 'PATIENT',
    entityId: id,
    summary: `Updated patient profile ${next.full_name} (${existing.patient_code})`,
    before: { full_name: existing.full_name, phone: existing.phone },
    after: { full_name: next.full_name, phone: next.phone },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

// Safe Soft-Delete / Archive Patient Profile (Owner only — blocks if unpaid Udhaar balance > 0!)
patientsRouter.delete('/:id', requireAuth, (req, res) => {
  if (req.user!.role !== 'OWNER') {
    res.status(403).json({ error: 'Only Owner can archive a patient profile.' });
    return;
  }
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM patients WHERE id = ? AND branch_id = ?').get(id, req.user!.branchId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }
  if (Number(existing.balance_due || 0) > 0) {
    res.status(400).json({
      error: `Cannot archive ${existing.full_name} while Rs. ${existing.balance_due} Udhaar balance is still pending.`,
    });
    return;
  }
  db.prepare('UPDATE patients SET is_active = 0, updated_at = ? WHERE id = ?').run(getPktIsoNow(), id);
  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'PATIENT_SOFT_DELETE',
    entityType: 'PATIENT',
    entityId: id,
    summary: `Archived patient profile ${existing.full_name} (${existing.patient_code})`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

// COMPLETE UNIFIED PATIENT HISTORY TIMELINE (OPD + LAB + ULTRASOUND + OPERATION + SVD + NEBULIZATION + PHARMACY + PAYMENTS)
patientsRouter.get('/:id/history', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const patientRaw = db
    .prepare('SELECT * FROM patients WHERE id = ? AND branch_id = ?')
    .get(id, req.user!.branchId) as any;

  if (!patientRaw) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  const patient = {
    ...patientRaw,
    cnic: maskCnicForUser(patientRaw.cnic, req.user),
  };

  // 1. All Clinic Department Visits/Procedures
  const clinicRows = (
    db
      .prepare(
        `SELECT cr.*, u.full_name AS staff_name
         FROM clinic_records cr
         LEFT JOIN users u ON u.id = cr.entered_by
         WHERE cr.patient_id = ? AND cr.branch_id = ? AND cr.is_deleted = 0
         ORDER BY cr.visit_date DESC, cr.id DESC
         LIMIT 200`
      )
      .all(id, req.user!.branchId) as any[]
  ).map((r) => {
    let details: any = {};
    try {
      details = JSON.parse(r.details_json || '{}');
    } catch {
      details = {};
    }
    return {
      ...r,
      patient_cnic: maskCnicForUser(r.patient_cnic, req.user),
      details,
    };
  });

  // 2. All Pharmacy Invoices with exact dispensed medicines!
  const invoices = (
    db
      .prepare(
        `SELECT i.id, i.invoice_no, i.module, i.sale_type, i.sale_date, i.net_total,
                i.paid_amount, i.due_amount, i.payment_status, i.payment_method, i.notes, i.created_at,
                u.full_name as staff_name
         FROM invoices i
         JOIN users u ON u.id = i.created_by
         WHERE i.patient_id = ? AND i.branch_id = ?
         ORDER BY i.sale_date DESC, i.id DESC
         LIMIT 100`
      )
      .all(id, req.user!.branchId) as any[]
  ).map((inv) => {
    const items = db
      .prepare(
        `SELECT medicine_name, batch_no, unit_sold, qty_sold_units, qty_sold_base, line_total
         FROM sale_items WHERE invoice_id = ?`
      )
      .all(inv.id);
    return { ...inv, items };
  });

  // 3. Complete Payment & Udhaar Recovery Ledger
  const payments = db
    .prepare(
      `SELECT p.id, p.invoice_id, p.clinic_record_id, p.department, p.amount, p.method,
              p.direction, p.payment_date, p.reference_note, p.created_at,
              u.full_name as staff_name
       FROM payments p
       JOIN users u ON u.id = p.created_by
       WHERE p.patient_id = ? AND p.branch_id = ?
       ORDER BY p.payment_date DESC, p.id DESC
       LIMIT 150`
    )
    .all(id, req.user!.branchId);

  // 4. Unified Chronological Timeline combining ALL departments!
  const timeline: any[] = [];
  const deptCounts: Record<string, number> = {
    OPD: 0,
    LAB: 0,
    ULTRASOUND: 0,
    OPERATION: 0,
    SVD: 0,
    NEBULIZATION: 0,
    PHARMACY: 0,
    GENERAL_UDHAAR: 0,
  };

  for (const r of clinicRows) {
    deptCounts[r.department] = (deptCounts[r.department] || 0) + 1;
    timeline.push({
      uid: `clinic-${r.id}`,
      source: 'CLINIC',
      id: r.id,
      recordNo: r.record_no,
      department: r.department,
      date: r.visit_date,
      createdAt: r.created_at,
      title: r.title,
      doctorName: r.doctor_name,
      charges: r.net_charges,
      paidAmount: r.paid_amount,
      dueAmount: r.due_amount,
      paymentStatus: r.payment_status,
      paymentMethod: r.payment_method,
      staffName: r.entered_by_name || r.staff_name || '',
      notes: r.notes || '',
      details: r.details,
    });
  }

  for (const inv of invoices) {
    if (inv.payment_status === 'CANCELLED') continue;
    deptCounts.PHARMACY = (deptCounts.PHARMACY || 0) + 1;
    const medSummary = (inv.items || [])
      .map((it: any) => `${it.medicine_name} (${it.qty_sold_units} ${it.unit_sold})`)
      .join(', ');
    timeline.push({
      uid: `pharma-${inv.id}`,
      source: 'PHARMACY',
      id: inv.id,
      recordNo: inv.invoice_no,
      department: 'PHARMACY',
      date: inv.sale_date,
      createdAt: inv.created_at,
      title: medSummary || `Pharmacy Bill ${inv.invoice_no}`,
      doctorName: 'Pharmacy Counter',
      charges: inv.net_total,
      paidAmount: inv.paid_amount,
      dueAmount: inv.due_amount,
      paymentStatus: inv.payment_status,
      paymentMethod: inv.payment_method,
      staffName: inv.staff_name || '',
      notes: inv.notes || '',
      details: { items: inv.items || [] },
    });
  }

  timeline.sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));

  const totalBilled = roundMoney(timeline.reduce((s, t) => s + Number(t.charges || 0), 0));
  const totalPaid = roundMoney(timeline.reduce((s, t) => s + Number(t.paidAmount || 0), 0));

  res.json({
    patient,
    summary: {
      totalVisits: timeline.length,
      totalBilled,
      totalPaid,
      balanceDue: roundMoney(patient.balance_due || 0),
      departmentCounts: deptCounts,
    },
    timeline,
    clinicRecords: clinicRows,
    invoices,
    payments,
  });
});

// Collect Udhaar (Khata) payment from customer/patient — applies FIFO across Clinic Records & Pharmacy Invoices!
patientsRouter.post('/:id/collect-due', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { amount, method = 'CASH', referenceNote = '', paymentDate } = req.body ?? {};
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
      throw Object.assign(new Error('Customer / Patient not found.'), { status: 404 });
    }
    if (payAmt > roundMoney(patient.balance_due) + 0.01) {
      throw Object.assign(
        new Error(`Payment Rs. ${payAmt} exceeds outstanding Udhaar balance Rs. ${patient.balance_due}.`),
        { status: 400 }
      );
    }

    const now = getPktIsoNow();
    const today = paymentDate ? String(paymentDate).slice(0, 10) : getPktToday();
    const newBal = Math.max(0, roundMoney(patient.balance_due - payAmt));

    db.prepare('UPDATE patients SET balance_due = ?, updated_at = ? WHERE id = ?').run(newBal, now, id);

    // 1. Apply payment FIFO to unpaid/partial clinic_records first, then Pharmacy invoices
    let remaining = payAmt;
    const openClinic = db
      .prepare(
        `SELECT id, paid_amount, due_amount FROM clinic_records
         WHERE patient_id = ? AND is_deleted = 0 AND due_amount > 0
         ORDER BY visit_date ASC, id ASC`
      )
      .all(id) as Array<{ id: number; paid_amount: number; due_amount: number }>;

    for (const rec of openClinic) {
      if (remaining <= 0) break;
      const apply = roundMoney(Math.min(remaining, rec.due_amount));
      const nextPaid = roundMoney(rec.paid_amount + apply);
      const nextDue = Math.max(0, roundMoney(rec.due_amount - apply));
      const nextStatus = nextDue <= 0 ? 'PAID' : 'PARTIAL';
      db.prepare('UPDATE clinic_records SET paid_amount = ?, due_amount = ?, payment_status = ?, updated_at = ? WHERE id = ?').run(
        nextPaid,
        nextDue,
        nextStatus,
        now,
        rec.id
      );
      remaining = roundMoney(remaining - apply);
    }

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
      `INSERT INTO payments (branch_id, invoice_id, clinic_record_id, department, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
       VALUES (?, NULL, NULL, 'UDHAAR', ?, ?, ?, 'IN', ?, ?, ?, ?)`
    ).run(
      req.user!.branchId,
      id,
      payAmt,
      String(method).toUpperCase(),
      today,
      String(referenceNote || 'Udhaar recovery collection'),
      req.user!.id,
      now
    );

    logAudit({
      user: req.user,
      module: 'UDHAAR',
      action: 'UDHAAR_COLLECTION',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Collected Rs. ${payAmt} Udhaar from ${patient.full_name}. Remaining balance: Rs. ${newBal}`,
      before: { balance_due: patient.balance_due },
      after: { balance_due: newBal, paid: payAmt, method, payment_date: today },
      ipAddress: getClientIp(req),
    });

    return { patientId: id, paid: payAmt, newBalance: newBal, paymentDate: today };
  });

  res.json(result);
});
