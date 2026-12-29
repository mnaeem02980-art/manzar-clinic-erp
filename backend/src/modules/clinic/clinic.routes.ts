import { Router } from 'express';
import { getDb, getSetting, withTransaction } from '../../core/db/database.js';
import { requireAuth, requireRole, getClientIp, maskCnicForUser } from '../../core/auth/security.js';
import { logAudit } from '../../core/audit/audit.service.js';
import { getPktIsoNow, getPktToday, getPktDateOffset, roundMoney } from '../../core/utils/time.js';

export const clinicRouter = Router();

const VALID_DEPARTMENTS = ['OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'GENERAL_UDHAAR'] as const;
const VALID_EXPENSE_DEPTS = ['PHARMACY', 'OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'GENERAL_CLINIC'] as const;
const DEPT_PREFIX: Record<string, string> = {
  OPD: 'OPD',
  LAB: 'LAB',
  ULTRASOUND: 'USG',
  OPERATION: 'OPR',
  SVD: 'SVD',
  NEBULIZATION: 'NEB',
  GENERAL_UDHAAR: 'UDH',
};

function resolveDateRange(period: string, fromQ?: string, toQ?: string) {
  const today = getPktToday();
  const p = (period || 'monthly').toLowerCase();
  if (p === 'daily' || p === 'today') return { from: today, to: today, label: `Today (${today})` };
  if (p === 'weekly') return { from: getPktDateOffset(-6), to: today, label: 'Last 7 Days' };
  if (p === 'yearly') return { from: `${today.slice(0, 4)}-01-01`, to: today, label: `Year ${today.slice(0, 4)}` };
  if (p === 'all') return { from: '2020-01-01', to: '2099-12-31', label: 'All Time' };
  if (p === 'custom' && fromQ && toQ) return { from: fromQ, to: toQ, label: `${fromQ} to ${toQ}` };
  return { from: `${today.slice(0, 7)}-01`, to: today, label: `Month (${today.slice(0, 7)})` };
}

// ============================================================
// 1. CLINIC DEPARTMENT RECORDS (OPD, LAB, ULTRASOUND, OPERATION, SVD, NEBULIZATION)
// ============================================================
clinicRouter.get('/records', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const department = String(req.query.department || '').toUpperCase();
  const period = String(req.query.period || 'monthly');
  const q = String(req.query.q || '').trim();
  const patientId = req.query.patientId ? Number(req.query.patientId) : null;
  const onlyDue = req.query.onlyDue === '1';
  const includeDeleted = req.query.includeDeleted === '1' && req.user!.role === 'OWNER';

  const range = resolveDateRange(period, String(req.query.from || ''), String(req.query.to || ''));
  const today = getPktToday();
  const monthStart = `${today.slice(0, 7)}-01`;

  const clauses = ['cr.branch_id = ?'];
  const params: Array<string | number> = [bId];

  if (!includeDeleted) clauses.push('cr.is_deleted = 0');
  if (department && (VALID_DEPARTMENTS as readonly string[]).includes(department)) {
    clauses.push('cr.department = ?');
    params.push(department);
  }
  if (period !== 'all') {
    clauses.push('cr.visit_date BETWEEN ? AND ?');
    params.push(range.from, range.to);
  }
  if (patientId) {
    clauses.push('cr.patient_id = ?');
    params.push(patientId);
  }
  if (onlyDue) {
    clauses.push('cr.due_amount > 0');
  }
  if (q) {
    clauses.push('(cr.patient_name LIKE ? OR cr.patient_phone LIKE ? OR cr.patient_cnic LIKE ? OR cr.title LIKE ? OR cr.record_no LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const rows = (
    db
      .prepare(
        `SELECT cr.*, p.patient_code, p.balance_due AS patient_total_due
         FROM clinic_records cr
         LEFT JOIN patients p ON p.id = cr.patient_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY cr.visit_date DESC, cr.id DESC
         LIMIT 500`
      )
      .all(...params) as any[]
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

  // Department KPI summary (Today, Weekly, Monthly, Period)
  const deptFilterSql = department ? 'AND department = ?' : '';
  const deptParams = department ? [bId, department] : [bId];

  const todayStats = db
    .prepare(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(net_charges), 0) AS billed,
              COALESCE(SUM(paid_amount), 0) AS collected,
              COALESCE(SUM(due_amount), 0) AS due
       FROM clinic_records
       WHERE branch_id = ? ${deptFilterSql} AND is_deleted = 0 AND visit_date = ?`
    )
    .get(...deptParams, today) as any;

  const weekStats = db
    .prepare(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(net_charges), 0) AS billed,
              COALESCE(SUM(paid_amount), 0) AS collected,
              COALESCE(SUM(due_amount), 0) AS due
       FROM clinic_records
       WHERE branch_id = ? ${deptFilterSql} AND is_deleted = 0 AND visit_date BETWEEN ? AND ?`
    )
    .get(...deptParams, getPktDateOffset(-6), today) as any;

  const monthStats = db
    .prepare(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(net_charges), 0) AS billed,
              COALESCE(SUM(paid_amount), 0) AS collected,
              COALESCE(SUM(due_amount), 0) AS due
       FROM clinic_records
       WHERE branch_id = ? ${deptFilterSql} AND is_deleted = 0 AND visit_date BETWEEN ? AND ?`
    )
    .get(...deptParams, monthStart, today) as any;

  const periodSummary = {
    count: rows.filter((r) => !r.is_deleted).length,
    billed: roundMoney(rows.filter((r) => !r.is_deleted).reduce((s, r) => s + Number(r.net_charges || 0), 0)),
    collected: roundMoney(rows.filter((r) => !r.is_deleted).reduce((s, r) => s + Number(r.paid_amount || 0), 0)),
    due: roundMoney(rows.filter((r) => !r.is_deleted).reduce((s, r) => s + Number(r.due_amount || 0), 0)),
  };

  res.json({
    range,
    records: rows,
    summary: {
      today: todayStats,
      weekly: weekStats,
      monthly: monthStats,
      period: periodSummary,
    },
  });
});

// Create Clinic Department Record (Auto-links unified Patient Profile + Updates Udhaar + Logs Audit!)
clinicRouter.post('/records', requireAuth, (req, res) => {
  const {
    department,
    visitDate,
    patientId,
    patientName,
    patientPhone = '',
    patientCnic = '',
    patientAge = null,
    patientGender = 'Unspecified',
    guardianName = '',
    title,
    doctorName = 'Dr. Manzar',
    charges = 0,
    discountAmount = 0,
    paidAmount,
    paymentMethod = 'CASH',
    details = {},
    notes = '',
  } = req.body ?? {};

  const dept = String(department || '').toUpperCase();
  if (!(VALID_DEPARTMENTS as readonly string[]).includes(dept)) {
    res.status(400).json({ error: `Invalid department "${dept}".` });
    return;
  }
  if (!patientName || !String(patientName).trim()) {
    res.status(400).json({ error: 'Patient full name is required.' });
    return;
  }
  if (!title || !String(title).trim()) {
    res.status(400).json({ error: 'Procedure / Complaint / Test / Operation title is required.' });
    return;
  }

  const gross = roundMoney(Math.max(0, Number(charges) || 0));
  const disc = roundMoney(Math.max(0, Math.min(gross, Number(discountAmount) || 0)));
  const net = roundMoney(gross - disc);
  const paid = paidAmount !== undefined && paidAmount !== '' ? roundMoney(Math.max(0, Math.min(net, Number(paidAmount) || 0))) : net;
  const due = roundMoney(Math.max(0, net - paid));
  const payStatus = due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
  const vDate = visitDate ? String(visitDate).slice(0, 10) : getPktToday();
  const now = getPktIsoNow();

  const result = withTransaction((db) => {
    const bId = req.user!.branchId;
    const cleanName = String(patientName).trim();
    const cleanPhone = String(patientPhone).trim();
    const cleanCnic = String(patientCnic).includes('*') ? '' : String(patientCnic).trim();
    const cleanAge = patientAge !== null && patientAge !== '' ? Number(patientAge) : null;

    // 1. Resolve or create unified Patient Profile
    let resolvedPatientId = patientId ? Number(patientId) : 0;
    let existingPatient: any = null;
    if (resolvedPatientId > 0) {
      existingPatient = db.prepare('SELECT * FROM patients WHERE id = ? AND branch_id = ?').get(resolvedPatientId, bId);
    }
    if (!existingPatient && cleanPhone) {
      existingPatient = db
        .prepare('SELECT * FROM patients WHERE branch_id = ? AND phone = ? AND lower(full_name) = lower(?) AND is_active = 1')
        .get(bId, cleanPhone, cleanName);
    }

    if (existingPatient) {
      resolvedPatientId = existingPatient.id;
      // Enrich patient profile with any newly provided CNIC/age/guardian
      db.prepare(
        `UPDATE patients
         SET phone = CASE WHEN ? != '' THEN ? ELSE phone END,
             cnic = CASE WHEN ? != '' THEN ? ELSE cnic END,
             guardian_name = CASE WHEN ? != '' THEN ? ELSE guardian_name END,
             age = COALESCE(?, age),
             gender = CASE WHEN ? != 'Unspecified' THEN ? ELSE gender END,
             balance_due = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        cleanPhone,
        cleanPhone,
        cleanCnic,
        cleanCnic,
        String(guardianName).trim(),
        String(guardianName).trim(),
        cleanAge,
        String(patientGender),
        String(patientGender),
        roundMoney((existingPatient.balance_due || 0) + due),
        now,
        resolvedPatientId
      );
    } else {
      const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM patients').get() as { m: number };
      const code = `PT-${1001 + maxRow.m}`;
      resolvedPatientId = Number(
        db
          .prepare(
            `INSERT INTO patients (
               branch_id, patient_code, full_name, phone, cnic, guardian_name,
               gender, age, balance_due, notes, created_by, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
          )
          .run(
            bId,
            code,
            cleanName,
            cleanPhone,
            cleanCnic,
            String(guardianName).trim(),
            String(patientGender),
            cleanAge,
            due,
            req.user!.id,
            now,
            now
          ).lastInsertRowid
      );
    }

    const finalCnic = cleanCnic || existingPatient?.cnic || '';
    const countToday = (
      db
        .prepare('SELECT COUNT(*) as c FROM clinic_records WHERE branch_id = ? AND department = ? AND visit_date = ?')
        .get(bId, dept, vDate) as { c: number }
    ).c;
    const recNo = `${DEPT_PREFIX[dept] || dept}-${vDate.replace(/-/g, '')}-${String(countToday + 1).padStart(3, '0')}`;

    const id = Number(
      db
        .prepare(
          `INSERT INTO clinic_records (
             branch_id, record_no, department, visit_date, patient_id,
             patient_name, patient_phone, patient_cnic, patient_age, patient_gender,
             title, doctor_name, charges, discount_amount, net_charges,
             paid_amount, due_amount, payment_method, payment_status,
             details_json, notes, is_deleted, entered_by, entered_by_name, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
        )
        .run(
          bId,
          recNo,
          dept,
          vDate,
          resolvedPatientId,
          cleanName,
          cleanPhone || existingPatient?.phone || '',
          finalCnic,
          cleanAge ?? existingPatient?.age ?? null,
          String(patientGender),
          String(title).trim(),
          String(doctorName || 'Dr. Manzar').trim(),
          gross,
          disc,
          net,
          paid,
          due,
          due > 0 && paid === 0 ? 'CREDIT' : String(paymentMethod).toUpperCase(),
          payStatus,
          JSON.stringify(details || {}),
          String(notes || '').trim(),
          req.user!.id,
          req.user!.fullName,
          now,
          now
        ).lastInsertRowid
    );

    if (paid > 0) {
      db.prepare(
        `INSERT INTO payments (branch_id, invoice_id, clinic_record_id, department, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
         VALUES (?, NULL, ?, ?, ?, ?, ?, 'IN', ?, ?, ?, ?)`
      ).run(
        bId,
        id,
        dept,
        resolvedPatientId,
        paid,
        String(paymentMethod).toUpperCase(),
        vDate,
        `${dept} Payment (${recNo})`,
        req.user!.id,
        now
      );
    }

    logAudit({
      user: req.user,
      module: dept,
      action: `${dept}_CREATE`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `${dept} record ${recNo} for ${cleanName}: ${title} | Charges Rs. ${net}, Paid Rs. ${paid}, Due Rs. ${due}`,
      after: { record_no: recNo, department: dept, patient_name: cleanName, title, net_charges: net, paid_amount: paid, due_amount: due },
      ipAddress: getClientIp(req),
    });

    return { id, record_no: recNo, patient_id: resolvedPatientId, net_charges: net, paid_amount: paid, due_amount: due };
  });

  res.status(201).json(result);
});

// Edit Clinic Record (e.g. update Lab Test Results, Diagnosis, Prescription, Charges/Paid)
clinicRouter.patch('/records/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const result = withTransaction((db) => {
    const existing = db
      .prepare('SELECT * FROM clinic_records WHERE id = ? AND branch_id = ?')
      .get(id, req.user!.branchId) as any;

    if (!existing) {
      throw Object.assign(new Error('Clinic record not found.'), { status: 404 });
    }

    const { title, doctorName, charges, discountAmount, paidAmount, details, notes, visitDate } = req.body ?? {};
    const gross = charges !== undefined ? roundMoney(Math.max(0, Number(charges) || 0)) : existing.charges;
    const disc = discountAmount !== undefined ? roundMoney(Math.max(0, Math.min(gross, Number(discountAmount) || 0))) : existing.discount_amount;
    const net = roundMoney(gross - disc);
    const paid = paidAmount !== undefined ? roundMoney(Math.max(0, Math.min(net, Number(paidAmount) || 0))) : Math.min(net, existing.paid_amount);
    const due = roundMoney(Math.max(0, net - paid));
    const payStatus = due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
    const dueDelta = roundMoney(due - Number(existing.due_amount || 0));
    const now = getPktIsoNow();

    db.prepare(
      `UPDATE clinic_records
       SET title = ?, doctor_name = ?, visit_date = ?, charges = ?, discount_amount = ?,
           net_charges = ?, paid_amount = ?, due_amount = ?, payment_status = ?,
           details_json = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      title !== undefined ? String(title).trim() : existing.title,
      doctorName !== undefined ? String(doctorName).trim() : existing.doctor_name,
      visitDate !== undefined ? String(visitDate).slice(0, 10) : existing.visit_date,
      gross,
      disc,
      net,
      paid,
      due,
      payStatus,
      details !== undefined ? JSON.stringify(details) : existing.details_json,
      notes !== undefined ? String(notes).trim() : existing.notes,
      now,
      id
    );

    if (dueDelta !== 0 && existing.patient_id) {
      db.prepare('UPDATE patients SET balance_due = MAX(0, balance_due + ?), updated_at = ? WHERE id = ?').run(
        dueDelta,
        now,
        existing.patient_id
      );
    }

    logAudit({
      user: req.user,
      module: existing.department,
      action: `${existing.department}_UPDATE`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `Updated ${existing.department} record ${existing.record_no} (${existing.patient_name})`,
      before: { title: existing.title, net_charges: existing.net_charges, paid_amount: existing.paid_amount, due_amount: existing.due_amount },
      after: { title: title ?? existing.title, net_charges: net, paid_amount: paid, due_amount: due },
      ipAddress: getClientIp(req),
    });

    return { ok: true, net_charges: net, paid_amount: paid, due_amount: due };
  });

  res.json(result);
});

// Safe Soft-Delete Clinic Record (OWNER ONLY — ZERO HARD DELETE!)
clinicRouter.delete('/records/:id', requireAuth, requireRole('OWNER'), (req, res) => {
  const id = Number(req.params.id);
  const result = withTransaction((db) => {
    const existing = db
      .prepare('SELECT * FROM clinic_records WHERE id = ? AND branch_id = ?')
      .get(id, req.user!.branchId) as any;
    if (!existing) throw Object.assign(new Error('Record not found.'), { status: 404 });
    if (existing.is_deleted) return { ok: true };

    const now = getPktIsoNow();
    db.prepare('UPDATE clinic_records SET is_deleted = 1, deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?').run(
      now,
      req.user!.id,
      now,
      id
    );

    if (existing.due_amount > 0 && existing.patient_id) {
      db.prepare('UPDATE patients SET balance_due = MAX(0, balance_due - ?), updated_at = ? WHERE id = ?').run(
        existing.due_amount,
        now,
        existing.patient_id
      );
    }

    logAudit({
      user: req.user,
      module: existing.department,
      action: `${existing.department}_SOFT_DELETE`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `Soft-deleted ${existing.department} record ${existing.record_no} (${existing.patient_name})`,
      before: { is_deleted: 0, due_amount: existing.due_amount },
      after: { is_deleted: 1 },
      ipAddress: getClientIp(req),
    });

    return { ok: true };
  });
  res.json(result);
});

clinicRouter.post('/records/:id/recover', requireAuth, requireRole('OWNER'), (req, res) => {
  const id = Number(req.params.id);
  const result = withTransaction((db) => {
    const existing = db
      .prepare('SELECT * FROM clinic_records WHERE id = ? AND branch_id = ?')
      .get(id, req.user!.branchId) as any;
    if (!existing) throw Object.assign(new Error('Record not found.'), { status: 404 });
    if (!existing.is_deleted) return { ok: true };

    const now = getPktIsoNow();
    db.prepare('UPDATE clinic_records SET is_deleted = 0, deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE id = ?').run(
      now,
      id
    );
    if (existing.due_amount > 0 && existing.patient_id) {
      db.prepare('UPDATE patients SET balance_due = balance_due + ?, updated_at = ? WHERE id = ?').run(
        existing.due_amount,
        now,
        existing.patient_id
      );
    }
    logAudit({
      user: req.user,
      module: existing.department,
      action: `${existing.department}_RECOVER`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `Recovered ${existing.department} record ${existing.record_no} (${existing.patient_name})`,
      ipAddress: getClientIp(req),
    });
    return { ok: true };
  });
  res.json(result);
});

// ============================================================
// 2. DEPARTMENT EXPENSES (FOR TRUE NET PROFIT & PARTNER SPLIT)
// ============================================================
clinicRouter.get('/expenses', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const period = String(req.query.period || 'monthly');
  const dept = String(req.query.department || '').toUpperCase();
  const range = resolveDateRange(period, String(req.query.from || ''), String(req.query.to || ''));

  const clauses = ['branch_id = ?', 'is_deleted = 0'];
  const params: Array<string | number> = [bId];
  if (period !== 'all') {
    clauses.push('expense_date BETWEEN ? AND ?');
    params.push(range.from, range.to);
  }
  if (dept && (VALID_EXPENSE_DEPTS as readonly string[]).includes(dept)) {
    clauses.push('department = ?');
    params.push(dept);
  }

  const expenses = db
    .prepare(`SELECT * FROM clinic_expenses WHERE ${clauses.join(' AND ')} ORDER BY expense_date DESC, id DESC LIMIT 400`)
    .all(...params) as any[];

  const totalAmount = roundMoney(expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const byDepartment: Record<string, number> = {};
  for (const e of expenses) {
    byDepartment[e.department] = roundMoney((byDepartment[e.department] || 0) + Number(e.amount || 0));
  }

  res.json({ range, expenses, totalAmount, byDepartment });
});

clinicRouter.post('/expenses', requireAuth, requireRole('OWNER', 'PARTNER'), (req, res) => {
  const { expenseDate, department = 'GENERAL_CLINIC', category, description, amount, paidTo = '', paymentMethod = 'CASH', notes = '' } =
    req.body ?? {};
  const dept = String(department).toUpperCase();
  const amt = roundMoney(Number(amount));
  if (!(VALID_EXPENSE_DEPTS as readonly string[]).includes(dept)) {
    res.status(400).json({ error: 'Invalid expense department.' });
    return;
  }
  if (!category || !description || !amt || amt <= 0) {
    res.status(400).json({ error: 'Category, description, and positive amount are required.' });
    return;
  }

  const db = getDb();
  const eDate = expenseDate ? String(expenseDate).slice(0, 10) : getPktToday();
  const now = getPktIsoNow();
  const id = Number(
    db
      .prepare(
        `INSERT INTO clinic_expenses (
           branch_id, expense_date, department, category, description, amount,
           paid_to, payment_method, notes, is_deleted, entered_by, entered_by_name, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(
        req.user!.branchId,
        eDate,
        dept,
        String(category).trim(),
        String(description).trim(),
        amt,
        String(paidTo).trim(),
        String(paymentMethod).toUpperCase(),
        String(notes).trim(),
        req.user!.id,
        req.user!.fullName,
        now
      ).lastInsertRowid
  );

  logAudit({
    user: req.user,
    module: 'EXPENSES',
    action: 'EXPENSE_CREATE',
    entityType: 'EXPENSE',
    entityId: id,
    summary: `Recorded ${dept} expense (${category}): ${description} — Rs. ${amt}`,
    after: { expense_date: eDate, department: dept, category, description, amount: amt },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({ id, amount: amt });
});

clinicRouter.patch('/expenses/:id', requireAuth, requireRole('OWNER', 'PARTNER'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const ex = db.prepare('SELECT * FROM clinic_expenses WHERE id = ? AND branch_id = ?').get(id, req.user!.branchId) as any;
  if (!ex || ex.is_deleted) {
    res.status(404).json({ error: 'Expense not found.' });
    return;
  }
  const { expenseDate, department, category, description, amount, paidTo, paymentMethod, notes } = req.body ?? {};
  const nextDept = department !== undefined ? String(department).toUpperCase() : ex.department;
  if (!(VALID_EXPENSE_DEPTS as readonly string[]).includes(nextDept)) {
    res.status(400).json({ error: 'Invalid expense department.' });
    return;
  }
  const nextAmt = amount !== undefined ? roundMoney(Number(amount)) : ex.amount;
  if (!nextAmt || nextAmt <= 0) {
    res.status(400).json({ error: 'Positive expense amount is required.' });
    return;
  }
  const next = {
    expense_date: expenseDate ? String(expenseDate).slice(0, 10) : ex.expense_date,
    department: nextDept,
    category: category !== undefined ? String(category).trim() : ex.category,
    description: description !== undefined ? String(description).trim() : ex.description,
    amount: nextAmt,
    paid_to: paidTo !== undefined ? String(paidTo).trim() : ex.paid_to,
    payment_method: paymentMethod !== undefined ? String(paymentMethod).toUpperCase() : ex.payment_method,
    notes: notes !== undefined ? String(notes).trim() : ex.notes,
  };
  db.prepare(
    `UPDATE clinic_expenses
     SET expense_date = ?, department = ?, category = ?, description = ?, amount = ?, paid_to = ?, payment_method = ?, notes = ?
     WHERE id = ?`
  ).run(next.expense_date, next.department, next.category, next.description, next.amount, next.paid_to, next.payment_method, next.notes, id);

  logAudit({
    user: req.user,
    module: 'EXPENSES',
    action: 'EXPENSE_UPDATE',
    entityType: 'EXPENSE',
    entityId: id,
    summary: `Updated expense #${id}: ${next.description} (Rs. ${ex.amount} -> Rs. ${next.amount})`,
    before: { department: ex.department, category: ex.category, description: ex.description, amount: ex.amount },
    after: next,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true, id, amount: next.amount });
});

clinicRouter.delete('/expenses/:id', requireAuth, requireRole('OWNER'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const ex = db.prepare('SELECT * FROM clinic_expenses WHERE id = ? AND branch_id = ?').get(id, req.user!.branchId) as any;
  if (!ex) {
    res.status(404).json({ error: 'Expense not found.' });
    return;
  }
  db.prepare('UPDATE clinic_expenses SET is_deleted = 1, deleted_at = ?, deleted_by = ? WHERE id = ?').run(
    getPktIsoNow(),
    req.user!.id,
    id
  );
  logAudit({
    user: req.user,
    module: 'EXPENSES',
    action: 'EXPENSE_SOFT_DELETE',
    entityType: 'EXPENSE',
    entityId: id,
    summary: `Soft-deleted expense #${id}: ${ex.description} (Rs. ${ex.amount})`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

// ============================================================
// 3. DEDICATED MULTI-DEPARTMENT CREDIT / UDHAAR KHATA
// ============================================================
clinicRouter.get('/udhaar', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const q = String(req.query.q || '').trim();
  const onlyDue = req.query.onlyDue !== '0';

  const clauses = ['branch_id = ?', 'is_active = 1'];
  const params: Array<string | number> = [bId];
  if (onlyDue) clauses.push('balance_due > 0');
  if (q) {
    clauses.push('(full_name LIKE ? OR phone LIKE ? OR cnic LIKE ? OR patient_code LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const debtors = (
    db
      .prepare(
        `SELECT id, patient_code, full_name, phone, cnic, guardian_name, balance_due, notes, created_at
         FROM patients
         WHERE ${clauses.join(' AND ')}
         ORDER BY balance_due DESC, full_name COLLATE NOCASE ASC
         LIMIT 300`
      )
      .all(...params) as any[]
  ).map((p) => {
    const clinicEntries = db
      .prepare(
        `SELECT id, record_no, department, visit_date, title, net_charges, paid_amount, due_amount, entered_by_name
         FROM clinic_records
         WHERE patient_id = ? AND is_deleted = 0 AND (due_amount > 0 OR department = 'GENERAL_UDHAAR')
         ORDER BY visit_date DESC, id DESC`
      )
      .all(p.id) as any[];

    const pharmaEntries = db
      .prepare(
        `SELECT id, invoice_no AS record_no, 'PHARMACY' AS department, sale_date AS visit_date,
                'Pharmacy Bill ' || invoice_no AS title, net_total AS net_charges, paid_amount, due_amount
         FROM invoices
         WHERE patient_id = ? AND payment_status IN ('PARTIAL', 'UNPAID') AND due_amount > 0
         ORDER BY sale_date DESC, id DESC`
      )
      .all(p.id) as any[];

    const recoveryHistory = db
      .prepare(
        `SELECT pm.id, pm.amount, pm.method, pm.payment_date, pm.reference_note, pm.created_at, u.full_name AS staff_name
         FROM payments pm
         JOIN users u ON u.id = pm.created_by
         WHERE pm.patient_id = ? AND pm.direction = 'IN' AND (pm.department = 'UDHAAR' OR pm.invoice_id IS NULL)
         ORDER BY pm.payment_date DESC, pm.id DESC
         LIMIT 50`
      )
      .all(p.id) as any[];

    const allEntries = [...clinicEntries, ...pharmaEntries].sort((a, b) => String(b.visit_date).localeCompare(String(a.visit_date)));
    const totalCreditBilled = roundMoney(allEntries.reduce((s, e) => s + Number(e.net_charges || 0), 0));
    const totalUpfrontAndRecovered = roundMoney(allEntries.reduce((s, e) => s + Number(e.paid_amount || 0), 0));

    return {
      ...p,
      cnic: maskCnicForUser(p.cnic, req.user),
      totalCreditBilled,
      totalPaidSoFar: totalUpfrontAndRecovered,
      entries: allEntries,
      recoveryHistory,
    };
  });

  const allDueRow = db
    .prepare('SELECT COUNT(*) AS count, COALESCE(SUM(balance_due), 0) AS totalOutstanding FROM patients WHERE branch_id = ? AND is_active = 1 AND balance_due > 0')
    .get(bId) as { count: number; totalOutstanding: number };

  const todayRecovered = (
    db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS amt FROM payments
         WHERE branch_id = ? AND direction = 'IN' AND department = 'UDHAAR' AND payment_date = ?`
      )
      .get(bId, getPktToday()) as { amt: number }
  ).amt;

  const monthRecovered = (
    db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS amt FROM payments
         WHERE branch_id = ? AND direction = 'IN' AND department = 'UDHAAR' AND payment_date >= ?`
      )
      .get(bId, `${getPktToday().slice(0, 7)}-01`) as { amt: number }
  ).amt;

  res.json({
    summary: {
      totalOutstanding: roundMoney(allDueRow.totalOutstanding),
      debtorCount: allDueRow.count,
      todayRecovered: roundMoney(todayRecovered),
      monthRecovered: roundMoney(monthRecovered),
    },
    debtors,
  });
});

// ============================================================
// 4. COMBINED MULTI-DEPARTMENT FINANCIAL & PARTNER PROFIT REPORT
// ============================================================
function buildFinancialSummary(db: ReturnType<typeof getDb>, bId: number, from: string, to: string) {
  const depts = [
    { code: 'PHARMACY', name: 'Pharmacy & Medicine Sales' },
    { code: 'OPD', name: 'OPD (Outpatient)' },
    { code: 'LAB', name: 'Laboratory Tests' },
    { code: 'ULTRASOUND', name: 'Ultrasound Scans' },
    { code: 'OPERATION', name: 'Operation / Surgery' },
    { code: 'SVD', name: 'Normal Delivery (SVD)' },
    { code: 'NEBULIZATION', name: 'Nebulization' },
    { code: 'GENERAL_CLINIC', name: 'General Clinic Overhead' },
  ];

  const pharmRow = db
    .prepare(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(net_total), 0) AS billed,
              COALESCE(SUM(paid_amount), 0) AS collected,
              COALESCE(SUM(due_amount), 0) AS due,
              COALESCE(SUM(total_cost), 0) AS cogs,
              COALESCE(SUM(total_profit), 0) AS gross_profit
       FROM invoices
       WHERE branch_id = ? AND sale_type = 'RETAIL' AND payment_status != 'CANCELLED'
         AND sale_date BETWEEN ? AND ?`
    )
    .get(bId, from, to) as any;

  const clinicByDept = db
    .prepare(
      `SELECT department,
              COUNT(*) AS count,
              COALESCE(SUM(net_charges), 0) AS billed,
              COALESCE(SUM(paid_amount), 0) AS collected,
              COALESCE(SUM(due_amount), 0) AS due
       FROM clinic_records
       WHERE branch_id = ? AND is_deleted = 0 AND department != 'GENERAL_UDHAAR'
         AND visit_date BETWEEN ? AND ?
       GROUP BY department`
    )
    .all(bId, from, to) as any[];
  const clinicMap = new Map(clinicByDept.map((r) => [r.department, r]));

  const expByDept = db
    .prepare(
      `SELECT department, COALESCE(SUM(amount), 0) AS expense
       FROM clinic_expenses
       WHERE branch_id = ? AND is_deleted = 0 AND expense_date BETWEEN ? AND ?
       GROUP BY department`
    )
    .all(bId, from, to) as any[];
  const expMap = new Map(expByDept.map((r) => [r.department, roundMoney(r.expense)]));

  const departments = depts.map((d) => {
    const expense = expMap.get(d.code) || 0;
    if (d.code === 'PHARMACY') {
      const billed = roundMoney(pharmRow.billed);
      const collected = roundMoney(pharmRow.collected);
      const due = roundMoney(pharmRow.due);
      const cogs = roundMoney(pharmRow.cogs);
      const netProfit = roundMoney(billed - cogs - expense);
      return {
        code: d.code,
        name: d.name,
        count: pharmRow.count || 0,
        billed,
        collected,
        due,
        cogs,
        expense,
        netProfit,
      };
    }
    if (d.code === 'GENERAL_CLINIC') {
      return {
        code: d.code,
        name: d.name,
        count: 0,
        billed: 0,
        collected: 0,
        due: 0,
        cogs: 0,
        expense,
        netProfit: roundMoney(-expense),
      };
    }
    const c = clinicMap.get(d.code) || { count: 0, billed: 0, collected: 0, due: 0 };
    const billed = roundMoney(c.billed);
    const collected = roundMoney(c.collected);
    const due = roundMoney(c.due);
    return {
      code: d.code,
      name: d.name,
      count: c.count || 0,
      billed,
      collected,
      due,
      cogs: 0,
      expense,
      netProfit: roundMoney(billed - expense),
    };
  });

  const totals = {
    totalRecords: departments.reduce((s, d) => s + d.count, 0),
    totalBilled: roundMoney(departments.reduce((s, d) => s + d.billed, 0)),
    totalCollected: roundMoney(departments.reduce((s, d) => s + d.collected, 0)),
    totalDueInPeriod: roundMoney(departments.reduce((s, d) => s + d.due, 0)),
    totalCogs: roundMoney(departments.reduce((s, d) => s + d.cogs, 0)),
    totalExpenses: roundMoney(departments.reduce((s, d) => s + d.expense, 0)),
    totalNetProfit: roundMoney(departments.reduce((s, d) => s + d.netProfit, 0)),
  };

  const partnerName = getSetting('partner_name', 'Dr. Tariq (Partner)', bId);
  const ownerSharePct = Number(getSetting('owner_share_pct', '50', bId));
  const partnerSharePct = Number(getSetting('partner_share_pct', '50', bId));

  return {
    departments,
    totals,
    partnerSplit: {
      ownerName: 'Dr. Manzar (Owner)',
      partnerName,
      ownerSharePct,
      partnerSharePct,
      ownerShareAmount: roundMoney((totals.totalNetProfit * ownerSharePct) / 100),
      partnerShareAmount: roundMoney((totals.totalNetProfit * partnerSharePct) / 100),
    },
  };
}

clinicRouter.get('/financial-report', requireAuth, requireRole('OWNER', 'PARTNER'), (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const period = String(req.query.period || 'monthly');
  const range = resolveDateRange(period, String(req.query.from || ''), String(req.query.to || ''));
  const summary = buildFinancialSummary(db, bId, range.from, range.to);

  const totalOutstandingUdhaar = roundMoney(
    (db.prepare('SELECT COALESCE(SUM(balance_due), 0) AS s FROM patients WHERE branch_id = ? AND is_active = 1').get(bId) as { s: number }).s
  );

  res.json({
    range,
    ...summary,
    totalOutstandingUdhaar,
  });
});

// ============================================================
// 5. UNIFIED MAIN OWNER & PARTNER DASHBOARD (ALL 7 DEPARTMENTS!)
// ============================================================
clinicRouter.get('/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const today = getPktToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const canSeeProfit = req.user!.role === 'OWNER' || req.user!.role === 'PARTNER';

  const todayFin = buildFinancialSummary(db, bId, today, today);
  const monthFin = buildFinancialSummary(db, bId, monthStart, today);

  const udhaarRow = db
    .prepare('SELECT COUNT(*) AS debtors, COALESCE(SUM(balance_due), 0) AS totalDue FROM patients WHERE branch_id = ? AND is_active = 1 AND balance_due > 0')
    .get(bId) as { debtors: number; totalDue: number };

  const totalPatients = (
    db.prepare('SELECT COUNT(*) AS c FROM patients WHERE branch_id = ? AND is_active = 1').get(bId) as { c: number }
  ).c;

  // Build side-by-side Today + Month cards for every department
  const departmentCards = ['PHARMACY', 'OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION'].map((code) => {
    const t = todayFin.departments.find((d) => d.code === code)!;
    const m = monthFin.departments.find((d) => d.code === code)!;
    return {
      code,
      name: t.name,
      todayCount: t.count,
      todayBilled: t.billed,
      todayCollected: t.collected,
      todayExpense: canSeeProfit ? t.expense : null,
      todayNetProfit: canSeeProfit ? t.netProfit : null,
      monthCount: m.count,
      monthBilled: m.billed,
      monthCollected: m.collected,
      monthExpense: canSeeProfit ? m.expense : null,
      monthNetProfit: canSeeProfit ? m.netProfit : null,
    };
  });

  // 7-day Combined Revenue Trend (Pharmacy + All Clinic Departments)
  const trend: Array<{ date: string; total: number; pharmacy: number; clinic: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = getPktDateOffset(-i);
    const pSum = (
      db
        .prepare("SELECT COALESCE(SUM(paid_amount), 0) AS s FROM invoices WHERE branch_id = ? AND sale_type = 'RETAIL' AND payment_status != 'CANCELLED' AND sale_date = ?")
        .get(bId, d) as { s: number }
    ).s;
    const cSum = (
      db
        .prepare("SELECT COALESCE(SUM(paid_amount), 0) AS s FROM clinic_records WHERE branch_id = ? AND is_deleted = 0 AND department != 'GENERAL_UDHAAR' AND visit_date = ?")
        .get(bId, d) as { s: number }
    ).s;
    trend.push({
      date: d,
      pharmacy: roundMoney(pSum),
      clinic: roundMoney(cSum),
      total: roundMoney(pSum + cSum),
    });
  }

  // Recent Activity across all 6 clinical departments
  const recentClinic = (
    db
      .prepare(
        `SELECT id, record_no, department, visit_date, patient_id, patient_name, title, net_charges, paid_amount, due_amount, entered_by_name
         FROM clinic_records
         WHERE branch_id = ? AND is_deleted = 0 AND department != 'GENERAL_UDHAAR'
         ORDER BY id DESC LIMIT 12`
      )
      .all(bId) as any[]
  );

  res.json({
    today,
    monthLabel: today.slice(0, 7),
    overview: {
      totalDailyCollection: todayFin.totals.totalCollected,
      totalDailyBilled: todayFin.totals.totalBilled,
      totalDailyExpenses: canSeeProfit ? todayFin.totals.totalExpenses : null,
      totalDailyNetProfit: canSeeProfit ? todayFin.totals.totalNetProfit : null,
      totalMonthlyCollection: monthFin.totals.totalCollected,
      totalMonthlyBilled: monthFin.totals.totalBilled,
      totalMonthlyExpenses: canSeeProfit ? monthFin.totals.totalExpenses : null,
      totalMonthlyNetProfit: canSeeProfit ? monthFin.totals.totalNetProfit : null,
      totalOutstandingUdhaar: roundMoney(udhaarRow.totalDue),
      udhaarDebtorsCount: udhaarRow.debtors,
      totalRegisteredPatients: totalPatients,
      todayTotalVisits: todayFin.totals.totalRecords,
      monthTotalVisits: monthFin.totals.totalRecords,
    },
    partnerSplit: canSeeProfit ? monthFin.partnerSplit : null,
    departmentCards,
    trend,
    recentClinic,
  });
});
