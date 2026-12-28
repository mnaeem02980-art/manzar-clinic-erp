import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { getDb, withTransaction, getSetting } from '../../core/db/database.js';
import { requireAuth, getClientIp } from '../../core/auth/security.js';
import { logAudit } from '../../core/audit/audit.service.js';
import { getPktIsoNow, getPktToday, roundMoney } from '../../core/utils/time.js';
import { formatQtyHuman } from './medicines.routes.js';

export const salesRouter = Router();

// ============================================================
// POS Sale Completion — Atomic Server-Side FEFO + Multi-Unit + Udhaar + Internal Use
// ============================================================
salesRouter.post('/sales', requireAuth, (req, res) => {
  const {
    saleType = 'RETAIL',
    patientId = null,
    customerName = 'Walk-in Customer',
    customerPhone = '',
    discountPct = 0,
    discountAmount = 0,
    paymentMethod = 'CASH',
    paidAmount,
    notes = '',
    items = [],
  } = req.body ?? {};

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Cart is empty. Add at least one medicine to complete sale.' });
    return;
  }

  const isInternal = saleType === 'INTERNAL_USE';
  const discPctNum = Math.max(0, Number(discountPct) || 0);
  const discAmtInput = Math.max(0, roundMoney(Number(discountAmount) || 0));

  const out = withTransaction((db) => {
    const now = getPktIsoNow();
    const today = getPktToday();
    const year = today.slice(0, 4);
    const bId = req.user!.branchId;

    // Resolve optional patient / customer
    let resolvedPatientId: number | null = patientId ? Number(patientId) : null;
    let resolvedCustName = String(customerName || 'Walk-in Customer').trim() || 'Walk-in Customer';
    let resolvedCustPhone = String(customerPhone || '').trim();

    if (resolvedPatientId) {
      const p = db
        .prepare('SELECT id, full_name, phone FROM patients WHERE id = ? AND branch_id = ?')
        .get(resolvedPatientId, bId) as { id: number; full_name: string; phone: string } | undefined;
      if (p) {
        resolvedCustName = p.full_name;
        resolvedCustPhone = p.phone;
      } else {
        resolvedPatientId = null;
      }
    } else if (!isInternal && resolvedCustName !== 'Walk-in Customer' && resolvedCustPhone) {
      // Auto-create basic patient profile if new named customer with phone (for future OPD/Lab history!)
      const existingP = db
        .prepare('SELECT id FROM patients WHERE branch_id = ? AND phone = ? AND full_name = ? COLLATE NOCASE')
        .get(bId, resolvedCustPhone, resolvedCustName) as { id: number } | undefined;
      if (existingP) {
        resolvedPatientId = existingP.id;
      } else {
        const maxP = db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM patients').get() as { m: number };
        const code = `PT-${1001 + maxP.m}`;
        resolvedPatientId = Number(
          db
            .prepare(
              `INSERT INTO patients (branch_id, patient_code, full_name, phone, created_by, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .run(bId, code, resolvedCustName, resolvedCustPhone, req.user!.id, now, now).lastInsertRowid
        );
      }
    }

    // Generate never-repeating sequential invoice number: PH-2026-000001
    const maxInv = db.prepare('SELECT COALESCE(MAX(id), 0) as m FROM invoices').get() as { m: number };
    const prefix = isInternal ? 'INT' : 'PH';
    const invoiceNo = `${prefix}-${year}-${String(maxInv.m + 1).padStart(6, '0')}`;

    interface AllocatedSaleLine {
      medicineId: number;
      medName: string;
      companyName: string;
      batchId: number;
      batchNo: string;
      expiryDate: string;
      sellUnit: 'BASE' | 'STRIP' | 'BOX';
      qtyInput: number;
      qtyBase: number;
      unitSalePrice: number;
      salePriceBase: number;
      costPriceBase: number;
      lineTotal: number;
      lineCost: number;
      lineProfit: number;
      balanceAfterBase: number;
    }

    const allocatedLines: AllocatedSaleLine[] = [];
    let subtotal = 0;
    let totalCost = 0;

    for (const raw of items) {
      const medId = Number(raw.medicineId);
      const sellUnit: 'BASE' | 'STRIP' | 'BOX' = ['BASE', 'STRIP', 'BOX'].includes(raw.sellUnit)
        ? raw.sellUnit
        : 'STRIP';
      const qtyInput = Number(raw.qtyInput ?? raw.qty);
      if (!medId || !qtyInput || qtyInput <= 0) {
        throw Object.assign(new Error('Valid medicine and positive quantity are required.'), { status: 400 });
      }

      const med = db
        .prepare(
          `SELECT m.*, c.name as company_name
           FROM medicines m JOIN companies c ON c.id = m.company_id
           WHERE m.id = ? AND m.branch_id = ? AND m.is_active = 1`
        )
        .get(medId, bId) as Record<string, any> | undefined;

      if (!med) {
        throw Object.assign(new Error(`Medicine #${medId} not found or inactive.`), { status: 404 });
      }

      const mult =
        sellUnit === 'BOX' ? med.units_per_strip * med.strips_per_box : sellUnit === 'STRIP' ? med.units_per_strip : 1;
      const requestedBase = Math.round(qtyInput * mult);
      if (requestedBase <= 0) {
        throw Object.assign(new Error(`Invalid quantity for ${med.name}.`), { status: 400 });
      }

      // TRUE SERVER-SIDE FEFO: ONLY non-expired batches with qty_base > 0, earliest expiry first!
      const fefoBatches = db
        .prepare(
          `SELECT id, batch_no, expiry_date, qty_base, purchase_price_base, sale_price_base
           FROM batches
           WHERE branch_id = ? AND medicine_id = ? AND is_active = 1 AND qty_base > 0 AND expiry_date > ?
           ORDER BY expiry_date ASC, id ASC`
        )
        .all(bId, medId, today) as Array<{
        id: number;
        batch_no: string;
        expiry_date: string;
        qty_base: number;
        purchase_price_base: number;
        sale_price_base: number;
      }>;

      const totalAvailable = fefoBatches.reduce((sum, b) => sum + b.qty_base, 0);
      if (totalAvailable < requestedBase) {
        // Check if there are expired batches so we give a super helpful error message!
        const expiredRow = db
          .prepare(
            'SELECT COALESCE(SUM(qty_base), 0) as q FROM batches WHERE branch_id = ? AND medicine_id = ? AND qty_base > 0 AND expiry_date <= ?'
          )
          .get(bId, medId, today) as { q: number };

        const expMsg =
          expiredRow.q > 0
            ? ` (${expiredRow.q} ${med.base_unit} expired stock is blocked from sale)`
            : '';

        throw Object.assign(
          new Error(
            `Insufficient non-expired stock for ${med.name}. Requested: ${requestedBase} ${med.base_unit}, Available: ${totalAvailable} ${med.base_unit}${expMsg}.`
          ),
          { status: 400 }
        );
      }

      // Allocate across FEFO batches automatically!
      let remainingBase = requestedBase;
      for (const batch of fefoBatches) {
        if (remainingBase <= 0) break;
        const takeBase = Math.min(batch.qty_base, remainingBase);
        const newBal = batch.qty_base - takeBase;

        db.prepare('UPDATE batches SET qty_base = ?, updated_at = ? WHERE id = ?').run(newBal, now, batch.id);

        const lineSalePriceBase = isInternal ? 0 : batch.sale_price_base;
        const lineTotal = isInternal ? 0 : roundMoney(takeBase * lineSalePriceBase);
        const lineCost = roundMoney(takeBase * batch.purchase_price_base);
        const lineProfit = isInternal ? 0 : roundMoney(lineTotal - lineCost);
        const qtyInputSlice = roundMoney(takeBase / mult);
        const unitSalePrice = isInternal ? 0 : roundMoney(lineSalePriceBase * mult);

        subtotal = roundMoney(subtotal + lineTotal);
        totalCost = roundMoney(totalCost + lineCost);

        allocatedLines.push({
          medicineId: med.id,
          medName: med.name,
          companyName: med.company_name,
          batchId: batch.id,
          batchNo: batch.batch_no,
          expiryDate: batch.expiry_date,
          sellUnit,
          qtyInput: qtyInputSlice,
          qtyBase: takeBase,
          unitSalePrice,
          salePriceBase: lineSalePriceBase,
          costPriceBase: batch.purchase_price_base,
          lineTotal,
          lineCost,
          lineProfit,
          balanceAfterBase: newBal,
        });

        remainingBase -= takeBase;
      }
    }

    // Discount enforcement per staff role (BA-1 / TC-PH-014)
    let computedDiscAmt = 0;
    let effectiveDiscPct = 0;
    if (!isInternal && subtotal > 0) {
      if (discAmtInput > 0) {
        computedDiscAmt = Math.min(subtotal, discAmtInput);
        effectiveDiscPct = roundMoney((computedDiscAmt / subtotal) * 100);
      } else if (discPctNum > 0) {
        effectiveDiscPct = Math.min(100, discPctNum);
        computedDiscAmt = roundMoney((subtotal * effectiveDiscPct) / 100);
      }

      if (effectiveDiscPct > req.user!.maxDiscountPct + 0.01) {
        throw Object.assign(
          new Error(
            `Discount ${effectiveDiscPct}% exceeds your allowed limit of ${req.user!.maxDiscountPct}%. Ask Owner for higher discount.`
          ),
          { status: 403 }
        );
      }
    }

    const netTotal = isInternal ? 0 : Math.max(0, roundMoney(subtotal - computedDiscAmt));
    const totalProfit = isInternal ? 0 : roundMoney(netTotal - totalCost);

    let paid = isInternal ? 0 : paidAmount !== undefined ? roundMoney(Number(paidAmount)) : netTotal;
    if (!isInternal) {
      if (paid < 0) throw Object.assign(new Error('Paid amount cannot be negative.'), { status: 400 });
      if (paid > netTotal) paid = netTotal;
    }
    const due = isInternal ? 0 : roundMoney(netTotal - paid);

    if (!isInternal && due > 0 && !resolvedPatientId) {
      throw Object.assign(
        new Error('Customer name and mobile number (or registered patient) are required for Udhaar / Partial payment.'),
        { status: 400 }
      );
    }

    const paymentStatus = isInternal
      ? 'INTERNAL'
      : due <= 0
      ? 'PAID'
      : paid > 0
      ? 'PARTIAL'
      : 'UNPAID';

    const invId = Number(
      db
        .prepare(
          `INSERT INTO invoices (
             branch_id, invoice_no, module, sale_type, sale_date, patient_id,
             customer_name, customer_phone, subtotal, discount_pct, discount_amount,
             tax_amount, net_total, total_cost, total_profit, paid_amount, due_amount,
             payment_status, payment_method, notes, created_by, created_at
           ) VALUES (?, ?, 'PHARMACY', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          bId,
          invoiceNo,
          isInternal ? 'INTERNAL_USE' : 'RETAIL',
          today,
          resolvedPatientId,
          resolvedCustName,
          resolvedCustPhone,
          subtotal,
          effectiveDiscPct,
          computedDiscAmt,
          netTotal,
          totalCost,
          totalProfit,
          paid,
          due,
          paymentStatus,
          isInternal ? 'INTERNAL' : String(paymentMethod || 'CASH'),
          String(notes).trim(),
          req.user!.id,
          now
        ).lastInsertRowid
    );

    const movType = isInternal ? 'INTERNAL_USE' : 'SALE';

    for (const l of allocatedLines) {
      db.prepare(
        `INSERT INTO sale_items (
           invoice_id, medicine_id, medicine_name_snapshot, company_name_snapshot,
           batch_id, batch_no_snapshot, expiry_date_snapshot, sell_unit, qty_input, qty_base,
           unit_sale_price, sale_price_base, cost_price_base, line_total, line_cost, line_profit
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        invId,
        l.medicineId,
        l.medName,
        l.companyName,
        l.batchId,
        l.batchNo,
        l.expiryDate,
        l.sellUnit,
        l.qtyInput,
        l.qtyBase,
        l.unitSalePrice,
        l.salePriceBase,
        l.costPriceBase,
        l.lineTotal,
        l.lineCost,
        l.lineProfit
      );

      db.prepare(
        `INSERT INTO stock_movements (
           branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
           unit_cost_base, ref_type, ref_id, reason, created_by, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'INVOICE', ?, ?, ?, ?)`
      ).run(
        bId,
        l.medicineId,
        l.batchId,
        movType,
        -l.qtyBase,
        l.balanceAfterBase,
        l.costPriceBase,
        invoiceNo,
        isInternal ? `Clinic internal use (${notes || 'OPD/Maternity'})` : `POS Sale to ${resolvedCustName}`,
        req.user!.id,
        now
      );
    }

    if (!isInternal && paid > 0) {
      db.prepare(
        `INSERT INTO payments (branch_id, invoice_id, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'IN', ?, ?, ?, ?)`
      ).run(bId, invId, resolvedPatientId, paid, String(paymentMethod || 'CASH'), today, `Sale ${invoiceNo}`, req.user!.id, now);
    }

    if (!isInternal && due > 0 && resolvedPatientId) {
      db.prepare('UPDATE patients SET balance_due = balance_due + ?, updated_at = ? WHERE id = ?').run(
        due,
        now,
        resolvedPatientId
      );
    }

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: isInternal ? 'INTERNAL_USE_ENTRY' : 'SALE_CREATE',
      entityType: 'INVOICE',
      entityId: invId,
      summary: isInternal
        ? `Clinic Internal Use ${invoiceNo}: ${allocatedLines.length} batch line(s)`
        : `Completed Sale ${invoiceNo} (${resolvedCustName}): Net Rs. ${netTotal}, Paid Rs. ${paid}, Due Rs. ${due}`,
      after: {
        invoiceNo,
        saleType: isInternal ? 'INTERNAL_USE' : 'RETAIL',
        netTotal,
        paid,
        due,
        paymentStatus,
        batchesUsed: allocatedLines.map((l) => ({ med: l.medName, batch: l.batchNo, qtyBase: l.qtyBase })),
      },
      ipAddress: getClientIp(req),
    });

    const resp: Record<string, any> = {
      id: invId,
      invoiceNo,
      saleDate: today,
      saleType: isInternal ? 'INTERNAL_USE' : 'RETAIL',
      customerName: resolvedCustName,
      customerPhone: resolvedCustPhone,
      subtotal,
      discountPct: effectiveDiscPct,
      discountAmount: computedDiscAmt,
      netTotal,
      paidAmount: paid,
      dueAmount: due,
      paymentStatus,
      paymentMethod: isInternal ? 'INTERNAL' : String(paymentMethod || 'CASH'),
      createdAt: now,
      staffName: req.user!.fullName,
      items: allocatedLines.map((l) => ({
        medicineId: l.medicineId,
        medicineName: l.medName,
        companyName: l.companyName,
        batchId: l.batchId,
        batchNo: l.batchNo,
        expiryDate: l.expiryDate,
        sellUnit: l.sellUnit,
        qtyInput: l.qtyInput,
        qtyBase: l.qtyBase,
        unitSalePrice: l.unitSalePrice,
        lineTotal: l.lineTotal,
      })),
    };
    if (req.user!.role === 'OWNER') {
      resp.totalCost = totalCost;
      resp.totalProfit = totalProfit;
    }
    return resp;
  });

  res.status(201).json(out);
});

// ============================================================
// SEPARATE SECTION: "Today's Sold Medicines" (Auto-updated live after every sale!)
// Supports ?date=YYYY-MM-DD for previous date sales records
// ============================================================
salesRouter.get('/sales/today-sold', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const targetDate = String(req.query.date ?? '').trim() || getPktToday();
  const q = String(req.query.q ?? '').trim();

  const clauses = [
    'i.branch_id = ?',
    "i.module = 'PHARMACY'",
    "i.sale_type = 'RETAIL'",
    "i.payment_status != 'CANCELLED'",
    'i.sale_date = ?',
  ];
  const params: Array<string | number> = [bId, targetDate];

  if (q) {
    clauses.push('(si.medicine_name_snapshot LIKE ? OR si.company_name_snapshot LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }

  // Group by medicine snapshot so sales remain 100% preserved even when stock = 0 or medicine deactivated!
  const rows = db
    .prepare(
      `SELECT si.medicine_id,
              si.medicine_name_snapshot as medicine_name,
              si.company_name_snapshot as company_name,
              COALESCE(m.base_unit, 'Unit') as base_unit,
              COALESCE(m.strip_unit, 'Strip') as strip_unit,
              COALESCE(m.box_unit, 'Box') as box_unit,
              COALESCE(m.units_per_strip, 1) as units_per_strip,
              COALESCE(m.strips_per_box, 1) as strips_per_box,
              SUM(si.qty_base - si.returned_qty_base) as qty_sold_base,
              ROUND(AVG(si.sale_price_base), 2) as avg_sale_price_base,
              ROUND(SUM(CASE WHEN si.qty_base > 0 THEN si.line_total * (1.0 * (si.qty_base - si.returned_qty_base) / si.qty_base) ELSE 0 END), 2) as total_amount,
              COUNT(DISTINCT si.invoice_id) as invoice_count,
              GROUP_CONCAT(DISTINCT u.full_name) as sold_by_concat
       FROM sale_items si
       JOIN invoices i ON i.id = si.invoice_id
       LEFT JOIN users u ON u.id = i.created_by
       LEFT JOIN medicines m ON m.id = si.medicine_id
       WHERE ${clauses.join(' AND ')}
       GROUP BY si.medicine_id, si.medicine_name_snapshot, si.company_name_snapshot
       HAVING qty_sold_base > 0
       ORDER BY si.medicine_name_snapshot COLLATE NOCASE ASC`
    )
    .all(...params) as Array<Record<string, any>>;

  const medicines = rows.map((r) => {
    const staffArr = String(r.sold_by_concat || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      medicine_id: r.medicine_id,
      medicine_name: r.medicine_name,
      company_name: r.company_name,
      base_unit: r.base_unit,
      qty_sold_base: r.qty_sold_base,
      qty_display: formatQtyHuman(
        r.qty_sold_base,
        r.base_unit,
        r.strip_unit,
        r.box_unit,
        r.units_per_strip,
        r.strips_per_box
      ),
      sale_price_base: r.avg_sale_price_base,
      sale_price_strip: roundMoney(r.avg_sale_price_base * r.units_per_strip),
      total_amount: roundMoney(r.total_amount),
      invoice_count: r.invoice_count,
      sold_by_staff: staffArr,
      sold_by_names: staffArr.join(', '),
    };
  });

  const invTotals = db
    .prepare(
      `SELECT COUNT(*) as total_invoices,
              COALESCE(SUM(net_total), 0) as total_net_sales,
              COALESCE(SUM(discount_amount), 0) as total_discounts,
              COALESCE(SUM(paid_amount), 0) as total_collected,
              COALESCE(SUM(due_amount), 0) as total_udhaar
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL' AND payment_status != 'CANCELLED' AND sale_date = ?`
    )
    .get(bId, targetDate) as Record<string, number>;

  const totalQtySoldBase = medicines.reduce((s, m) => s + m.qty_sold_base, 0);
  const grossItemsTotal = roundMoney(medicines.reduce((s, m) => s + m.total_amount, 0));

  res.json({
    date: targetDate,
    isToday: targetDate === getPktToday(),
    medicines,
    summary: {
      distinctMedicinesSold: medicines.length,
      totalQtySoldBase,
      grossItemsTotal,
      totalDailySalesAmount: roundMoney(invTotals.total_net_sales || 0),
      totalDiscounts: roundMoney(invTotals.total_discounts || 0),
      totalCollected: roundMoney(invTotals.total_collected || 0),
      totalUdhaar: roundMoney(invTotals.total_udhaar || 0),
      totalInvoices: invTotals.total_invoices || 0,
    },
  });
});

// List Invoices (Sales history)
salesRouter.get('/sales', requireAuth, (req, res) => {
  const db = getDb();
  const { from, to, staffId, status, limit } = req.query;
  const clauses = ['i.branch_id = ?', "i.module = 'PHARMACY'"];
  const params: Array<string | number> = [req.user!.branchId];

  if (from) {
    clauses.push('i.sale_date >= ?');
    params.push(String(from));
  }
  if (to) {
    clauses.push('i.sale_date <= ?');
    params.push(String(to));
  }
  if (staffId && staffId !== 'ALL') {
    clauses.push('i.created_by = ?');
    params.push(Number(staffId));
  }
  if (status && status !== 'ALL') {
    clauses.push('i.payment_status = ?');
    params.push(String(status));
  }

  const isOwner = req.user!.role === 'OWNER';
  const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);

  const rows = db
    .prepare(
      `SELECT i.id, i.invoice_no, i.sale_type, i.sale_date, i.customer_name, i.customer_phone,
              i.subtotal, i.discount_pct, i.discount_amount, i.net_total,
              ${isOwner ? 'i.total_cost, i.total_profit,' : ''}
              i.paid_amount, i.due_amount, i.payment_status, i.payment_method, i.notes, i.created_at,
              u.full_name as staff_name
       FROM invoices i
       JOIN users u ON u.id = i.created_by
       WHERE ${clauses.join(' AND ')}
       ORDER BY i.id DESC
       LIMIT ?`
    )
    .all(...params, lim);

  res.json({ invoices: rows });
});

// Single Invoice Details (for Thermal 80mm / A4 print & Return dialog)
salesRouter.get('/sales/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const isOwner = req.user!.role === 'OWNER';
  const inv = db
    .prepare(
      `SELECT i.id, i.invoice_no, i.sale_type, i.sale_date, i.patient_id, i.customer_name, i.customer_phone,
              i.subtotal, i.discount_pct, i.discount_amount, i.net_total,
              ${isOwner ? 'i.total_cost, i.total_profit,' : ''}
              i.paid_amount, i.due_amount, i.payment_status, i.payment_method, i.notes, i.created_at,
              u.full_name as staff_name
       FROM invoices i JOIN users u ON u.id = i.created_by
       WHERE i.id = ? AND i.branch_id = ?`
    )
    .get(id, req.user!.branchId);

  if (!inv) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }

  const items = db
    .prepare(
      `SELECT id, medicine_id, medicine_name_snapshot as medicine_name, company_name_snapshot as company_name,
              batch_id, batch_no_snapshot as batch_no, expiry_date_snapshot as expiry_date,
              sell_unit, qty_input, qty_base, unit_sale_price, sale_price_base,
              ${isOwner ? 'cost_price_base, line_cost, line_profit,' : ''}
              line_total, returned_qty_base
       FROM sale_items WHERE invoice_id = ? ORDER BY id ASC`
    )
    .all(id);

  res.json({ invoice: inv, items });
});

// Dual Server-Generated PDF Invoice: Thermal 80mm OR Professional A4 (Video 1 promise!)
salesRouter.get('/sales/:id/pdf', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const format = String(req.query.format ?? 'thermal').toLowerCase() === 'a4' ? 'a4' : 'thermal';
  const db = getDb();

  const inv = db
    .prepare(
      `SELECT i.*, u.full_name as staff_name
       FROM invoices i JOIN users u ON u.id = i.created_by
       WHERE i.id = ? AND i.branch_id = ?`
    )
    .get(id, req.user!.branchId) as Record<string, any> | undefined;

  if (!inv) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }

  const items = db
    .prepare('SELECT * FROM sale_items WHERE invoice_id = ? ORDER BY id ASC')
    .all(id) as Array<Record<string, any>>;

  const clinicName = getSetting('clinic_name', 'Manzar General Clinic & Maternity Home', req.user!.branchId);
  const clinicAddr = getSetting('clinic_address', 'Ahmedpur Sial', req.user!.branchId);
  const clinicPhone = getSetting('clinic_phone', '', req.user!.branchId);
  const licenseNo = getSetting('pharmacy_license_no', '', req.user!.branchId);
  const footer = getSetting('receipt_footer', 'Thank you for visiting!', req.user!.branchId);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${inv.invoice_no}-${format}.pdf"`);

  if (format === 'thermal') {
    // 80mm thermal paper ≈ 226pt wide
    const estHeight = Math.max(320, 220 + items.length * 26);
    const doc = new PDFDocument({ size: [226, estHeight], margin: 12 });
    doc.pipe(res);

    doc.font('Helvetica-Bold').fontSize(10).text(clinicName, { align: 'center' });
    doc.font('Helvetica').fontSize(7.5).text(clinicAddr, { align: 'center' });
    if (clinicPhone || licenseNo) {
      doc.text(`Ph: ${clinicPhone}  |  Lic: ${licenseNo}`, { align: 'center' });
    }
    doc.moveDown(0.3).text('-----------------------------------------', { align: 'center' });
    doc.fontSize(8);
    doc.text(`Invoice: ${inv.invoice_no}`);
    doc.text(`Date: ${inv.created_at.replace('T', ' ').slice(0, 19)}`);
    doc.text(`Customer: ${inv.customer_name}${inv.customer_phone ? ` (${inv.customer_phone})` : ''}`);
    doc.text(`Served By: ${inv.staff_name}`);
    doc.text('-----------------------------------------', { align: 'center' });

    for (const it of items) {
      doc.font('Helvetica-Bold').fontSize(8).text(`${it.medicine_name_snapshot} [${it.batch_no_snapshot}]`);
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .text(`  ${it.qty_input} ${it.sell_unit} x Rs.${it.unit_sale_price}   =   Rs.${it.line_total}`, {
          align: 'right',
        });
    }

    doc.text('-----------------------------------------', { align: 'center' });
    doc.fontSize(8).text(`Subtotal: Rs. ${inv.subtotal}`, { align: 'right' });
    if (inv.discount_amount > 0) {
      doc.text(`Discount (${inv.discount_pct}%): -Rs. ${inv.discount_amount}`, { align: 'right' });
    }
    doc.font('Helvetica-Bold').fontSize(9.5).text(`NET TOTAL: Rs. ${inv.net_total}`, { align: 'right' });
    doc.font('Helvetica').fontSize(8).text(`Paid (${inv.payment_method}): Rs. ${inv.paid_amount}`, { align: 'right' });
    if (inv.due_amount > 0) {
      doc.font('Helvetica-Bold').text(`BALANCE DUE (UDHAAR): Rs. ${inv.due_amount}`, { align: 'right' });
    }
    doc.moveDown(0.6).font('Helvetica').fontSize(7).text(footer, { align: 'center' });
    doc.end();
  } else {
    // Professional A4 Invoice
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    doc.pipe(res);

    doc.font('Helvetica-Bold').fontSize(18).text(clinicName);
    doc.font('Helvetica').fontSize(10).text(`${clinicAddr}  |  Phone: ${clinicPhone}  |  License: ${licenseNo}`);
    doc.moveDown(0.5);
    doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.7);

    doc.font('Helvetica-Bold').fontSize(13).text(`PHARMACY INVOICE — ${inv.invoice_no}`);
    doc.font('Helvetica').fontSize(10);
    doc.text(`Date & Time: ${inv.created_at.replace('T', ' ').slice(0, 19)} (PKT)`);
    doc.text(`Customer: ${inv.customer_name}   Phone: ${inv.customer_phone || 'N/A'}`);
    doc.text(`Cashier / Staff: ${inv.staff_name}   Payment Status: ${inv.payment_status} (${inv.payment_method})`);
    doc.moveDown(0.8);

    // Table header
    const yStart = doc.y;
    doc.font('Helvetica-Bold').fontSize(9.5);
    doc.text('#', 40, yStart, { width: 25 });
    doc.text('Medicine', 68, yStart, { width: 175 });
    doc.text('Batch / Exp', 245, yStart, { width: 105 });
    doc.text('Qty', 352, yStart, { width: 65 });
    doc.text('Rate', 420, yStart, { width: 60, align: 'right' });
    doc.text('Total', 485, yStart, { width: 70, align: 'right' });
    doc.moveDown(0.3);
    doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.4);

    doc.font('Helvetica').fontSize(9.5);
    items.forEach((it, idx) => {
      const y = doc.y;
      doc.text(String(idx + 1), 40, y, { width: 25 });
      doc.text(`${it.medicine_name_snapshot}`, 68, y, { width: 175 });
      doc.text(`${it.batch_no_snapshot} (${it.expiry_date_snapshot})`, 245, y, { width: 105 });
      doc.text(`${it.qty_input} ${it.sell_unit}`, 352, y, { width: 65 });
      doc.text(`Rs.${it.unit_sale_price}`, 420, y, { width: 60, align: 'right' });
      doc.text(`Rs.${it.line_total}`, 485, y, { width: 70, align: 'right' });
      doc.moveDown(0.5);
    });

    doc.moveDown(0.4);
    doc.moveTo(330, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.5);

    doc.font('Helvetica').fontSize(10).text(`Subtotal: Rs. ${inv.subtotal}`, { align: 'right' });
    if (inv.discount_amount > 0) {
      doc.text(`Discount (${inv.discount_pct}%): -Rs. ${inv.discount_amount}`, { align: 'right' });
    }
    doc.font('Helvetica-Bold').fontSize(12).text(`Net Payable: Rs. ${inv.net_total}`, { align: 'right' });
    doc.font('Helvetica').fontSize(10).text(`Amount Paid: Rs. ${inv.paid_amount}`, { align: 'right' });
    if (inv.due_amount > 0) {
      doc.font('Helvetica-Bold').text(`Balance Due (Udhaar): Rs. ${inv.due_amount}`, { align: 'right' });
    }

    doc.moveDown(2).font('Helvetica-Oblique').fontSize(9).text(footer, { align: 'center' });
    doc.end();
  }
});

// ============================================================
// Rush-Hour Hold / Resume Bills (BA-6 / TC-PH-039)
// ============================================================
salesRouter.get('/held-bills', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT h.*, u.full_name as staff_name
       FROM held_bills h JOIN users u ON u.id = h.created_by
       WHERE h.branch_id = ?
       ORDER BY h.id DESC`
    )
    .all(req.user!.branchId);
  res.json({ heldBills: rows });
});

salesRouter.post('/held-bills', requireAuth, (req, res) => {
  const { label, customerName = '', customerPhone = '', payload } = req.body ?? {};
  if (!payload) {
    res.status(400).json({ error: 'Cart payload is required to hold a bill.' });
    return;
  }
  const db = getDb();
  const now = getPktIsoNow();
  const finalLabel = String(label || customerName || `Hold ${now.slice(11, 16)}`).trim();
  const id = Number(
    db
      .prepare(
        `INSERT INTO held_bills (branch_id, label, customer_name, customer_phone, payload_json, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user!.branchId, finalLabel, String(customerName), String(customerPhone), JSON.stringify(payload), req.user!.id, now)
      .lastInsertRowid
  );
  res.status(201).json({ id, label: finalLabel });
});

salesRouter.delete('/held-bills/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM held_bills WHERE id = ? AND branch_id = ?').run(id, req.user!.branchId);
  res.json({ ok: true });
});
