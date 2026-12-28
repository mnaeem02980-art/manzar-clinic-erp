import { Router } from 'express';
import { getDb, withTransaction } from '../../core/db/database.js';
import { requireAuth, requireRole, getClientIp, type AuthUser } from '../../core/auth/security.js';
import { logAudit } from '../../core/audit/audit.service.js';
import { getPktIsoNow, getPktToday, roundMoney } from '../../core/utils/time.js';

export const approvalsRouter = Router();

function executeApproval(
  db: ReturnType<typeof getDb>,
  reqRow: {
    id: number;
    branch_id: number;
    request_type: string;
    entity_type: string;
    entity_id: number;
    reason: string;
    payload_json: string;
  },
  actor: AuthUser,
  ip: string
): Record<string, any> {
  const payload = JSON.parse(reqRow.payload_json || '{}');
  const now = getPktIsoNow();
  const today = getPktToday();

  if (
    reqRow.request_type === 'STOCK_ADJUSTMENT' ||
    reqRow.request_type === 'SUPPLIER_RETURN' ||
    reqRow.request_type === 'EXPIRED_WRITE_OFF'
  ) {
    const batchId = Number(payload.batchId || reqRow.entity_id);
    const batch = db
      .prepare(
        `SELECT b.*, m.name as med_name
         FROM batches b JOIN medicines m ON m.id = b.medicine_id
         WHERE b.id = ? AND b.branch_id = ?`
      )
      .get(batchId, reqRow.branch_id) as Record<string, any> | undefined;

    if (!batch) throw Object.assign(new Error('Target batch not found.'), { status: 404 });

    let delta = Math.round(Number(payload.qtyDeltaBase) || 0);
    if (reqRow.request_type === 'SUPPLIER_RETURN' || reqRow.request_type === 'EXPIRED_WRITE_OFF') {
      delta = -Math.abs(delta || Math.round(Number(payload.qtyRemoveBase) || batch.qty_base));
    }
    if (delta === 0) throw Object.assign(new Error('Quantity change cannot be zero.'), { status: 400 });

    const nextQty = batch.qty_base + delta;
    if (nextQty < 0) {
      throw Object.assign(
        new Error(`Cannot reduce stock below 0. Current batch qty: ${batch.qty_base}, requested delta: ${delta}.`),
        { status: 400 }
      );
    }

    db.prepare('UPDATE batches SET qty_base = ?, updated_at = ? WHERE id = ?').run(nextQty, now, batch.id);

    const movType =
      reqRow.request_type === 'SUPPLIER_RETURN'
        ? 'SUPPLIER_RETURN'
        : reqRow.request_type === 'EXPIRED_WRITE_OFF'
        ? 'EXPIRED_WRITE_OFF'
        : 'ADJUSTMENT';

    db.prepare(
      `INSERT INTO stock_movements (
         branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
         unit_cost_base, ref_type, ref_id, reason, created_by, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'APPROVAL', ?, ?, ?, ?)`
    ).run(
      reqRow.branch_id,
      batch.medicine_id,
      batch.id,
      movType,
      delta,
      nextQty,
      batch.purchase_price_base,
      `APR-${reqRow.id}`,
      reqRow.reason,
      actor.id,
      now
    );

    logAudit({
      user: actor,
      module: 'PHARMACY',
      action: movType,
      entityType: 'BATCH',
      entityId: batch.id,
      summary: `${movType} approved for ${batch.med_name} (${batch.batch_no}): Qty ${batch.qty_base} -> ${nextQty}. Reason: ${reqRow.reason}`,
      before: { qty_base: batch.qty_base },
      after: { qty_base: nextQty, delta, approvalId: reqRow.id },
      ipAddress: ip,
    });

    return { batchId: batch.id, previousQty: batch.qty_base, newQty: nextQty };
  }

  if (reqRow.request_type === 'CUSTOMER_RETURN') {
    const invoiceId = Number(payload.invoiceId || reqRow.entity_id);
    const saleItemId = Number(payload.saleItemId);
    const returnQtyBase = Math.round(Number(payload.returnQtyBase) || 0);
    if (!saleItemId || returnQtyBase <= 0) {
      throw Object.assign(new Error('saleItemId and positive returnQtyBase are required.'), { status: 400 });
    }

    const inv = db
      .prepare('SELECT * FROM invoices WHERE id = ? AND branch_id = ?')
      .get(invoiceId, reqRow.branch_id) as Record<string, any> | undefined;
    if (!inv || inv.payment_status === 'CANCELLED') {
      throw Object.assign(new Error('Invoice not found or already cancelled.'), { status: 400 });
    }

    const item = db
      .prepare('SELECT * FROM sale_items WHERE id = ? AND invoice_id = ?')
      .get(saleItemId, invoiceId) as Record<string, any> | undefined;
    if (!item) throw Object.assign(new Error('Sale item not found on invoice.'), { status: 404 });

    const returnable = item.qty_base - item.returned_qty_base;
    if (returnQtyBase > returnable) {
      throw Object.assign(
        new Error(`Return qty (${returnQtyBase}) exceeds returnable qty (${returnable}).`),
        { status: 400 }
      );
    }

    const batch = db.prepare('SELECT id, qty_base FROM batches WHERE id = ?').get(item.batch_id) as {
      id: number;
      qty_base: number;
    };
    const nextBatchQty = batch.qty_base + returnQtyBase;
    db.prepare('UPDATE batches SET qty_base = ?, updated_at = ? WHERE id = ?').run(nextBatchQty, now, batch.id);
    db.prepare('UPDATE sale_items SET returned_qty_base = returned_qty_base + ? WHERE id = ?').run(
      returnQtyBase,
      saleItemId
    );

    const ratio = returnQtyBase / item.qty_base;
    const discountFactor = inv.subtotal > 0 ? inv.net_total / inv.subtotal : 1;
    const refundAmount = roundMoney(item.line_total * ratio * discountFactor);
    const costReturned = roundMoney(item.line_cost * ratio);

    // Reduce due first if Udhaar exists, then cash refund remainder
    const reduceDue = roundMoney(Math.min(inv.due_amount, refundAmount));
    const cashRefund = roundMoney(refundAmount - reduceDue);

    const nextNet = Math.max(0, roundMoney(inv.net_total - refundAmount));
    const nextCost = Math.max(0, roundMoney(inv.total_cost - costReturned));
    const nextProfit = roundMoney(nextNet - nextCost);
    const nextDue = Math.max(0, roundMoney(inv.due_amount - reduceDue));
    const nextPaid = Math.max(0, roundMoney(inv.paid_amount - cashRefund));
    const nextStatus = nextDue <= 0 ? 'PAID' : nextPaid > 0 ? 'PARTIAL' : 'UNPAID';

    db.prepare(
      `UPDATE invoices
       SET net_total = ?, total_cost = ?, total_profit = ?, paid_amount = ?, due_amount = ?, payment_status = ?
       WHERE id = ?`
    ).run(nextNet, nextCost, nextProfit, nextPaid, nextDue, nextStatus, invoiceId);

    if (reduceDue > 0 && inv.patient_id) {
      db.prepare('UPDATE patients SET balance_due = MAX(0, balance_due - ?), updated_at = ? WHERE id = ?').run(
        reduceDue,
        now,
        inv.patient_id
      );
    }

    if (cashRefund > 0) {
      db.prepare(
        `INSERT INTO payments (branch_id, invoice_id, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
         VALUES (?, ?, ?, ?, 'CASH', 'REFUND', ?, ?, ?, ?)`
      ).run(
        reqRow.branch_id,
        invoiceId,
        inv.patient_id,
        cashRefund,
        today,
        `Customer return refund (${inv.invoice_no}): ${reqRow.reason}`,
        actor.id,
        now
      );
    }

    db.prepare(
      `INSERT INTO stock_movements (
         branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
         unit_cost_base, ref_type, ref_id, reason, created_by, created_at
       ) VALUES (?, ?, ?, 'CUSTOMER_RETURN', ?, ?, ?, 'INVOICE', ?, ?, ?, ?)`
    ).run(
      reqRow.branch_id,
      item.medicine_id,
      batch.id,
      returnQtyBase,
      nextBatchQty,
      item.cost_price_base,
      inv.invoice_no,
      `Customer return: ${reqRow.reason}`,
      actor.id,
      now
    );

    logAudit({
      user: actor,
      module: 'PHARMACY',
      action: 'CUSTOMER_RETURN',
      entityType: 'INVOICE',
      entityId: invoiceId,
      summary: `Customer return approved on ${inv.invoice_no} (${item.medicine_name_snapshot} +${returnQtyBase} returned to ${item.batch_no_snapshot}, Refund Rs. ${refundAmount})`,
      before: { net_total: inv.net_total, batch_qty: batch.qty_base },
      after: { net_total: nextNet, batch_qty: nextBatchQty, refundAmount, cashRefund, reduceDue },
      ipAddress: ip,
    });

    return { invoiceNo: inv.invoice_no, restoredQtyBase: returnQtyBase, refundAmount, cashRefund };
  }

  if (reqRow.request_type === 'SALE_CANCEL') {
    const invoiceId = Number(payload.invoiceId || reqRow.entity_id);
    const inv = db
      .prepare('SELECT * FROM invoices WHERE id = ? AND branch_id = ?')
      .get(invoiceId, reqRow.branch_id) as Record<string, any> | undefined;
    if (!inv) throw Object.assign(new Error('Invoice not found.'), { status: 404 });
    if (inv.payment_status === 'CANCELLED') {
      throw Object.assign(new Error('Invoice is already cancelled.'), { status: 400 });
    }

    const items = db
      .prepare('SELECT * FROM sale_items WHERE invoice_id = ?')
      .all(invoiceId) as Array<Record<string, any>>;

    for (const item of items) {
      const restoreQty = item.qty_base - item.returned_qty_base;
      if (restoreQty <= 0) continue;
      const batch = db.prepare('SELECT id, qty_base FROM batches WHERE id = ?').get(item.batch_id) as {
        id: number;
        qty_base: number;
      };
      const nextBatchQty = batch.qty_base + restoreQty;
      db.prepare('UPDATE batches SET qty_base = ?, updated_at = ? WHERE id = ?').run(nextBatchQty, now, batch.id);
      db.prepare('UPDATE sale_items SET returned_qty_base = qty_base WHERE id = ?').run(item.id);
      db.prepare(
        `INSERT INTO stock_movements (
           branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
           unit_cost_base, ref_type, ref_id, reason, created_by, created_at
         ) VALUES (?, ?, ?, 'SALE_CANCEL', ?, ?, ?, 'INVOICE', ?, ?, ?, ?)`
      ).run(
        reqRow.branch_id,
        item.medicine_id,
        batch.id,
        restoreQty,
        nextBatchQty,
        item.cost_price_base,
        inv.invoice_no,
        `Invoice cancelled: ${reqRow.reason}`,
        actor.id,
        now
      );
    }

    if (inv.due_amount > 0 && inv.patient_id) {
      db.prepare('UPDATE patients SET balance_due = MAX(0, balance_due - ?), updated_at = ? WHERE id = ?').run(
        inv.due_amount,
        now,
        inv.patient_id
      );
    }
    if (inv.paid_amount > 0) {
      db.prepare(
        `INSERT INTO payments (branch_id, invoice_id, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
         VALUES (?, ?, ?, ?, 'CASH', 'REFUND', ?, ?, ?, ?)`
      ).run(
        reqRow.branch_id,
        invoiceId,
        inv.patient_id,
        inv.paid_amount,
        today,
        `Full cancellation refund (${inv.invoice_no}): ${reqRow.reason}`,
        actor.id,
        now
      );
    }

    db.prepare(
      `UPDATE invoices
       SET payment_status = 'CANCELLED', cancelled_at = ?, cancelled_by = ?, due_amount = 0
       WHERE id = ?`
    ).run(now, actor.id, invoiceId);

    logAudit({
      user: actor,
      module: 'PHARMACY',
      action: 'SALE_CANCEL',
      entityType: 'INVOICE',
      entityId: invoiceId,
      summary: `Cancelled invoice ${inv.invoice_no} (Rs. ${inv.net_total}) — all stock restored to original batches. Reason: ${reqRow.reason}`,
      before: { payment_status: inv.payment_status, net_total: inv.net_total },
      after: { payment_status: 'CANCELLED', refundedPaid: inv.paid_amount },
      ipAddress: ip,
    });

    return { invoiceNo: inv.invoice_no, status: 'CANCELLED', refunded: inv.paid_amount };
  }

  throw Object.assign(new Error(`Unsupported approval type: ${reqRow.request_type}`), { status: 400 });
}

// List approval requests
approvalsRouter.get('/approvals', requireAuth, (req, res) => {
  const db = getDb();
  const status = String(req.query.status ?? 'ALL').toUpperCase();
  const clauses = ['a.branch_id = ?'];
  const params: Array<string | number> = [req.user!.branchId];

  if (req.user!.role !== 'OWNER') {
    clauses.push('a.requested_by = ?');
    params.push(req.user!.id);
  }
  if (status !== 'ALL') {
    clauses.push('a.status = ?');
    params.push(status);
  }

  const rows = db
    .prepare(
      `SELECT a.*, u1.full_name as requested_by_name, u2.full_name as reviewed_by_name
       FROM approval_requests a
       JOIN users u1 ON u1.id = a.requested_by
       LEFT JOIN users u2 ON u2.id = a.reviewed_by
       WHERE ${clauses.join(' AND ')}
       ORDER BY CASE WHEN a.status = 'PENDING' THEN 0 ELSE 1 END, a.id DESC
       LIMIT 100`
    )
    .all(...params);

  res.json({ approvals: rows });
});

// Submit a request (if OWNER submits, auto-approved & executed immediately!)
approvalsRouter.post('/approvals', requireAuth, (req, res) => {
  const { requestType, entityType, entityId, summary, reason, payload = {} } = req.body ?? {};
  const validTypes = ['CUSTOMER_RETURN', 'SALE_CANCEL', 'STOCK_ADJUSTMENT', 'SUPPLIER_RETURN', 'EXPIRED_WRITE_OFF'];
  if (!validTypes.includes(requestType) || !entityId || !reason || !String(reason).trim()) {
    res.status(400).json({ error: 'Valid requestType, entityId, and mandatory reason are required.' });
    return;
  }

  const out = withTransaction((db) => {
    const now = getPktIsoNow();
    const isOwner = req.user!.role === 'OWNER';
    const ip = getClientIp(req);
    const cleanReason = String(reason).trim();
    const cleanSummary = String(summary || `${requestType} on ${entityType || 'RECORD'} #${entityId}`).trim();

    const id = Number(
      db
        .prepare(
          `INSERT INTO approval_requests (
             branch_id, request_type, status, entity_type, entity_id,
             summary, reason, payload_json, requested_by, requested_at,
             reviewed_by, reviewed_at, review_note
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.branchId,
          requestType,
          isOwner ? 'APPROVED' : 'PENDING',
          String(entityType || 'RECORD'),
          Number(entityId),
          cleanSummary,
          cleanReason,
          JSON.stringify(payload),
          req.user!.id,
          now,
          isOwner ? req.user!.id : null,
          isOwner ? now : null,
          isOwner ? 'Auto-approved by Owner' : ''
        ).lastInsertRowid
    );

    if (isOwner) {
      const execResult = executeApproval(
        db,
        {
          id,
          branch_id: req.user!.branchId,
          request_type: requestType,
          entity_type: String(entityType || 'RECORD'),
          entity_id: Number(entityId),
          reason: cleanReason,
          payload_json: JSON.stringify(payload),
        },
        req.user!,
        ip
      );
      return { id, status: 'APPROVED', executed: true, result: execResult };
    }

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'APPROVAL_REQUEST',
      entityType: String(entityType || 'RECORD'),
      entityId: Number(entityId),
      summary: `Submitted ${requestType} for Owner approval: ${cleanSummary} (Reason: ${cleanReason})`,
      after: { approvalId: id, requestType, payload },
      ipAddress: ip,
    });

    return { id, status: 'PENDING', executed: false, message: 'Submitted for Owner approval.' };
  });

  res.status(201).json(out);
});

// Owner Approve / Reject pending request
approvalsRouter.post('/approvals/:id/decide', requireAuth, requireRole('OWNER'), (req, res) => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision ?? '').toUpperCase();
  const reviewNote = String(req.body?.reviewNote ?? '').trim();

  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    res.status(400).json({ error: 'decision must be APPROVED or REJECTED.' });
    return;
  }

  const out = withTransaction((db) => {
    const row = db
      .prepare('SELECT * FROM approval_requests WHERE id = ? AND branch_id = ?')
      .get(id, req.user!.branchId) as any;

    if (!row) throw Object.assign(new Error('Approval request not found.'), { status: 404 });
    if (row.status !== 'PENDING') {
      throw Object.assign(new Error(`Request is already ${row.status}.`), { status: 400 });
    }

    const now = getPktIsoNow();
    const ip = getClientIp(req);
    let execResult: Record<string, any> | null = null;

    if (decision === 'APPROVED') {
      execResult = executeApproval(db, row, req.user!, ip);
    } else {
      logAudit({
        user: req.user,
        module: 'PHARMACY',
        action: 'APPROVAL_REJECTED',
        entityType: row.entity_type,
        entityId: row.entity_id,
        summary: `Rejected ${row.request_type} request #${id}: ${row.summary}`,
        after: { decision: 'REJECTED', reviewNote },
        ipAddress: ip,
      });
    }

    db.prepare(
      'UPDATE approval_requests SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?'
    ).run(decision, req.user!.id, now, reviewNote, id);

    return { ok: true, id, status: decision, result: execResult };
  });

  res.json(out);
});
