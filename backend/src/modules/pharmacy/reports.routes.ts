import { Router } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { getDb, getSetting } from '../../core/db/database.js';
import { requireAuth, requireRole, getClientIp } from '../../core/auth/security.js';
import { logAudit } from '../../core/audit/audit.service.js';
import {
  getPktIsoNow,
  getPktToday,
  getPktDateOffset,
  addDaysToYmd,
  roundMoney,
} from '../../core/utils/time.js';
import { formatQtyHuman } from './medicines.routes.js';

export const reportsRouter = Router();

function resolveDateRange(period: string, fromQ?: string, toQ?: string): { from: string; to: string; label: string } {
  const today = getPktToday();
  const p = (period || 'daily').toLowerCase();
  if (p === 'custom' && fromQ && toQ) {
    return { from: fromQ, to: toQ, label: `${fromQ} to ${toQ}` };
  }
  if (p === 'weekly') {
    return { from: getPktDateOffset(-6), to: today, label: 'Last 7 Days (Weekly)' };
  }
  if (p === 'monthly') {
    const monthStart = `${today.slice(0, 7)}-01`;
    return { from: monthStart, to: today, label: `This Month (${today.slice(0, 7)})` };
  }
  if (p === 'yearly') {
    const yearStart = `${today.slice(0, 4)}-01-01`;
    return { from: yearStart, to: today, label: `Year ${today.slice(0, 4)}` };
  }
  const single = fromQ || today;
  return { from: single, to: single, label: single === today ? `Today (${today})` : single };
}

// ============================================================
// 1. Live Owner & Pharmacy Dashboard (100% Real DB Queries — Zero Hardcoded Figures!)
// ============================================================
reportsRouter.get('/reports/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const isOwner = req.user!.role === 'OWNER' || req.user!.role === 'PARTNER';
  const today = getPktToday();
  const yesterday = getPktDateOffset(-1);
  const monthStart = `${today.slice(0, 7)}-01`;
  const nearExpiryDays = Number(getSetting('near_expiry_days', '90', bId));
  const nearExpiryCutoff = addDaysToYmd(today, nearExpiryDays);

  const todaySales = db
    .prepare(
      `SELECT COUNT(*) as invoice_count,
              COALESCE(SUM(net_total), 0) as total_sales,
              COALESCE(SUM(total_profit), 0) as total_profit,
              COALESCE(SUM(paid_amount), 0) as cash_collected,
              COALESCE(SUM(due_amount), 0) as udhaar_today
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL' AND payment_status != 'CANCELLED' AND sale_date = ?`
    )
    .get(bId, today) as Record<string, number>;

  const yesterdaySales = db
    .prepare(
      `SELECT COALESCE(SUM(net_total), 0) as total_sales
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL' AND payment_status != 'CANCELLED' AND sale_date = ?`
    )
    .get(bId, yesterday) as { total_sales: number };

  const monthlySales = db
    .prepare(
      `SELECT COUNT(*) as invoice_count,
              COALESCE(SUM(net_total), 0) as total_sales,
              COALESCE(SUM(total_profit), 0) as total_profit
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL' AND payment_status != 'CANCELLED' AND sale_date >= ? AND sale_date <= ?`
    )
    .get(bId, monthStart, today) as Record<string, number>;

  const todayPurchase = db
    .prepare(
      `SELECT COUNT(*) as count, COALESCE(SUM(net_total), 0) as total
       FROM purchases
       WHERE branch_id = ? AND purchase_date = ?`
    )
    .get(bId, today) as { count: number; total: number };

  const udhaarTotal = db
    .prepare('SELECT COALESCE(SUM(balance_due), 0) as total, COUNT(CASE WHEN balance_due > 0 THEN 1 END) as customers FROM patients WHERE branch_id = ?')
    .get(bId) as { total: number; customers: number };

  const pendingApprovals = db
    .prepare("SELECT COUNT(*) as c FROM approval_requests WHERE branch_id = ? AND status = 'PENDING'")
    .get(bId) as { c: number };

  // Stock alerts computed live from batches + medicines
  const medStats = db
    .prepare(
      `SELECT m.id, m.name, m.min_stock_level, m.base_unit,
              COALESCE(SUM(CASE WHEN b.expiry_date > ? THEN b.qty_base ELSE 0 END), 0) as usable_qty,
              COALESCE(SUM(CASE WHEN b.expiry_date <= ? AND b.qty_base > 0 THEN b.qty_base ELSE 0 END), 0) as expired_qty,
              MIN(CASE WHEN b.expiry_date > ? AND b.qty_base > 0 THEN b.expiry_date END) as next_expiry
       FROM medicines m
       LEFT JOIN batches b ON b.medicine_id = m.id AND b.is_active = 1
       WHERE m.branch_id = ? AND m.is_active = 1
       GROUP BY m.id`
    )
    .all(today, today, today, bId) as Array<Record<string, any>>;

  const lowStockList = medStats.filter((m) => m.usable_qty > 0 && m.usable_qty <= m.min_stock_level);
  const outOfStockList = medStats.filter((m) => m.usable_qty <= 0);
  const nearExpiryList = medStats.filter((m) => m.next_expiry && m.next_expiry <= nearExpiryCutoff);
  const expiredList = medStats.filter((m) => m.expired_qty > 0);

  // 7-day real sales trend
  const trend: Array<{ date: string; label: string; sales: number; profit?: number; invoices: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = getPktDateOffset(-i);
    const r = db
      .prepare(
        `SELECT COUNT(*) as invoices, COALESCE(SUM(net_total), 0) as sales, COALESCE(SUM(total_profit), 0) as profit
         FROM invoices
         WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL' AND payment_status != 'CANCELLED' AND sale_date = ?`
      )
      .get(bId, d) as { invoices: number; sales: number; profit: number };
    const pt: { date: string; label: string; sales: number; profit?: number; invoices: number } = {
      date: d,
      label: d.slice(5),
      sales: roundMoney(r.sales),
      invoices: r.invoices,
    };
    if (isOwner) pt.profit = roundMoney(r.profit);
    trend.push(pt);
  }

  // Top Selling Medicines (Last 7 days)
  const weekStart = getPktDateOffset(-6);
  const topMedicines = db
    .prepare(
      `SELECT si.medicine_id, si.medicine_name_snapshot as medicine_name,
              si.company_name_snapshot as company_name,
              SUM(si.qty_base - si.returned_qty_base) as qty_sold_base,
              ROUND(SUM(si.line_total), 2) as revenue
       FROM sale_items si
       JOIN invoices i ON i.id = si.invoice_id
       WHERE i.branch_id = ? AND i.module = 'PHARMACY' AND i.sale_type = 'RETAIL'
         AND i.payment_status != 'CANCELLED' AND i.sale_date >= ? AND i.sale_date <= ?
       GROUP BY si.medicine_id, si.medicine_name_snapshot
       HAVING qty_sold_base > 0
       ORDER BY revenue DESC
       LIMIT 6`
    )
    .all(bId, weekStart, today);

  // Owner Daily Staff Activity Summary (Client Video 2 — sales count, purchase count, new medicines added per staff today!)
  const staffSummary = db
    .prepare(
      `SELECT u.id, u.full_name, u.role, u.username,
              (SELECT COUNT(*) FROM invoices i WHERE i.created_by = u.id AND i.sale_date = ? AND i.sale_type = 'RETAIL' AND i.payment_status != 'CANCELLED') as sales_count,
              (SELECT COALESCE(SUM(i.net_total), 0) FROM invoices i WHERE i.created_by = u.id AND i.sale_date = ? AND i.sale_type = 'RETAIL' AND i.payment_status != 'CANCELLED') as sales_amount,
              (SELECT COUNT(*) FROM purchases p WHERE p.created_by = u.id AND p.purchase_date = ?) as purchase_entries_count,
              (SELECT COUNT(*) FROM medicines m WHERE m.created_by = u.id AND substr(m.created_at, 1, 10) = ?) as new_medicines_count,
              (SELECT COUNT(*) FROM audit_logs a WHERE a.user_id = u.id AND substr(a.created_at, 1, 10) = ?) as total_activities_today
       FROM users u
       WHERE u.branch_id = ? AND u.is_active = 1
       ORDER BY u.id ASC`
    )
    .all(today, today, today, today, today, bId);

  const kpis: Record<string, any> = {
    today,
    todaySales: roundMoney(todaySales.total_sales),
    yesterdaySales: roundMoney(yesterdaySales.total_sales),
    todayInvoices: todaySales.invoice_count,
    todayCashCollected: roundMoney(todaySales.cash_collected),
    todayUdhaar: roundMoney(todaySales.udhaar_today),
    monthlySales: roundMoney(monthlySales.total_sales),
    monthlyInvoices: monthlySales.invoice_count,
    todayPurchase: roundMoney(todayPurchase.total),
    todayPurchaseCount: todayPurchase.count,
    totalUdhaarReceivable: roundMoney(udhaarTotal.total),
    udhaarCustomersCount: udhaarTotal.customers,
    pendingApprovalsCount: pendingApprovals.c,
    lowStockCount: lowStockList.length,
    outOfStockCount: outOfStockList.length,
    nearExpiryCount: nearExpiryList.length,
    expiredCount: expiredList.length,
    totalActiveMedicines: medStats.length,
  };

  if (isOwner) {
    kpis.todayProfit = roundMoney(todaySales.total_profit);
    kpis.monthlyProfit = roundMoney(monthlySales.total_profit);
  }

  res.json({
    kpis,
    trend,
    topMedicines,
    alerts: {
      lowStock: lowStockList.slice(0, 6),
      outOfStock: outOfStockList.slice(0, 6),
      nearExpiry: nearExpiryList.slice(0, 6),
      expired: expiredList.slice(0, 6),
    },
    staffSummary: isOwner ? staffSummary : [],
  });
});

// ============================================================
// 2. Date-Range Sales Reports (Daily / Weekly / Monthly / Yearly / Custom)
//    + Medicine-wise History + Staff-wise Breakdown + True Profit (Owner Only!)
// ============================================================
reportsRouter.get('/reports/sales', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const isOwner = req.user!.role === 'OWNER' || req.user!.role === 'PARTNER';
  const period = String(req.query.period ?? 'daily');
  const range = resolveDateRange(period, req.query.from as string, req.query.to as string);

  const totals = db
    .prepare(
      `SELECT COUNT(*) as total_invoices,
              COALESCE(SUM(subtotal), 0) as gross_sales,
              COALESCE(SUM(discount_amount), 0) as total_discounts,
              COALESCE(SUM(net_total), 0) as net_sales,
              COALESCE(SUM(total_cost), 0) as total_cost,
              COALESCE(SUM(total_profit), 0) as total_profit,
              COALESCE(SUM(paid_amount), 0) as total_collected,
              COALESCE(SUM(due_amount), 0) as total_udhaar
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL'
         AND payment_status != 'CANCELLED' AND sale_date >= ? AND sale_date <= ?`
    )
    .get(bId, range.from, range.to) as Record<string, number>;

  const medicineWise = db
    .prepare(
      `SELECT si.medicine_id,
              si.medicine_name_snapshot as medicine_name,
              si.company_name_snapshot as company_name,
              SUM(si.qty_base - si.returned_qty_base) as qty_sold_base,
              ROUND(AVG(si.sale_price_base), 2) as avg_sale_price_base,
              ROUND(SUM(CASE WHEN si.qty_base > 0 THEN si.line_total * (1.0 * (si.qty_base - si.returned_qty_base) / si.qty_base) ELSE 0 END), 2) as total_sales
              ${isOwner ? ', ROUND(SUM(CASE WHEN si.qty_base > 0 THEN si.line_cost * (1.0 * (si.qty_base - si.returned_qty_base) / si.qty_base) ELSE 0 END), 2) as total_cost, ROUND(SUM(CASE WHEN si.qty_base > 0 THEN si.line_profit * (1.0 * (si.qty_base - si.returned_qty_base) / si.qty_base) ELSE 0 END), 2) as total_profit' : ''},
              COUNT(DISTINCT si.invoice_id) as invoice_count
       FROM sale_items si
       JOIN invoices i ON i.id = si.invoice_id
       WHERE i.branch_id = ? AND i.module = 'PHARMACY' AND i.sale_type = 'RETAIL'
         AND i.payment_status != 'CANCELLED' AND i.sale_date >= ? AND i.sale_date <= ?
       GROUP BY si.medicine_id, si.medicine_name_snapshot, si.company_name_snapshot
       HAVING qty_sold_base > 0
       ORDER BY total_sales DESC`
    )
    .all(bId, range.from, range.to);

  const staffWise = db
    .prepare(
      `SELECT u.id as staff_id, u.full_name as staff_name, u.role,
              COUNT(i.id) as invoice_count,
              COALESCE(SUM(i.net_total), 0) as net_sales,
              COALESCE(SUM(i.paid_amount), 0) as collected,
              COALESCE(SUM(i.due_amount), 0) as udhaar
              ${isOwner ? ', COALESCE(SUM(i.total_profit), 0) as total_profit' : ''}
       FROM invoices i
       JOIN users u ON u.id = i.created_by
       WHERE i.branch_id = ? AND i.module = 'PHARMACY' AND i.sale_type = 'RETAIL'
         AND i.payment_status != 'CANCELLED' AND i.sale_date >= ? AND i.sale_date <= ?
       GROUP BY u.id
       ORDER BY net_sales DESC`
    )
    .all(bId, range.from, range.to);

  const dailyBreakdown = db
    .prepare(
      `SELECT sale_date, COUNT(*) as invoice_count,
              COALESCE(SUM(net_total), 0) as net_sales,
              COALESCE(SUM(paid_amount), 0) as collected
              ${isOwner ? ', COALESCE(SUM(total_profit), 0) as total_profit' : ''}
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL'
         AND payment_status != 'CANCELLED' AND sale_date >= ? AND sale_date <= ?
       GROUP BY sale_date
       ORDER BY sale_date DESC`
    )
    .all(bId, range.from, range.to);

  const summary: Record<string, any> = {
    totalInvoices: totals.total_invoices,
    grossSales: roundMoney(totals.gross_sales),
    totalDiscounts: roundMoney(totals.total_discounts),
    netSales: roundMoney(totals.net_sales),
    totalCollected: roundMoney(totals.total_collected),
    totalUdhaar: roundMoney(totals.total_udhaar),
  };
  if (isOwner) {
    summary.totalCost = roundMoney(totals.total_cost);
    summary.totalProfit = roundMoney(totals.total_profit);
    summary.marginPct =
      totals.net_sales > 0 ? roundMoney((totals.total_profit / totals.net_sales) * 100) : 0;
  }

  res.json({ range, summary, medicineWise, staffWise, dailyBreakdown });
});

// ============================================================
// 3. Controlled / Narcotic Drugs Register (DRAP DE-1 / R-F2)
// ============================================================
reportsRouter.get('/reports/controlled', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT i.sale_date, i.created_at, i.invoice_no, i.customer_name, i.customer_phone,
              si.medicine_name_snapshot as medicine_name, si.batch_no_snapshot as batch_no,
              si.qty_input, si.sell_unit, si.qty_base, u.full_name as staff_name, i.notes
       FROM sale_items si
       JOIN invoices i ON i.id = si.invoice_id
       JOIN medicines m ON m.id = si.medicine_id
       JOIN users u ON u.id = i.created_by
       WHERE i.branch_id = ? AND m.is_controlled = 1 AND i.payment_status != 'CANCELLED'
       ORDER BY i.id DESC
       LIMIT 200`
    )
    .all(req.user!.branchId);

  res.json({ records: rows });
});

// ============================================================
// 4. Daily Cash Closing (Shift / Staff Expected Cash vs Counted Cash + Owner Verification)
// ============================================================
reportsRouter.get('/reports/cash-closing', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const targetDate = String(req.query.date ?? '').trim() || getPktToday();
  const targetStaffId =
    req.user!.role === 'OWNER' && req.query.staffId ? Number(req.query.staffId) : req.user!.id;

  const sales = db
    .prepare(
      `SELECT COALESCE(SUM(net_total), 0) as total_sales,
              COALESCE(SUM(CASE WHEN payment_method = 'CASH' THEN paid_amount ELSE 0 END), 0) as cash_sales,
              COALESCE(SUM(due_amount), 0) as udhaar_sales
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL'
         AND payment_status != 'CANCELLED' AND sale_date = ? AND created_by = ?`
    )
    .get(bId, targetDate, targetStaffId) as { total_sales: number; cash_sales: number; udhaar_sales: number };

  const collections = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) as total
       FROM payments
       WHERE branch_id = ? AND invoice_id IS NULL AND direction = 'IN' AND method = 'CASH'
         AND payment_date = ? AND created_by = ?`
    )
    .get(bId, targetDate, targetStaffId) as { total: number };

  const refunds = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) as total
       FROM payments
       WHERE branch_id = ? AND direction = 'REFUND' AND method = 'CASH'
         AND payment_date = ? AND created_by = ?`
    )
    .get(bId, targetDate, targetStaffId) as { total: number };

  const expectedCash = roundMoney(sales.cash_sales + collections.total - refunds.total);

  const history = db
    .prepare(
      `SELECT dc.*, u1.full_name as staff_name, u2.full_name as verified_by_name
       FROM daily_closings dc
       JOIN users u1 ON u1.id = dc.staff_id
       LEFT JOIN users u2 ON u2.id = dc.verified_by
       WHERE dc.branch_id = ? ${req.user!.role !== 'OWNER' ? 'AND dc.staff_id = ?' : ''}
       ORDER BY dc.id DESC
       LIMIT 30`
    )
    .all(...(req.user!.role !== 'OWNER' ? [bId, req.user!.id] : [bId]));

  res.json({
    date: targetDate,
    staffId: targetStaffId,
    preview: {
      totalSales: roundMoney(sales.total_sales),
      cashSales: roundMoney(sales.cash_sales),
      udhaarSales: roundMoney(sales.udhaar_sales),
      dueCollections: roundMoney(collections.total),
      refundsTotal: roundMoney(refunds.total),
      expectedCash,
    },
    history,
  });
});

reportsRouter.post('/reports/cash-closing', requireAuth, (req, res) => {
  const { closingDate, shiftName = 'Full Day', countedCash, notes = '' } = req.body ?? {};
  const targetDate = String(closingDate || getPktToday()).trim();
  const counted = roundMoney(Number(countedCash));
  if (Number.isNaN(counted) || counted < 0) {
    res.status(400).json({ error: 'Valid countedCash amount is required.' });
    return;
  }

  const db = getDb();
  const bId = req.user!.branchId;
  const staffId = req.user!.id;

  const sales = db
    .prepare(
      `SELECT COALESCE(SUM(net_total), 0) as total_sales,
              COALESCE(SUM(CASE WHEN payment_method = 'CASH' THEN paid_amount ELSE 0 END), 0) as cash_sales,
              COALESCE(SUM(due_amount), 0) as udhaar_sales
       FROM invoices
       WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL'
         AND payment_status != 'CANCELLED' AND sale_date = ? AND created_by = ?`
    )
    .get(bId, targetDate, staffId) as { total_sales: number; cash_sales: number; udhaar_sales: number };

  const collections = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM payments
       WHERE branch_id = ? AND invoice_id IS NULL AND direction = 'IN' AND method = 'CASH' AND payment_date = ? AND created_by = ?`
    )
    .get(bId, targetDate, staffId) as { total: number };

  const refunds = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM payments
       WHERE branch_id = ? AND direction = 'REFUND' AND method = 'CASH' AND payment_date = ? AND created_by = ?`
    )
    .get(bId, targetDate, staffId) as { total: number };

  const expectedCash = roundMoney(sales.cash_sales + collections.total - refunds.total);
  const variance = roundMoney(counted - expectedCash);
  const now = getPktIsoNow();
  const isOwner = req.user!.role === 'OWNER';

  const id = Number(
    db
      .prepare(
        `INSERT INTO daily_closings (
           branch_id, closing_date, shift_name, staff_id, total_sales, cash_sales,
           udhaar_sales, due_collections, refunds_total, expected_cash, counted_cash,
           variance, notes, verified_by, verified_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        bId,
        targetDate,
        String(shiftName).trim(),
        staffId,
        roundMoney(sales.total_sales),
        roundMoney(sales.cash_sales),
        roundMoney(sales.udhaar_sales),
        roundMoney(collections.total),
        roundMoney(refunds.total),
        expectedCash,
        counted,
        variance,
        String(notes).trim(),
        isOwner ? staffId : null,
        isOwner ? now : null,
        now
      ).lastInsertRowid
  );

  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action: 'CASH_CLOSING',
    entityType: 'DAILY_CLOSING',
    entityId: id,
    summary: `Submitted cash closing (${targetDate}, ${shiftName}): Expected Rs. ${expectedCash}, Counted Rs. ${counted}, Variance Rs. ${variance}`,
    after: { expectedCash, countedCash: counted, variance },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({ id, expectedCash, countedCash: counted, variance });
});

reportsRouter.patch('/reports/cash-closing/:id/verify', requireAuth, requireRole('OWNER'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const now = getPktIsoNow();
  const info = db
    .prepare('UPDATE daily_closings SET verified_by = ?, verified_at = ? WHERE id = ? AND branch_id = ?')
    .run(req.user!.id, now, id, req.user!.branchId);

  if (!info.changes) {
    res.status(404).json({ error: 'Cash closing record not found.' });
    return;
  }

  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action: 'CASH_CLOSING_VERIFY',
    entityType: 'DAILY_CLOSING',
    entityId: id,
    summary: `Owner verified daily cash closing #${id}`,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

// ============================================================
// 5. Real Server-Generated Excel (.xlsx) Export (TC-PH-029)
// ============================================================
reportsRouter.get('/reports/export/excel', requireAuth, async (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const isOwner = req.user!.role === 'OWNER';
  const type = String(req.query.type ?? 'sales').toLowerCase();
  const period = String(req.query.period ?? 'daily');
  const range = resolveDateRange(period, req.query.from as string, req.query.to as string);
  const targetDate = String(req.query.date ?? getPktToday());
  const clinicName = getSetting('clinic_name', 'Manzar General Clinic & Maternity Home', bId);

  const wb = new ExcelJS.Workbook();
  wb.creator = clinicName;
  wb.created = new Date();

  let filename = `manzar-${type}-${getPktToday()}.xlsx`;

  if (type === 'stock') {
    const ws = wb.addWorksheet('Available Medicine Stock A-Z');
    ws.addRow([clinicName, '', '', '', '', '', '', 'Generated:', getPktIsoNow()]);
    ws.addRow([]);
    const headers = [
      'Medicine Name (A-Z)',
      'Generic / Formula',
      'Company',
      'Category',
      'Rack',
      'Available Qty (Base)',
      'Readable Stock',
      'Sale Price (Base)',
      ...(isOwner ? ['Purchase Price (Base)'] : []),
      'Next Expiry',
      'Min Stock Level',
      'Status',
    ];
    const hRow = ws.addRow(headers);
    hRow.font = { bold: true };

    const today = getPktToday();
    const meds = db
      .prepare(
        `SELECT m.*, c.name as company_name,
                COALESCE(SUM(CASE WHEN b.expiry_date > ? THEN b.qty_base ELSE 0 END), 0) as qty_base,
                MIN(CASE WHEN b.expiry_date > ? AND b.qty_base > 0 THEN b.expiry_date END) as next_expiry,
                (SELECT sale_price_base FROM batches b2 WHERE b2.medicine_id = m.id AND b2.expiry_date > ? AND b2.qty_base > 0 ORDER BY b2.expiry_date ASC LIMIT 1) as sale_price_base,
                (SELECT purchase_price_base FROM batches b2 WHERE b2.medicine_id = m.id AND b2.expiry_date > ? AND b2.qty_base > 0 ORDER BY b2.expiry_date ASC LIMIT 1) as purchase_price_base
         FROM medicines m
         JOIN companies c ON c.id = m.company_id
         LEFT JOIN batches b ON b.medicine_id = m.id AND b.is_active = 1
         WHERE m.branch_id = ? AND m.is_active = 1
         GROUP BY m.id
         ORDER BY m.name COLLATE NOCASE ASC`
      )
      .all(today, today, today, today, bId) as Array<Record<string, any>>;

    for (const m of meds) {
      const status =
        m.qty_base <= 0 ? 'OUT OF STOCK' : m.qty_base <= m.min_stock_level ? 'LOW STOCK' : 'IN STOCK';
      ws.addRow([
        m.name,
        m.generic_name,
        m.company_name,
        m.category,
        m.rack_no,
        m.qty_base,
        formatQtyHuman(m.qty_base, m.base_unit, m.strip_unit, m.box_unit, m.units_per_strip, m.strips_per_box),
        m.sale_price_base ?? 0,
        ...(isOwner ? [m.purchase_price_base ?? 0] : []),
        m.next_expiry || 'N/A',
        m.min_stock_level,
        status,
      ]);
    }
    ws.columns.forEach((col) => {
      col.width = 20;
    });
  } else if (type === 'today-sold') {
    filename = `manzar-sold-medicines-${targetDate}.xlsx`;
    const ws = wb.addWorksheet("Today's Sold Medicines");
    ws.addRow([clinicName, `Sold Medicines Report — Date: ${targetDate}`]);
    ws.addRow([]);
    const hRow = ws.addRow(['Medicine Name', 'Company', 'Qty Sold (Base)', 'Avg Sale Price (Base)', 'Total Amount (Rs.)', 'Invoices']);
    hRow.font = { bold: true };

    const rows = db
      .prepare(
        `SELECT si.medicine_name_snapshot as name, si.company_name_snapshot as company,
                SUM(si.qty_base - si.returned_qty_base) as qty,
                ROUND(AVG(si.sale_price_base), 2) as price,
                ROUND(SUM(CASE WHEN si.qty_base > 0 THEN si.line_total * (1.0 * (si.qty_base - si.returned_qty_base) / si.qty_base) ELSE 0 END), 2) as total,
                COUNT(DISTINCT si.invoice_id) as invs
         FROM sale_items si JOIN invoices i ON i.id = si.invoice_id
         WHERE i.branch_id = ? AND i.module = 'PHARMACY' AND i.sale_type = 'RETAIL'
           AND i.payment_status != 'CANCELLED' AND i.sale_date = ?
         GROUP BY si.medicine_id, si.medicine_name_snapshot
         HAVING qty > 0
         ORDER BY si.medicine_name_snapshot COLLATE NOCASE ASC`
      )
      .all(bId, targetDate) as Array<Record<string, any>>;

    let grandQty = 0;
    let grandTotal = 0;
    for (const r of rows) {
      grandQty += r.qty;
      grandTotal = roundMoney(grandTotal + r.total);
      ws.addRow([r.name, r.company, r.qty, r.price, r.total, r.invs]);
    }
    const totRow = ws.addRow(['TOTAL', '', grandQty, '', grandTotal, '']);
    totRow.font = { bold: true };
    ws.columns.forEach((c) => {
      c.width = 22;
    });
  } else {
    // Sales Report (Date Range)
    filename = `manzar-sales-report-${range.from}-to-${range.to}.xlsx`;
    const ws = wb.addWorksheet('Sales Report');
    ws.addRow([clinicName, `Sales Report: ${range.label}`]);
    ws.addRow([]);
    const headers = [
      'Invoice #',
      'Date',
      'Customer',
      'Staff',
      'Payment Status',
      'Method',
      'Subtotal',
      'Discount',
      'Net Total',
      'Paid',
      'Udhaar Due',
      ...(isOwner ? ['Cost', 'Profit'] : []),
    ];
    const hRow = ws.addRow(headers);
    hRow.font = { bold: true };

    const invs = db
      .prepare(
        `SELECT i.*, u.full_name as staff_name
         FROM invoices i JOIN users u ON u.id = i.created_by
         WHERE i.branch_id = ? AND i.module = 'PHARMACY' AND i.sale_type = 'RETAIL'
           AND i.payment_status != 'CANCELLED' AND i.sale_date >= ? AND i.sale_date <= ?
         ORDER BY i.id DESC`
      )
      .all(bId, range.from, range.to) as Array<Record<string, any>>;

    for (const i of invs) {
      ws.addRow([
        i.invoice_no,
        i.sale_date,
        i.customer_name,
        i.staff_name,
        i.payment_status,
        i.payment_method,
        i.subtotal,
        i.discount_amount,
        i.net_total,
        i.paid_amount,
        i.due_amount,
        ...(isOwner ? [i.total_cost, i.total_profit] : []),
      ]);
    }
    ws.columns.forEach((c) => {
      c.width = 18;
    });
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  await wb.xlsx.write(res);
  res.end();
});

// ============================================================
// 6. Real Server-Generated PDF Report Export (TC-PH-030)
// ============================================================
reportsRouter.get('/reports/export/pdf', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const isOwner = req.user!.role === 'OWNER';
  const type = String(req.query.type ?? 'sales').toLowerCase();
  const period = String(req.query.period ?? 'daily');
  const range = resolveDateRange(period, req.query.from as string, req.query.to as string);
  const targetDate = String(req.query.date ?? getPktToday());

  const clinicName = getSetting('clinic_name', 'Manzar General Clinic & Maternity Home', bId);
  const clinicAddr = getSetting('clinic_address', 'Ahmedpur Sial', bId);
  const licenseNo = getSetting('pharmacy_license_no', '', bId);

  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="manzar-${type}-report-${getPktToday()}.pdf"`);
  doc.pipe(res);

  doc.font('Helvetica-Bold').fontSize(16).text(clinicName);
  doc.font('Helvetica').fontSize(9.5).text(`${clinicAddr}  |  Pharmacy License: ${licenseNo}`);
  doc.fontSize(9).text(`Generated By: ${req.user!.fullName}  |  Timestamp: ${getPktIsoNow()}`);
  doc.moveDown(0.5).moveTo(40, doc.y).lineTo(555, doc.y).stroke().moveDown(0.6);

  if (type === 'today-sold') {
    doc.font('Helvetica-Bold').fontSize(13).text(`TODAY'S SOLD MEDICINES — ${targetDate}`).moveDown(0.5);
    const rows = db
      .prepare(
        `SELECT si.medicine_name_snapshot as name, si.company_name_snapshot as company,
                SUM(si.qty_base - si.returned_qty_base) as qty,
                ROUND(AVG(si.sale_price_base), 2) as price,
                ROUND(SUM(CASE WHEN si.qty_base > 0 THEN si.line_total * (1.0 * (si.qty_base - si.returned_qty_base) / si.qty_base) ELSE 0 END), 2) as total
         FROM sale_items si JOIN invoices i ON i.id = si.invoice_id
         WHERE i.branch_id = ? AND i.module = 'PHARMACY' AND i.sale_type = 'RETAIL'
           AND i.payment_status != 'CANCELLED' AND i.sale_date = ?
         GROUP BY si.medicine_id, si.medicine_name_snapshot
         HAVING qty > 0
         ORDER BY si.medicine_name_snapshot COLLATE NOCASE ASC`
      )
      .all(bId, targetDate) as Array<Record<string, any>>;

    let grandQty = 0;
    let grandTotal = 0;
    doc.font('Helvetica-Bold').fontSize(9.5).text('Medicine                     Company                Qty(Base)    Avg Rate    Total(Rs.)');
    doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke().moveDown(0.3);
    doc.font('Helvetica').fontSize(9);
    for (const r of rows) {
      grandQty += r.qty;
      grandTotal = roundMoney(grandTotal + r.total);
      const y = doc.y;
      doc.text(String(r.name).slice(0, 28), 40, y, { width: 170 });
      doc.text(String(r.company).slice(0, 20), 215, y, { width: 115 });
      doc.text(String(r.qty), 335, y, { width: 65, align: 'right' });
      doc.text(`Rs.${r.price}`, 405, y, { width: 65, align: 'right' });
      doc.text(`Rs.${r.total}`, 475, y, { width: 80, align: 'right' });
      doc.moveDown(0.45);
    }
    doc.moveDown(0.4).moveTo(40, doc.y).lineTo(555, doc.y).stroke().moveDown(0.4);
    doc.font('Helvetica-Bold').fontSize(11).text(`Total Qty Sold: ${grandQty} base units   |   Total Daily Sales: Rs. ${grandTotal}`, { align: 'right' });
  } else if (type === 'stock') {
    doc.font('Helvetica-Bold').fontSize(13).text(`AVAILABLE MEDICINE STOCK (A-Z) — ${getPktToday()}`).moveDown(0.5);
    const today = getPktToday();
    const meds = db
      .prepare(
        `SELECT m.name, c.name as company, m.rack_no, m.min_stock_level,
                COALESCE(SUM(CASE WHEN b.expiry_date > ? THEN b.qty_base ELSE 0 END), 0) as qty,
                MIN(CASE WHEN b.expiry_date > ? AND b.qty_base > 0 THEN b.expiry_date END) as next_expiry
         FROM medicines m
         JOIN companies c ON c.id = m.company_id
         LEFT JOIN batches b ON b.medicine_id = m.id AND b.is_active = 1
         WHERE m.branch_id = ? AND m.is_active = 1
         GROUP BY m.id
         ORDER BY m.name COLLATE NOCASE ASC`
      )
      .all(today, today, bId) as Array<Record<string, any>>;

    doc.font('Helvetica').fontSize(9);
    for (const m of meds) {
      const st = m.qty <= 0 ? 'OUT' : m.qty <= m.min_stock_level ? 'LOW' : 'OK';
      const y = doc.y;
      doc.text(String(m.name).slice(0, 30), 40, y, { width: 185 });
      doc.text(String(m.company).slice(0, 20), 230, y, { width: 115 });
      doc.text(`Qty: ${m.qty}`, 350, y, { width: 65 });
      doc.text(`Exp: ${m.next_expiry || '-'}`, 420, y, { width: 85 });
      doc.text(st, 510, y, { width: 45, align: 'right' });
      doc.moveDown(0.45);
      if (doc.y > 760) doc.addPage();
    }
  } else {
    doc.font('Helvetica-Bold').fontSize(13).text(`PHARMACY SALES REPORT — ${range.label}`).moveDown(0.5);
    const totals = db
      .prepare(
        `SELECT COUNT(*) as cnt, COALESCE(SUM(net_total), 0) as net, COALESCE(SUM(paid_amount), 0) as paid,
                COALESCE(SUM(due_amount), 0) as due, COALESCE(SUM(total_profit), 0) as profit
         FROM invoices
         WHERE branch_id = ? AND module = 'PHARMACY' AND sale_type = 'RETAIL'
           AND payment_status != 'CANCELLED' AND sale_date >= ? AND sale_date <= ?`
      )
      .get(bId, range.from, range.to) as Record<string, number>;

    doc.font('Helvetica-Bold').fontSize(10.5);
    doc.text(
      `Invoices: ${totals.cnt}   |   Net Sales: Rs. ${roundMoney(totals.net)}   |   Collected: Rs. ${roundMoney(totals.paid)}   |   Udhaar: Rs. ${roundMoney(totals.due)}${
        isOwner ? `   |   Net Profit: Rs. ${roundMoney(totals.profit)}` : ''
      }`
    );
    doc.moveDown(0.7);

    const invs = db
      .prepare(
        `SELECT i.invoice_no, i.sale_date, i.customer_name, u.full_name as staff, i.net_total, i.payment_status
         FROM invoices i JOIN users u ON u.id = i.created_by
         WHERE i.branch_id = ? AND i.module = 'PHARMACY' AND i.sale_type = 'RETAIL'
           AND i.payment_status != 'CANCELLED' AND i.sale_date >= ? AND i.sale_date <= ?
         ORDER BY i.id DESC LIMIT 120`
      )
      .all(bId, range.from, range.to) as Array<Record<string, any>>;

    doc.font('Helvetica').fontSize(9);
    for (const i of invs) {
      const y = doc.y;
      doc.text(i.invoice_no, 40, y, { width: 95 });
      doc.text(i.sale_date, 140, y, { width: 65 });
      doc.text(String(i.customer_name).slice(0, 22), 210, y, { width: 125 });
      doc.text(String(i.staff).slice(0, 18), 340, y, { width: 100 });
      doc.text(i.payment_status, 445, y, { width: 45 });
      doc.text(`Rs.${i.net_total}`, 495, y, { width: 60, align: 'right' });
      doc.moveDown(0.45);
      if (doc.y > 760) doc.addPage();
    }
  }

  doc.end();
});
