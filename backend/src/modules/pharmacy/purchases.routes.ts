import { Router } from 'express';
import { getDb, withTransaction } from '../../core/db/database.js';
import { requireAuth, requireRole, getClientIp } from '../../core/auth/security.js';
import { logAudit } from '../../core/audit/audit.service.js';
import { getPktIsoNow, getPktToday, roundMoney } from '../../core/utils/time.js';

export const purchasesRouter = Router();

// ============================================================
// Suppliers Master + Supplier Ledger
// ============================================================
purchasesRouter.get('/suppliers', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT s.*,
              (SELECT COUNT(*) FROM purchases p WHERE p.supplier_id = s.id) as purchase_count,
              (SELECT COALESCE(SUM(p.net_total), 0) FROM purchases p WHERE p.supplier_id = s.id) as total_purchased
       FROM suppliers s
       WHERE s.branch_id = ? AND s.is_active = 1
       ORDER BY s.name COLLATE NOCASE ASC`
    )
    .all(req.user!.branchId);
  res.json({ suppliers: rows });
});

purchasesRouter.post('/suppliers', requireAuth, requireRole('OWNER', 'PURCHASE_STAFF'), (req, res) => {
  const { name, contactPerson = '', phone = '', address = '' } = req.body ?? {};
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }
  const db = getDb();
  const cleanName = String(name).trim();
  const dup = db
    .prepare('SELECT id FROM suppliers WHERE branch_id = ? AND name = ? COLLATE NOCASE')
    .get(req.user!.branchId, cleanName);
  if (dup) {
    res.status(409).json({ error: `Supplier "${cleanName}" already exists.` });
    return;
  }
  const id = Number(
    db
      .prepare(
        `INSERT INTO suppliers (branch_id, name, contact_person, phone, address, balance_payable, created_by)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      )
      .run(req.user!.branchId, cleanName, String(contactPerson).trim(), String(phone).trim(), String(address).trim(), req.user!.id)
      .lastInsertRowid
  );
  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action: 'SUPPLIER_CREATE',
    entityType: 'SUPPLIER',
    entityId: id,
    summary: `Added supplier "${cleanName}"`,
    after: { name: cleanName, phone },
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ id, name: cleanName });
});

purchasesRouter.patch('/suppliers/:id', requireAuth, requireRole('OWNER', 'PURCHASE_STAFF'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ? AND branch_id = ?').get(id, req.user!.branchId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  const { name, contactPerson, phone, address } = req.body ?? {};
  const next = {
    name: name !== undefined ? String(name).trim() : existing.name,
    contact_person: contactPerson !== undefined ? String(contactPerson).trim() : existing.contact_person,
    phone: phone !== undefined ? String(phone).trim() : existing.phone,
    address: address !== undefined ? String(address).trim() : existing.address,
  };
  if (!next.name) {
    res.status(400).json({ error: 'Supplier name cannot be empty.' });
    return;
  }
  db.prepare('UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, address = ? WHERE id = ?').run(
    next.name,
    next.contact_person,
    next.phone,
    next.address,
    id
  );
  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action: 'SUPPLIER_UPDATE',
    entityType: 'SUPPLIER',
    entityId: id,
    summary: `Updated supplier "${next.name}"`,
    before: { name: existing.name, phone: existing.phone },
    after: next,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

purchasesRouter.delete('/suppliers/:id', requireAuth, requireRole('OWNER'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ? AND branch_id = ?').get(id, req.user!.branchId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  if (Number(existing.balance_payable || 0) > 0) {
    res.status(400).json({ error: `Cannot remove supplier "${existing.name}" while payable balance Rs. ${existing.balance_payable} is pending.` });
    return;
  }
  db.prepare('UPDATE suppliers SET is_active = 0 WHERE id = ?').run(id);
  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action: 'SUPPLIER_SOFT_DELETE',
    entityType: 'SUPPLIER',
    entityId: id,
    summary: `Archived supplier "${existing.name}"`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

purchasesRouter.get('/suppliers/:id/ledger', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const supplier = db
    .prepare('SELECT * FROM suppliers WHERE id = ? AND branch_id = ?')
    .get(id, req.user!.branchId);
  if (!supplier) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }

  const purchases = db
    .prepare(
      `SELECT p.*, u.full_name as entered_by_name
       FROM purchases p JOIN users u ON u.id = p.created_by
       WHERE p.supplier_id = ?
       ORDER BY p.id DESC LIMIT 50`
    )
    .all(id);

  const payments = db
    .prepare(
      `SELECT sp.*, u.full_name as entered_by_name
       FROM supplier_payments sp JOIN users u ON u.id = sp.created_by
       WHERE sp.supplier_id = ?
       ORDER BY sp.id DESC LIMIT 50`
    )
    .all(id);

  res.json({ supplier, purchases, payments });
});

purchasesRouter.post('/suppliers/:id/payments', requireAuth, requireRole('OWNER', 'PURCHASE_STAFF'), (req, res) => {
  const id = Number(req.params.id);
  const { amount, method = 'CASH', referenceNote = '' } = req.body ?? {};
  const payAmt = roundMoney(Number(amount));
  if (!payAmt || payAmt <= 0) {
    res.status(400).json({ error: 'Valid positive payment amount is required.' });
    return;
  }

  const out = withTransaction((db) => {
    const sup = db
      .prepare('SELECT id, name, balance_payable FROM suppliers WHERE id = ? AND branch_id = ?')
      .get(id, req.user!.branchId) as { id: number; name: string; balance_payable: number } | undefined;
    if (!sup) throw Object.assign(new Error('Supplier not found.'), { status: 404 });

    const newPayable = Math.max(0, roundMoney(sup.balance_payable - payAmt));
    const now = getPktIsoNow();
    const today = getPktToday();

    db.prepare('UPDATE suppliers SET balance_payable = ? WHERE id = ?').run(newPayable, id);
    db.prepare(
      `INSERT INTO supplier_payments (branch_id, supplier_id, amount, method, payment_date, reference_note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(req.user!.branchId, id, payAmt, String(method), today, String(referenceNote).trim(), req.user!.id, now);

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'SUPPLIER_PAYMENT',
      entityType: 'SUPPLIER',
      entityId: id,
      summary: `Paid Rs. ${payAmt} to supplier ${sup.name} (Remaining payable: Rs. ${newPayable})`,
      before: { balance_payable: sup.balance_payable },
      after: { balance_payable: newPayable, paid: payAmt, method },
      ipAddress: getClientIp(req),
    });

    return { ok: true, newPayable };
  });

  res.json(out);
});

// ============================================================
// Multi-Item Purchase Invoices (with Bonus/Free qty + Trade Discount)
// ============================================================
purchasesRouter.get('/purchases', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*, s.name as supplier_name, u.full_name as entered_by_name,
              (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) as item_count
       FROM purchases p
       JOIN suppliers s ON s.id = p.supplier_id
       JOIN users u ON u.id = p.created_by
       WHERE p.branch_id = ?
       ORDER BY p.id DESC
       LIMIT 100`
    )
    .all(req.user!.branchId);

  const itemsStmt = db.prepare(
    `SELECT pi.*, m.name as medicine_name, m.base_unit
     FROM purchase_items pi
     JOIN medicines m ON m.id = pi.medicine_id
     WHERE pi.purchase_id = ?`
  );

  const purchases = (rows as Array<Record<string, any>>).map((p) => ({
    ...p,
    items: itemsStmt.all(p.id),
  }));

  res.json({ purchases });
});

purchasesRouter.post('/purchases', requireAuth, requireRole('OWNER', 'PURCHASE_STAFF', 'PHARMACIST'), (req, res) => {
  const { supplierId, supplierInvoiceNo = '', paidAmount = 0, notes = '', items = [] } = req.body ?? {};
  if (!supplierId || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Supplier and at least one purchase item are required.' });
    return;
  }

  const out = withTransaction((db) => {
    const sup = db
      .prepare('SELECT id, name, balance_payable FROM suppliers WHERE id = ? AND branch_id = ?')
      .get(Number(supplierId), req.user!.branchId) as { id: number; name: string; balance_payable: number } | undefined;
    if (!sup) throw Object.assign(new Error('Supplier not found.'), { status: 404 });

    const now = getPktIsoNow();
    const today = getPktToday();
    const year = today.slice(0, 4);
    const maxP = db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM purchases').get() as { m: number };
    const purchaseNo = `PUR-${year}-${String(maxP.m + 1).padStart(6, '0')}`;

    let subtotal = 0;
    let totalTradeDisc = 0;

    interface ResolvedLine {
      medicineId: number;
      medName: string;
      batchNo: string;
      expiryDate: string;
      unitType: 'BASE' | 'STRIP' | 'BOX';
      qtyPaidUnits: number;
      bonusUnits: number;
      qtyPaidBase: number;
      bonusBase: number;
      qtyBaseTotal: number;
      costPerUnit: number;
      tradeDiscountPct: number;
      effectiveCostBase: number;
      salePriceBase: number;
      lineTotal: number;
    }

    const lines: ResolvedLine[] = [];

    for (const raw of items) {
      const med = db
        .prepare('SELECT id, name, units_per_strip, strips_per_box FROM medicines WHERE id = ? AND branch_id = ?')
        .get(Number(raw.medicineId), req.user!.branchId) as
        | { id: number; name: string; units_per_strip: number; strips_per_box: number }
        | undefined;
      if (!med) throw Object.assign(new Error(`Medicine #${raw.medicineId} not found.`), { status: 404 });

      const batchNo = String(raw.batchNo ?? '').trim();
      const expiryDate = String(raw.expiryDate ?? '').trim();
      if (!batchNo || !expiryDate) {
        throw Object.assign(new Error(`Batch number and expiry date required for ${med.name}.`), { status: 400 });
      }
      if (expiryDate <= today) {
        throw Object.assign(new Error(`Cannot purchase expired batch "${batchNo}" (${expiryDate}) for ${med.name}.`), {
          status: 400,
        });
      }

      const unitType: 'BASE' | 'STRIP' | 'BOX' = ['BASE', 'STRIP', 'BOX'].includes(raw.unitType)
        ? raw.unitType
        : 'BOX';
      const mult =
        unitType === 'BOX' ? med.units_per_strip * med.strips_per_box : unitType === 'STRIP' ? med.units_per_strip : 1;

      const qtyPaidUnits = Number(raw.qtyPaidUnits);
      const bonusUnits = Math.max(0, Number(raw.bonusUnits) || 0);
      const costPerUnit = Number(raw.costPerUnit);
      const tradeDiscountPct = Math.min(100, Math.max(0, Number(raw.tradeDiscountPct) || 0));

      if (!qtyPaidUnits || qtyPaidUnits <= 0 || costPerUnit < 0) {
        throw Object.assign(new Error(`Valid paid quantity and cost required for ${med.name}.`), { status: 400 });
      }

      const qtyPaidBase = Math.round(qtyPaidUnits * mult);
      const bonusBase = Math.round(bonusUnits * mult);
      const qtyBaseTotal = qtyPaidBase + bonusBase;

      const grossLine = roundMoney(qtyPaidUnits * costPerUnit);
      const discAmt = roundMoney((grossLine * tradeDiscountPct) / 100);
      const lineTotal = roundMoney(grossLine - discAmt);
      // Effective cost per base unit accounts for BOTH trade discount AND bonus free units (10+1)!
      const effectiveCostBase = qtyBaseTotal > 0 ? roundMoney(lineTotal / qtyBaseTotal) : 0;

      // Sale price input can be provided as salePriceUnit (same unitType) or salePriceBase
      const salePriceBase =
        raw.salePriceBase !== undefined && Number(raw.salePriceBase) > 0
          ? roundMoney(Number(raw.salePriceBase))
          : raw.salePricePerUnit !== undefined && Number(raw.salePricePerUnit) > 0
          ? roundMoney(Number(raw.salePricePerUnit) / mult)
          : roundMoney(effectiveCostBase * 1.25);

      subtotal = roundMoney(subtotal + grossLine);
      totalTradeDisc = roundMoney(totalTradeDisc + discAmt);

      lines.push({
        medicineId: med.id,
        medName: med.name,
        batchNo,
        expiryDate,
        unitType,
        qtyPaidUnits,
        bonusUnits,
        qtyPaidBase,
        bonusBase,
        qtyBaseTotal,
        costPerUnit,
        tradeDiscountPct,
        effectiveCostBase,
        salePriceBase,
        lineTotal,
      });
    }

    const netTotal = roundMoney(subtotal - totalTradeDisc);
    const paid = Math.min(netTotal, Math.max(0, roundMoney(Number(paidAmount) || 0)));
    const due = roundMoney(netTotal - paid);
    const payStatus = due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';

    const purchaseId = Number(
      db
        .prepare(
          `INSERT INTO purchases (
             branch_id, purchase_no, supplier_invoice_no, supplier_id, purchase_date,
             subtotal, trade_discount_amount, net_total, paid_amount, due_amount,
             payment_status, notes, created_by, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.branchId,
          purchaseNo,
          String(supplierInvoiceNo).trim(),
          sup.id,
          today,
          subtotal,
          totalTradeDisc,
          netTotal,
          paid,
          due,
          payStatus,
          String(notes).trim(),
          req.user!.id,
          now
        ).lastInsertRowid
    );

    for (const line of lines) {
      const existingBatch = db
        .prepare(
          'SELECT id, qty_base, purchase_price_base FROM batches WHERE branch_id = ? AND medicine_id = ? AND batch_no = ? COLLATE NOCASE'
        )
        .get(req.user!.branchId, line.medicineId, line.batchNo) as
        | { id: number; qty_base: number; purchase_price_base: number }
        | undefined;

      let batchId: number;
      let runningBalance: number;

      if (existingBatch) {
        batchId = existingBatch.id;
        // Weighted average purchase cost if adding to existing batch
        const totalQtyAfter = existingBatch.qty_base + line.qtyBaseTotal;
        const avgCost =
          totalQtyAfter > 0
            ? roundMoney(
                (existingBatch.qty_base * existingBatch.purchase_price_base + line.lineTotal) / totalQtyAfter
              )
            : line.effectiveCostBase;

        db.prepare(
          `UPDATE batches
           SET qty_base = ?, purchase_price_base = ?, sale_price_base = ?, expiry_date = ?, supplier_id = ?, updated_at = ?
           WHERE id = ?`
        ).run(totalQtyAfter, avgCost, line.salePriceBase, line.expiryDate, sup.id, now, batchId);
        runningBalance = existingBatch.qty_base;
      } else {
        batchId = Number(
          db
            .prepare(
              `INSERT INTO batches (
                 branch_id, medicine_id, batch_no, expiry_date, qty_base,
                 purchase_price_base, sale_price_base, supplier_id, created_by, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              req.user!.branchId,
              line.medicineId,
              line.batchNo,
              line.expiryDate,
              line.qtyBaseTotal,
              line.effectiveCostBase,
              line.salePriceBase,
              sup.id,
              req.user!.id,
              now,
              now
            ).lastInsertRowid
        );
        runningBalance = 0;
      }

      db.prepare(
        `INSERT INTO purchase_items (
           purchase_id, medicine_id, batch_id, batch_no, expiry_date, unit_type,
           qty_paid_units, bonus_units, qty_base_total, cost_per_unit, trade_discount_pct,
           effective_cost_base, sale_price_base, line_total
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        purchaseId,
        line.medicineId,
        batchId,
        line.batchNo,
        line.expiryDate,
        line.unitType,
        line.qtyPaidUnits,
        line.bonusUnits,
        line.qtyBaseTotal,
        line.costPerUnit,
        line.tradeDiscountPct,
        line.effectiveCostBase,
        line.salePriceBase,
        line.lineTotal
      );

      // Stock Movement Ledger: PURCHASE entry
      runningBalance += line.qtyPaidBase;
      db.prepare(
        `INSERT INTO stock_movements (
           branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
           unit_cost_base, ref_type, ref_id, reason, created_by, created_at
         ) VALUES (?, ?, ?, 'PURCHASE', ?, ?, ?, 'PURCHASE', ?, ?, ?, ?)`
      ).run(
        req.user!.branchId,
        line.medicineId,
        batchId,
        line.qtyPaidBase,
        runningBalance,
        line.effectiveCostBase,
        purchaseNo,
        `Purchased from ${sup.name}`,
        req.user!.id,
        now
      );

      // Stock Movement Ledger: separate BONUS entry if bonus qty > 0 (e.g., 10+1)
      if (line.bonusBase > 0) {
        runningBalance += line.bonusBase;
        db.prepare(
          `INSERT INTO stock_movements (
             branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
             unit_cost_base, ref_type, ref_id, reason, created_by, created_at
           ) VALUES (?, ?, ?, 'BONUS', ?, ?, 0, 'PURCHASE', ?, ?, ?, ?)`
        ).run(
          req.user!.branchId,
          line.medicineId,
          batchId,
          line.bonusBase,
          runningBalance,
          purchaseNo,
          `Distributor bonus (${line.bonusUnits} ${line.unitType}) from ${sup.name}`,
          req.user!.id,
          now
        );
      }
    }

    if (due > 0) {
      db.prepare('UPDATE suppliers SET balance_payable = balance_payable + ? WHERE id = ?').run(due, sup.id);
    }
    if (paid > 0) {
      db.prepare(
        `INSERT INTO supplier_payments (branch_id, supplier_id, purchase_id, amount, method, payment_date, reference_note, created_by, created_at)
         VALUES (?, ?, ?, ?, 'CASH', ?, ?, ?, ?)`
      ).run(req.user!.branchId, sup.id, purchaseId, paid, today, `Paid at purchase ${purchaseNo}`, req.user!.id, now);
    }

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'PURCHASE_CREATE',
      entityType: 'PURCHASE',
      entityId: purchaseId,
      summary: `Purchase ${purchaseNo} from ${sup.name}: ${lines.length} item(s), Net Rs. ${netTotal} (Paid Rs. ${paid}, Due Rs. ${due})`,
      after: { purchaseNo, supplier: sup.name, netTotal, paid, due, itemCount: lines.length },
      ipAddress: getClientIp(req),
    });

    return { id: purchaseId, purchaseNo, netTotal, paidAmount: paid, dueAmount: due };
  });

  res.status(201).json(out);
});
