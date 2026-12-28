import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { getDb, withTransaction, getSetting } from '../../core/db/database.js';
import { requireAuth, requireRole, getClientIp } from '../../core/auth/security.js';
import { logAudit } from '../../core/audit/audit.service.js';
import {
  getPktIsoNow,
  getPktToday,
  addDaysToYmd,
  normalizeMedicineKey,
  roundMoney,
} from '../../core/utils/time.js';

export const medicinesRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

export function formatQtyHuman(
  qtyBase: number,
  baseUnit: string,
  stripUnit: string,
  boxUnit: string,
  ups: number,
  spb: number
): string {
  if (qtyBase <= 0) return `0 ${baseUnit}`;
  const upb = Math.max(1, ups * spb);
  if (ups <= 1 && spb <= 1) return `${qtyBase} ${baseUnit}`;
  if (ups <= 1) {
    const boxes = Math.floor(qtyBase / spb);
    const rem = qtyBase % spb;
    if (boxes > 0 && rem > 0) return `${boxes} ${boxUnit}, ${rem} ${baseUnit}`;
    if (boxes > 0) return `${boxes} ${boxUnit} (${qtyBase} ${baseUnit})`;
    return `${qtyBase} ${baseUnit}`;
  }
  const boxes = Math.floor(qtyBase / upb);
  const remAfterBox = qtyBase % upb;
  const strips = Math.floor(remAfterBox / ups);
  const base = remAfterBox % ups;
  const parts: string[] = [];
  if (boxes > 0) parts.push(`${boxes} ${boxUnit}`);
  if (strips > 0) parts.push(`${strips} ${stripUnit}`);
  if (base > 0) parts.push(`${base} ${baseUnit}`);
  return parts.join(', ') || `${qtyBase} ${baseUnit}`;
}

// ============================================================
// Companies (Manufacturers)
// ============================================================
medicinesRouter.get('/companies', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, name, short_code FROM companies WHERE branch_id = ? AND is_active = 1 ORDER BY name COLLATE NOCASE ASC')
    .all(req.user!.branchId);
  res.json({ companies: rows });
});

medicinesRouter.post('/companies', requireAuth, (req, res) => {
  const { name, shortCode = '' } = req.body ?? {};
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: 'Company name is required.' });
    return;
  }
  const db = getDb();
  const cleanName = String(name).trim();
  const existing = db
    .prepare('SELECT id, name FROM companies WHERE branch_id = ? AND name = ? COLLATE NOCASE')
    .get(req.user!.branchId, cleanName);
  if (existing) {
    res.status(409).json({ error: `Company "${cleanName}" already exists.` });
    return;
  }
  const id = Number(
    db
      .prepare('INSERT INTO companies (branch_id, name, short_code) VALUES (?, ?, ?)')
      .run(req.user!.branchId, cleanName, String(shortCode).trim().toUpperCase()).lastInsertRowid
  );
  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action: 'COMPANY_CREATE',
    entityType: 'COMPANY',
    entityId: id,
    summary: `Added manufacturer company "${cleanName}"`,
    after: { name: cleanName, shortCode },
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ id, name: cleanName, short_code: String(shortCode).trim().toUpperCase() });
});

// ============================================================
// Available Medicine Stock List (Strict A–Z Default!)
// ============================================================
medicinesRouter.get('/medicines', requireAuth, (req, res) => {
  const db = getDb();
  const bId = req.user!.branchId;
  const canSeeCost = req.user!.role === 'OWNER' || req.user!.role === 'PARTNER' || req.user!.role === 'PURCHASE_STAFF';
  const q = String(req.query.q ?? '').trim();
  const filter = String(req.query.filter ?? 'ALL').toUpperCase();
  const sort = String(req.query.sort ?? 'NAME_AZ').toUpperCase();
  const includeInactive = req.query.includeInactive === '1' && req.user!.role === 'OWNER';

  const today = getPktToday();
  const nearExpiryDays = Number(getSetting('near_expiry_days', '90', bId));
  const nearExpiryCutoff = addDaysToYmd(today, nearExpiryDays);

  const clauses = ['m.branch_id = ?'];
  const params: Array<string | number> = [bId];
  const isDeletedTab = filter === 'DELETED';
  if (isDeletedTab) {
    clauses.push('m.is_active = 0 AND m.merged_into_id IS NULL');
  } else if (!includeInactive) {
    clauses.push('m.is_active = 1');
  }
  if (q) {
    clauses.push('(m.name LIKE ? OR m.generic_name LIKE ? OR c.name LIKE ? OR m.rack_no LIKE ? OR m.barcode LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const deletedCountRow = db
    .prepare('SELECT COUNT(*) as c FROM medicines WHERE branch_id = ? AND is_active = 0 AND merged_into_id IS NULL')
    .get(bId) as { c: number };

  const meds = db
    .prepare(
      `SELECT m.*, c.name as company_name, c.short_code as company_code, u.full_name as entered_by_name
       FROM medicines m
       JOIN companies c ON c.id = m.company_id
       LEFT JOIN users u ON u.id = m.created_by
       WHERE ${clauses.join(' AND ')}
       ORDER BY m.name COLLATE NOCASE ASC`
    )
    .all(...params) as Array<Record<string, any>>;

  const allBatches = db
    .prepare(
      `SELECT b.*, s.name as supplier_name, u.full_name as entered_by_name
       FROM batches b
       LEFT JOIN suppliers s ON s.id = b.supplier_id
       LEFT JOIN users u ON u.id = b.created_by
       WHERE b.branch_id = ? AND b.is_active = 1
       ORDER BY b.expiry_date ASC, b.id ASC`
    )
    .all(bId) as Array<Record<string, any>>;

  const batchesByMed = new Map<number, Array<Record<string, any>>>();
  for (const b of allBatches) {
    const isExpired = b.expiry_date <= today;
    const isNearExpiry = !isExpired && b.expiry_date <= nearExpiryCutoff;
    const sanitized: Record<string, any> = {
      id: b.id,
      medicine_id: b.medicine_id,
      batch_no: b.batch_no,
      expiry_date: b.expiry_date,
      qty_base: b.qty_base,
      sale_price_base: b.sale_price_base,
      supplier_id: b.supplier_id,
      supplier_name: b.supplier_name || '',
      entered_by_name: b.entered_by_name || '',
      created_at: b.created_at,
      is_expired: isExpired,
      is_near_expiry: isNearExpiry,
    };
    if (canSeeCost) {
      sanitized.purchase_price_base = b.purchase_price_base;
    }
    const arr = batchesByMed.get(b.medicine_id) || [];
    arr.push(sanitized);
    batchesByMed.set(b.medicine_id, arr);
  }

  let items = meds.map((m) => {
    const batches = batchesByMed.get(m.id) || [];
    const usableBatches = batches.filter((b) => !b.is_expired && b.qty_base > 0);
    const expiredBatches = batches.filter((b) => b.is_expired && b.qty_base > 0);
    const nearExpiryBatches = batches.filter((b) => b.is_near_expiry && b.qty_base > 0);

    const totalUsableQty = usableBatches.reduce((sum, b) => sum + b.qty_base, 0);
    const totalExpiredQty = expiredBatches.reduce((sum, b) => sum + b.qty_base, 0);
    const fefoBatch = usableBatches[0] || batches[0] || null;
    const nextExpiry = usableBatches[0]?.expiry_date || batches[0]?.expiry_date || null;

    const isOutOfStock = totalUsableQty <= 0;
    const isLowStock = !isOutOfStock && totalUsableQty <= m.min_stock_level;
    const hasNearExpiry = nearExpiryBatches.length > 0;
    const hasExpired = expiredBatches.length > 0;

    const salePriceBase = fefoBatch ? fefoBatch.sale_price_base : 0;
    const salePriceStrip = roundMoney(salePriceBase * m.units_per_strip);
    const salePriceBox = roundMoney(salePriceBase * m.units_per_strip * m.strips_per_box);

    const out: Record<string, any> = {
      id: m.id,
      name: m.name,
      generic_name: m.generic_name,
      strength: m.strength,
      dosage_form: m.dosage_form,
      category: m.category,
      company_id: m.company_id,
      company_name: m.company_name,
      company_code: m.company_code,
      base_unit: m.base_unit,
      strip_unit: m.strip_unit,
      box_unit: m.box_unit,
      units_per_strip: m.units_per_strip,
      strips_per_box: m.strips_per_box,
      min_stock_level: m.min_stock_level,
      rack_no: m.rack_no,
      barcode: m.barcode,
      is_controlled: Boolean(m.is_controlled),
      is_fridge_item: Boolean(m.is_fridge_item),
      is_active: Boolean(m.is_active),
      entered_by_name: m.entered_by_name || '',
      created_at: m.created_at || '',
      entry_date: String(m.created_at || '').slice(0, 10),
      total_qty_base: totalUsableQty,
      expired_qty_base: totalExpiredQty,
      qty_human: formatQtyHuman(
        totalUsableQty,
        m.base_unit,
        m.strip_unit,
        m.box_unit,
        m.units_per_strip,
        m.strips_per_box
      ),
      next_expiry: nextExpiry,
      fefo_batch_no: fefoBatch?.batch_no || null,
      sale_price_base: salePriceBase,
      sale_price_strip: salePriceStrip,
      sale_price_box: salePriceBox,
      is_out_of_stock: isOutOfStock,
      is_low_stock: isLowStock,
      has_near_expiry: hasNearExpiry,
      has_expired: hasExpired,
      batch_count: batches.length,
      batches,
    };

    if (canSeeCost) {
      out.purchase_price_base = fefoBatch?.purchase_price_base ?? 0;
    }
    return out;
  });

  // Summary counts across active branch stock + deleted bin count
  const activeCountRow = isDeletedTab
    ? (db.prepare('SELECT COUNT(*) as c FROM medicines WHERE branch_id = ? AND is_active = 1').get(bId) as { c: number })
    : { c: items.length };

  const counts = {
    all: activeCountRow.c,
    available: isDeletedTab ? 0 : items.filter((i) => !i.is_out_of_stock).length,
    low: isDeletedTab ? 0 : items.filter((i) => i.is_low_stock).length,
    out: isDeletedTab ? 0 : items.filter((i) => i.is_out_of_stock).length,
    nearExpiry: isDeletedTab ? 0 : items.filter((i) => i.has_near_expiry).length,
    expired: isDeletedTab ? 0 : items.filter((i) => i.has_expired).length,
    fridge: isDeletedTab ? 0 : items.filter((i) => i.is_fridge_item).length,
    controlled: isDeletedTab ? 0 : items.filter((i) => i.is_controlled).length,
    surgical: isDeletedTab ? 0 : items.filter((i) => i.category === 'SURGICAL').length,
    deleted: deletedCountRow.c,
  };

  if (filter === 'AVAILABLE') items = items.filter((i) => !i.is_out_of_stock);
  else if (filter === 'LOW') items = items.filter((i) => i.is_low_stock);
  else if (filter === 'OUT') items = items.filter((i) => i.is_out_of_stock);
  else if (filter === 'NEAR_EXPIRY') items = items.filter((i) => i.has_near_expiry);
  else if (filter === 'EXPIRED') items = items.filter((i) => i.has_expired);
  else if (filter === 'FRIDGE') items = items.filter((i) => i.is_fridge_item);
  else if (filter === 'CONTROLLED') items = items.filter((i) => i.is_controlled);
  else if (filter === 'SURGICAL') items = items.filter((i) => i.category === 'SURGICAL');

  // Optional sorting (default is strict A–Z)
  if (sort === 'DATE_DESC') {
    items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id);
  } else if (sort === 'QTY_ASC') {
    items.sort((a, b) => a.total_qty_base - b.total_qty_base || a.name.localeCompare(b.name));
  } else if (sort === 'QTY_DESC') {
    items.sort((a, b) => b.total_qty_base - a.total_qty_base || a.name.localeCompare(b.name));
  } else if (sort === 'EXPIRY_ASC') {
    items.sort((a, b) => (a.next_expiry || '9999-12-31').localeCompare(b.next_expiry || '9999-12-31'));
  } else if (sort === 'COMPANY_AZ') {
    items.sort((a, b) => a.company_name.localeCompare(b.company_name) || a.name.localeCompare(b.name));
  } else {
    items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  res.json({ medicines: items, counts, nearExpiryDays, today });
});

// Similar name duplicate warning helper
medicinesRouter.get('/medicines/similar', requireAuth, (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) {
    res.json({ similar: [] });
    return;
  }
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.id, m.name, m.strength, m.dosage_form, c.name as company_name
       FROM medicines m
       JOIN companies c ON c.id = m.company_id
       WHERE m.branch_id = ? AND m.is_active = 1 AND (m.name LIKE ? OR m.generic_name LIKE ?)
       ORDER BY m.name COLLATE NOCASE ASC
       LIMIT 8`
    )
    .all(req.user!.branchId, `%${q}%`, `%${q}%`);
  res.json({ similar: rows });
});

// Add new Medicine (+ optional initial opening batch) with strict duplicate guard
medicinesRouter.post('/medicines', requireAuth, (req, res) => {
  const body = req.body ?? {};
  const name = String(body.name ?? '').trim();
  const genericName = String(body.genericName ?? '').trim();
  const strength = String(body.strength ?? '').trim();
  const dosageForm = String(body.dosageForm ?? 'Tablet').trim();
  const category = ['MEDICINE', 'SURGICAL', 'OTHER'].includes(body.category) ? body.category : 'MEDICINE';
  const companyId = Number(body.companyId);

  if (!name || !companyId) {
    res.status(400).json({ error: 'Medicine name and Company are required.' });
    return;
  }

  const baseUnit = String(body.baseUnit ?? 'Tablet').trim() || 'Tablet';
  const stripUnit = String(body.stripUnit ?? 'Strip').trim() || 'Strip';
  const boxUnit = String(body.boxUnit ?? 'Box').trim() || 'Box';
  const unitsPerStrip = Math.max(1, Number(body.unitsPerStrip) || 1);
  const stripsPerBox = Math.max(1, Number(body.stripsPerBox) || 1);
  const minStockLevel = Math.max(0, Number(body.minStockLevel) || 20);
  const rackNo = String(body.rackNo ?? '').trim();
  const barcode = String(body.barcode ?? '').trim();
  const isControlled = body.isControlled ? 1 : 0;
  const isFridgeItem = body.isFridgeItem ? 1 : 0;

  const normKey = normalizeMedicineKey({ name, strength, dosageForm, companyId });

  const result = withTransaction((db) => {
    const dup = db
      .prepare('SELECT id, name FROM medicines WHERE branch_id = ? AND normalized_key = ?')
      .get(req.user!.branchId, normKey) as { id: number; name: string } | undefined;

    if (dup) {
      throw Object.assign(
        new Error(
          `Duplicate medicine blocked: "${dup.name}" with the same strength, form, and company already exists. Add a new batch to the existing medicine instead.`
        ),
        { status: 409 }
      );
    }

    const now = getPktIsoNow();
    const medId = Number(
      db
        .prepare(
          `INSERT INTO medicines (
             branch_id, name, generic_name, strength, dosage_form, category, company_id,
             normalized_key, base_unit, strip_unit, box_unit, units_per_strip, strips_per_box,
             min_stock_level, rack_no, barcode, is_controlled, is_fridge_item,
             created_by, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.branchId,
          name,
          genericName,
          strength,
          dosageForm,
          category,
          companyId,
          normKey,
          baseUnit,
          stripUnit,
          boxUnit,
          unitsPerStrip,
          stripsPerBox,
          minStockLevel,
          rackNo,
          barcode,
          isControlled,
          isFridgeItem,
          req.user!.id,
          now,
          now
        ).lastInsertRowid
    );

    let batchId: number | null = null;
    let savedBatchNo: string | null = null;
    const ib = body.initialBatch;
    const hasOpeningStock =
      ib &&
      (String(ib.batchNo || '').trim() !== '' ||
        Number(ib.qtyBase || 0) > 0 ||
        Number(ib.salePriceBase || 0) > 0);

    if (hasOpeningStock) {
      const today = getPktToday();
      const expDate = String(ib.expiryDate || '').trim() || addDaysToYmd(today, 365);
      const qtyBase = Math.max(0, Math.round(Number(ib.qtyBase) || 0));
      const buyBase = Math.max(0, roundMoney(Number(ib.purchasePriceBase) || 0));
      const sellBase = Math.max(0, roundMoney(Number(ib.salePriceBase) || 0));
      if (expDate <= today) {
        throw Object.assign(new Error('Cannot add opening batch with an already expired date.'), { status: 400 });
      }
      savedBatchNo = String(ib.batchNo || '').trim() || `OPEN-${today.replace(/-/g, '').slice(2)}`;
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
            medId,
            savedBatchNo,
            expDate,
            qtyBase,
            buyBase,
            sellBase,
            ib.supplierId ? Number(ib.supplierId) : null,
            req.user!.id,
            now,
            now
          ).lastInsertRowid
      );

      if (qtyBase > 0) {
        db.prepare(
          `INSERT INTO stock_movements (
             branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
             unit_cost_base, ref_type, ref_id, reason, created_by, created_at
           ) VALUES (?, ?, ?, 'OPENING', ?, ?, ?, 'MEDICINE_CREATE', ?, 'Opening stock entry', ?, ?)`
        ).run(req.user!.branchId, medId, batchId, qtyBase, qtyBase, buyBase, String(medId), req.user!.id, now);
      }
    }

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'MEDICINE_CREATE',
      entityType: 'MEDICINE',
      entityId: medId,
      summary: `Added new medicine "${name}" (${strength} ${dosageForm})${savedBatchNo ? ` — Batch ${savedBatchNo}` : ''}`,
      after: { id: medId, name, genericName, strength, dosageForm, companyId, minStockLevel, batchId, batchNo: savedBatchNo },
      ipAddress: getClientIp(req),
    });

    return { id: medId, batchId, batchNo: savedBatchNo };
  });

  res.status(201).json(result);
});

// Edit medicine metadata (soft-deactivate only by Owner — NO hard delete ever!)
medicinesRouter.patch('/medicines/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM medicines WHERE id = ? AND branch_id = ?')
    .get(id, req.user!.branchId) as Record<string, any> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Medicine not found.' });
    return;
  }

  const body = req.body ?? {};
  if (body.isActive !== undefined && req.user!.role !== 'OWNER') {
    res.status(403).json({ error: 'Only Owner can delete or recover a medicine. Staff cannot remove records.' });
    return;
  }

  const name = body.name !== undefined ? String(body.name).trim() : existing.name;
  const genericName = body.genericName !== undefined ? String(body.genericName).trim() : existing.generic_name;
  const strength = body.strength !== undefined ? String(body.strength).trim() : existing.strength;
  const dosageForm = body.dosageForm !== undefined ? String(body.dosageForm).trim() : existing.dosage_form;
  const category =
    body.category !== undefined && ['MEDICINE', 'SURGICAL', 'OTHER'].includes(body.category)
      ? body.category
      : existing.category;
  const companyId = body.companyId !== undefined ? Number(body.companyId) : existing.company_id;
  const baseUnit = body.baseUnit !== undefined ? String(body.baseUnit).trim() || existing.base_unit : existing.base_unit;
  const stripUnit = body.stripUnit !== undefined ? String(body.stripUnit).trim() || existing.strip_unit : existing.strip_unit;
  const boxUnit = body.boxUnit !== undefined ? String(body.boxUnit).trim() || existing.box_unit : existing.box_unit;
  const unitsPerStrip = body.unitsPerStrip !== undefined ? Math.max(1, Number(body.unitsPerStrip) || 1) : existing.units_per_strip;
  const stripsPerBox = body.stripsPerBox !== undefined ? Math.max(1, Number(body.stripsPerBox) || 1) : existing.strips_per_box;
  const minStockLevel = body.minStockLevel !== undefined ? Math.max(0, Number(body.minStockLevel)) : existing.min_stock_level;
  const rackNo = body.rackNo !== undefined ? String(body.rackNo).trim() : existing.rack_no;
  const barcode = body.barcode !== undefined ? String(body.barcode).trim() : existing.barcode;
  const isControlled = body.isControlled !== undefined ? (body.isControlled ? 1 : 0) : existing.is_controlled;
  const isFridgeItem = body.isFridgeItem !== undefined ? (body.isFridgeItem ? 1 : 0) : existing.is_fridge_item;
  const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;
  const normKey = normalizeMedicineKey({ name, strength, dosageForm, companyId });

  const conflict = db
    .prepare('SELECT id FROM medicines WHERE branch_id = ? AND normalized_key = ? AND id != ?')
    .get(req.user!.branchId, normKey, id);
  if (conflict) {
    res.status(409).json({ error: 'Another medicine already matches this name, strength, form, and company.' });
    return;
  }

  db.prepare(
    `UPDATE medicines
     SET name = ?, generic_name = ?, strength = ?, dosage_form = ?, category = ?, company_id = ?, normalized_key = ?,
         base_unit = ?, strip_unit = ?, box_unit = ?, units_per_strip = ?, strips_per_box = ?,
         min_stock_level = ?, rack_no = ?, barcode = ?, is_controlled = ?, is_fridge_item = ?, is_active = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    name,
    genericName,
    strength,
    dosageForm,
    category,
    companyId,
    normKey,
    baseUnit,
    stripUnit,
    boxUnit,
    unitsPerStrip,
    stripsPerBox,
    minStockLevel,
    rackNo,
    barcode,
    isControlled,
    isFridgeItem,
    isActive,
    getPktIsoNow(),
    id
  );

  const action =
    isActive !== existing.is_active
      ? isActive === 0
        ? 'MEDICINE_SOFT_DELETE'
        : 'MEDICINE_RECOVER'
      : 'MEDICINE_UPDATE';

  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action,
    entityType: 'MEDICINE',
    entityId: id,
    summary:
      action === 'MEDICINE_SOFT_DELETE'
        ? `Moved medicine "${name}" to Deleted/Recover bin (sales history preserved)`
        : action === 'MEDICINE_RECOVER'
        ? `Recovered medicine "${name}" back to Available Stock`
        : `Edited medicine "${name}"`,
    before: { name: existing.name, generic: existing.generic_name, min_stock_level: existing.min_stock_level, rack_no: existing.rack_no, is_active: existing.is_active },
    after: { name, generic: genericName, min_stock_level: minStockLevel, rack_no: rackNo, is_active: isActive },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, is_active: isActive });
});

// Explicitly block hard DELETE on medicines (client requirement: zero delete allowed!)
medicinesRouter.delete('/medicines/:id', requireAuth, (_req, res) => {
  res.status(403).json({
    error: 'Hard deletion is permanently disabled to protect historical sales and audit records. Owner may deactivate a medicine instead.',
  });
});

// Add new Batch under an existing Medicine
medicinesRouter.post('/medicines/:id/batches', requireAuth, (req, res) => {
  const medicineId = Number(req.params.id);
  const { batchNo, expiryDate, qtyBase, purchasePriceBase = 0, salePriceBase, supplierId = null } = req.body ?? {};
  if (!batchNo || !expiryDate || salePriceBase === undefined) {
    res.status(400).json({ error: 'batchNo, expiryDate, and salePriceBase are required.' });
    return;
  }
  const today = getPktToday();
  if (String(expiryDate) <= today) {
    res.status(400).json({ error: 'Expiry date must be in the future.' });
    return;
  }

  const resData = withTransaction((db) => {
    const med = db
      .prepare('SELECT id, name FROM medicines WHERE id = ? AND branch_id = ?')
      .get(medicineId, req.user!.branchId) as { id: number; name: string } | undefined;
    if (!med) throw Object.assign(new Error('Medicine not found.'), { status: 404 });

    const cleanBatch = String(batchNo).trim();
    const qty = Math.max(0, Math.round(Number(qtyBase) || 0));
    const buy = Math.max(0, roundMoney(Number(purchasePriceBase) || 0));
    const sell = Math.max(0, roundMoney(Number(salePriceBase) || 0));
    const now = getPktIsoNow();

    const existing = db
      .prepare('SELECT id, qty_base FROM batches WHERE branch_id = ? AND medicine_id = ? AND batch_no = ? COLLATE NOCASE')
      .get(req.user!.branchId, medicineId, cleanBatch) as { id: number; qty_base: number } | undefined;

    if (existing) {
      throw Object.assign(
        new Error(`Batch "${cleanBatch}" already exists for ${med.name}. Use Purchase Invoice or Stock Adjustment to update its stock.`),
        { status: 409 }
      );
    }

    const batchId = Number(
      db
        .prepare(
          `INSERT INTO batches (
             branch_id, medicine_id, batch_no, expiry_date, qty_base,
             purchase_price_base, sale_price_base, supplier_id, created_by, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.branchId,
          medicineId,
          cleanBatch,
          String(expiryDate).trim(),
          qty,
          buy,
          sell,
          supplierId ? Number(supplierId) : null,
          req.user!.id,
          now,
          now
        ).lastInsertRowid
    );

    if (qty > 0) {
      db.prepare(
        `INSERT INTO stock_movements (
           branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
           unit_cost_base, ref_type, ref_id, reason, created_by, created_at
         ) VALUES (?, ?, ?, 'OPENING', ?, ?, ?, 'BATCH_CREATE', ?, 'Manual batch addition', ?, ?)`
      ).run(req.user!.branchId, medicineId, batchId, qty, qty, buy, String(batchId), req.user!.id, now);
    }

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'BATCH_CREATE',
      entityType: 'BATCH',
      entityId: batchId,
      summary: `Added Batch ${cleanBatch} (Exp ${expiryDate}, Qty ${qty}) to ${med.name}`,
      after: { medicineId, batchNo: cleanBatch, expiryDate, qtyBase: qty, salePriceBase: sell },
      ipAddress: getClientIp(req),
    });

    return { id: batchId };
  });

  res.status(201).json(resData);
});

// Update Batch Sale / Purchase Price (with Before -> After Audit & Owner Price-Decrease Guard)
medicinesRouter.patch('/batches/:id/price', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { salePriceBase, purchasePriceBase } = req.body ?? {};
  const db = getDb();
  const batch = db
    .prepare(
      `SELECT b.*, m.name as med_name
       FROM batches b JOIN medicines m ON m.id = b.medicine_id
       WHERE b.id = ? AND b.branch_id = ?`
    )
    .get(id, req.user!.branchId) as Record<string, any> | undefined;

  if (!batch) {
    res.status(404).json({ error: 'Batch not found.' });
    return;
  }

  const nextSale = salePriceBase !== undefined ? roundMoney(Number(salePriceBase)) : batch.sale_price_base;
  const nextBuy =
    purchasePriceBase !== undefined && req.user!.role === 'OWNER'
      ? roundMoney(Number(purchasePriceBase))
      : batch.purchase_price_base;

  if (nextSale <= 0) {
    res.status(400).json({ error: 'Sale price must be greater than zero.' });
    return;
  }
  if (nextSale < batch.sale_price_base && req.user!.role !== 'OWNER') {
    res.status(403).json({ error: 'Only Owner can decrease a batch sale price.' });
    return;
  }

  const warning = nextSale < nextBuy ? 'Warning: Sale price is lower than purchase cost.' : null;

  db.prepare('UPDATE batches SET sale_price_base = ?, purchase_price_base = ?, updated_at = ? WHERE id = ?').run(
    nextSale,
    nextBuy,
    getPktIsoNow(),
    id
  );

  logAudit({
    user: req.user,
    module: 'PHARMACY',
    action: 'PRICE_UPDATE',
    entityType: 'BATCH',
    entityId: id,
    summary: `Updated price for ${batch.med_name} (Batch ${batch.batch_no}): Sale ${batch.sale_price_base} -> ${nextSale}`,
    before: { sale_price_base: batch.sale_price_base, purchase_price_base: batch.purchase_price_base },
    after: { sale_price_base: nextSale, purchase_price_base: nextBuy },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, warning, sale_price_base: nextSale });
});

// Owner-only Medicine Merge Tool (5-year risk R-B1: merge duplicate medicine into target)
medicinesRouter.post('/medicines/merge', requireAuth, requireRole('OWNER'), (req, res) => {
  const sourceId = Number(req.body?.sourceMedicineId);
  const targetId = Number(req.body?.targetMedicineId);
  if (!sourceId || !targetId || sourceId === targetId) {
    res.status(400).json({ error: 'Provide two distinct medicines (sourceMedicineId and targetMedicineId).' });
    return;
  }

  const result = withTransaction((db) => {
    const src = db.prepare('SELECT id, name FROM medicines WHERE id = ? AND branch_id = ?').get(sourceId, req.user!.branchId) as
      | { id: number; name: string }
      | undefined;
    const tgt = db.prepare('SELECT id, name FROM medicines WHERE id = ? AND branch_id = ?').get(targetId, req.user!.branchId) as
      | { id: number; name: string }
      | undefined;
    if (!src || !tgt) throw Object.assign(new Error('Source or target medicine not found.'), { status: 404 });

    const srcBatches = db.prepare('SELECT * FROM batches WHERE medicine_id = ?').all(sourceId) as Array<Record<string, any>>;
    const now = getPktIsoNow();
    let movedBatches = 0;

    for (const b of srcBatches) {
      const sameBatch = db
        .prepare('SELECT id, qty_base FROM batches WHERE medicine_id = ? AND batch_no = ? COLLATE NOCASE')
        .get(targetId, b.batch_no) as { id: number; qty_base: number } | undefined;

      if (sameBatch) {
        const mergedQty = sameBatch.qty_base + b.qty_base;
        db.prepare('UPDATE batches SET qty_base = ?, updated_at = ? WHERE id = ?').run(mergedQty, now, sameBatch.id);
        db.prepare('UPDATE batches SET qty_base = 0, is_active = 0, updated_at = ? WHERE id = ?').run(now, b.id);
        if (b.qty_base > 0) {
          db.prepare(
            `INSERT INTO stock_movements (branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base, unit_cost_base, ref_type, ref_id, reason, created_by, created_at)
             VALUES (?, ?, ?, 'MERGE_TRANSFER', ?, ?, ?, 'MERGE', ?, ?, ?, ?)`
          ).run(req.user!.branchId, targetId, sameBatch.id, b.qty_base, mergedQty, b.purchase_price_base, String(sourceId), `Merged from ${src.name}`, req.user!.id, now);
        }
      } else {
        db.prepare('UPDATE batches SET medicine_id = ?, updated_at = ? WHERE id = ?').run(targetId, now, b.id);
      }
      movedBatches++;
    }

    db.prepare('UPDATE medicines SET is_active = 0, merged_into_id = ?, updated_at = ? WHERE id = ?').run(targetId, now, sourceId);

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'MEDICINE_MERGE',
      entityType: 'MEDICINE',
      entityId: targetId,
      summary: `Merged duplicate medicine "${src.name}" (#${sourceId}) into "${tgt.name}" (#${targetId})`,
      before: { sourceMedicineId: sourceId, sourceName: src.name },
      after: { targetMedicineId: targetId, targetName: tgt.name, movedBatches },
      ipAddress: getClientIp(req),
    });

    return { ok: true, movedBatches, mergedFrom: src.name, mergedInto: tgt.name };
  });

  res.json(result);
});

// Download Opening Stock / Bulk Price Excel Template (.xlsx)
medicinesRouter.get('/medicines/template.xlsx', requireAuth, async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Opening Stock & Bulk Prices');
  ws.columns = [
    { header: 'Medicine Name', key: 'name', width: 26 },
    { header: 'Generic / Formula', key: 'generic', width: 22 },
    { header: 'Strength', key: 'strength', width: 14 },
    { header: 'Form (Tablet/Syrup/Injection)', key: 'form', width: 18 },
    { header: 'Company', key: 'company', width: 20 },
    { header: 'Base Unit', key: 'baseUnit', width: 12 },
    { header: 'Units Per Strip', key: 'ups', width: 14 },
    { header: 'Strips Per Box', key: 'spb', width: 14 },
    { header: 'Min Stock (Base)', key: 'minLevel', width: 16 },
    { header: 'Rack No', key: 'rack', width: 12 },
    { header: 'Batch No', key: 'batchNo', width: 14 },
    { header: 'Expiry Date (YYYY-MM-DD)', key: 'expiryDate', width: 22 },
    { header: 'Opening Qty (Base Units)', key: 'qtyBase', width: 20 },
    { header: 'Purchase Price (Base)', key: 'buyBase', width: 18 },
    { header: 'Sale Price (Base)', key: 'sellBase', width: 16 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({
    name: 'Disprin 300mg',
    generic: 'Aspirin',
    strength: '300mg',
    form: 'Tablet',
    company: 'GSK Pakistan',
    baseUnit: 'Tablet',
    ups: 10,
    spb: 10,
    minLevel: 50,
    rack: 'D-01',
    batchNo: 'DSP-2027',
    expiryDate: '2027-10-31',
    qtyBase: 200,
    buyBase: 2.0,
    sellBase: 3.0,
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="manzar-opening-stock-template.xlsx"');
  await wb.xlsx.write(res);
  res.end();
});

// Upload Opening Stock OR Bulk Price Update (.xlsx) — Owner or Purchase Staff
medicinesRouter.post('/medicines/import-excel', requireAuth, requireRole('OWNER', 'PURCHASE_STAFF'), upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please upload an Excel (.xlsx) file.' });
    return;
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(req.file.buffer as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) {
    res.status(400).json({ error: 'Uploaded workbook contains no sheets.' });
    return;
  }

  const summary = withTransaction((db) => {
    const now = getPktIsoNow();
    const today = getPktToday();
    let createdMeds = 0;
    let updatedBatches = 0;
    let createdBatches = 0;
    const errors: string[] = [];

    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // header
      const name = String(row.getCell(1).value ?? '').trim();
      if (!name) return;
      const generic = String(row.getCell(2).value ?? '').trim();
      const strength = String(row.getCell(3).value ?? '').trim();
      const form = String(row.getCell(4).value ?? 'Tablet').trim() || 'Tablet';
      const companyName = String(row.getCell(5).value ?? 'General Pharma').trim() || 'General Pharma';
      const baseUnit = String(row.getCell(6).value ?? 'Tablet').trim() || 'Tablet';
      const ups = Math.max(1, Number(row.getCell(7).value) || 1);
      const spb = Math.max(1, Number(row.getCell(8).value) || 1);
      const minLevel = Math.max(0, Number(row.getCell(9).value) || 20);
      const rack = String(row.getCell(10).value ?? '').trim();
      const batchNo = String(row.getCell(11).value ?? '').trim();
      const rawExp = row.getCell(12).value;
      const expiryDate =
        rawExp instanceof Date ? rawExp.toISOString().slice(0, 10) : String(rawExp ?? '').trim();
      const qtyBase = Math.max(0, Math.round(Number(row.getCell(13).value) || 0));
      const buyBase = Math.max(0, roundMoney(Number(row.getCell(14).value) || 0));
      const sellBase = Math.max(0, roundMoney(Number(row.getCell(15).value) || 0));

      let comp = db
        .prepare('SELECT id FROM companies WHERE branch_id = ? AND name = ? COLLATE NOCASE')
        .get(req.user!.branchId, companyName) as { id: number } | undefined;
      if (!comp) {
        const cid = Number(
          db
            .prepare('INSERT INTO companies (branch_id, name, short_code) VALUES (?, ?, ?)')
            .run(req.user!.branchId, companyName, companyName.slice(0, 3).toUpperCase()).lastInsertRowid
        );
        comp = { id: cid };
      }

      const normKey = normalizeMedicineKey({ name, strength, dosageForm: form, companyId: comp.id });
      let med = db
        .prepare('SELECT id FROM medicines WHERE branch_id = ? AND normalized_key = ?')
        .get(req.user!.branchId, normKey) as { id: number } | undefined;

      if (!med) {
        const mid = Number(
          db
            .prepare(
              `INSERT INTO medicines (
                 branch_id, name, generic_name, strength, dosage_form, category, company_id,
                 normalized_key, base_unit, strip_unit, box_unit, units_per_strip, strips_per_box,
                 min_stock_level, rack_no, created_by, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, 'MEDICINE', ?, ?, ?, 'Strip', 'Box', ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              req.user!.branchId,
              name,
              generic,
              strength,
              form,
              comp.id,
              normKey,
              baseUnit,
              ups,
              spb,
              minLevel,
              rack,
              req.user!.id,
              now,
              now
            ).lastInsertRowid
        );
        med = { id: mid };
        createdMeds++;
      }

      if (batchNo && expiryDate) {
        if (expiryDate <= today) {
          errors.push(`Row ${rowNumber} (${name}): skipped expired batch ${batchNo}`);
          return;
        }
        const existingBatch = db
          .prepare('SELECT id, qty_base FROM batches WHERE branch_id = ? AND medicine_id = ? AND batch_no = ? COLLATE NOCASE')
          .get(req.user!.branchId, med.id, batchNo) as { id: number; qty_base: number } | undefined;

        if (existingBatch) {
          // Bulk price update + optional qty addition
          const nextQty = existingBatch.qty_base + qtyBase;
          db.prepare(
            'UPDATE batches SET qty_base = ?, purchase_price_base = CASE WHEN ? > 0 THEN ? ELSE purchase_price_base END, sale_price_base = CASE WHEN ? > 0 THEN ? ELSE sale_price_base END, updated_at = ? WHERE id = ?'
          ).run(nextQty, buyBase, buyBase, sellBase, sellBase, now, existingBatch.id);
          if (qtyBase > 0) {
            db.prepare(
              `INSERT INTO stock_movements (branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base, unit_cost_base, ref_type, ref_id, reason, created_by, created_at)
               VALUES (?, ?, ?, 'OPENING', ?, ?, ?, 'EXCEL_IMPORT', ?, 'Excel import', ?, ?)`
            ).run(req.user!.branchId, med.id, existingBatch.id, qtyBase, nextQty, buyBase, String(rowNumber), req.user!.id, now);
          }
          updatedBatches++;
        } else {
          const bid = Number(
            db
              .prepare(
                `INSERT INTO batches (branch_id, medicine_id, batch_no, expiry_date, qty_base, purchase_price_base, sale_price_base, created_by, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(req.user!.branchId, med.id, batchNo, expiryDate, qtyBase, buyBase, sellBase, req.user!.id, now, now)
              .lastInsertRowid
          );
          if (qtyBase > 0) {
            db.prepare(
              `INSERT INTO stock_movements (branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base, unit_cost_base, ref_type, ref_id, reason, created_by, created_at)
               VALUES (?, ?, ?, 'OPENING', ?, ?, ?, 'EXCEL_IMPORT', ?, 'Excel opening stock import', ?, ?)`
            ).run(req.user!.branchId, med.id, bid, qtyBase, qtyBase, buyBase, String(rowNumber), req.user!.id, now);
          }
          createdBatches++;
        }
      }
    });

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'EXCEL_IMPORT',
      entityType: 'STOCK',
      summary: `Excel import completed: ${createdMeds} new medicines, ${createdBatches} new batches, ${updatedBatches} batches updated`,
      after: { createdMeds, createdBatches, updatedBatches, errorCount: errors.length },
      ipAddress: getClientIp(req),
    });

    return { ok: true, createdMeds, createdBatches, updatedBatches, errors };
  });

  res.json(summary);
});

// Stock Movement Ledger
medicinesRouter.get('/stock-movements', requireAuth, (req, res) => {
  const db = getDb();
  const { medicineId, type, limit } = req.query;
  const clauses = ['sm.branch_id = ?'];
  const params: Array<string | number> = [req.user!.branchId];

  if (medicineId) {
    clauses.push('sm.medicine_id = ?');
    params.push(Number(medicineId));
  }
  if (type && type !== 'ALL') {
    clauses.push('sm.movement_type = ?');
    params.push(String(type));
  }

  const lim = Math.min(Math.max(Number(limit) || 120, 1), 500);
  const rows = db
    .prepare(
      `SELECT sm.id, sm.medicine_id, m.name as medicine_name, m.base_unit,
              b.batch_no, sm.movement_type, sm.qty_delta_base, sm.balance_after_base,
              sm.ref_type, sm.ref_id, sm.reason, u.full_name as staff_name, sm.created_at
       FROM stock_movements sm
       JOIN medicines m ON m.id = sm.medicine_id
       JOIN batches b ON b.id = sm.batch_id
       JOIN users u ON u.id = sm.created_by
       WHERE ${clauses.join(' AND ')}
       ORDER BY sm.id DESC
       LIMIT ?`
    )
    .all(...params, lim);

  res.json({ movements: rows });
});

// Physical Stock Audit (5-year risk R-A4)
medicinesRouter.get('/stock-audits', requireAuth, (req, res) => {
  const db = getDb();
  const audits = db
    .prepare(
      `SELECT a.*, u.full_name as staff_name
       FROM stock_audits a
       JOIN users u ON u.id = a.created_by
       WHERE a.branch_id = ?
       ORDER BY a.id DESC
       LIMIT 30`
    )
    .all(req.user!.branchId);
  res.json({ audits });
});

medicinesRouter.post('/stock-audits', requireAuth, (req, res) => {
  const { notes = '', items = [] } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Provide at least one batch count item.' });
    return;
  }

  const out = withTransaction((db) => {
    const now = getPktIsoNow();
    const today = getPktToday();
    let mismatchCount = 0;

    const auditId = Number(
      db
        .prepare(
          `INSERT INTO stock_audits (branch_id, audit_date, notes, total_items_checked, mismatch_count, created_by, created_at)
           VALUES (?, ?, ?, ?, 0, ?, ?)`
        )
        .run(req.user!.branchId, today, String(notes).trim(), items.length, req.user!.id, now).lastInsertRowid
    );

    const results: Array<{ batchId: number; batchNo: string; medName: string; systemQty: number; physicalQty: number; variance: number }> = [];

    for (const it of items) {
      const batch = db
        .prepare('SELECT b.id, b.medicine_id, b.batch_no, b.qty_base, m.name as med_name FROM batches b JOIN medicines m ON m.id = b.medicine_id WHERE b.id = ?')
        .get(Number(it.batchId)) as { id: number; medicine_id: number; batch_no: string; qty_base: number; med_name: string } | undefined;
      if (!batch) continue;
      const phys = Math.max(0, Math.round(Number(it.physicalQtyBase) || 0));
      const variance = phys - batch.qty_base;
      if (variance !== 0) mismatchCount++;

      db.prepare(
        `INSERT INTO stock_audit_items (audit_id, medicine_id, batch_id, system_qty_base, physical_qty_base, variance_base)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(auditId, batch.medicine_id, batch.id, batch.qty_base, phys, variance);

      results.push({
        batchId: batch.id,
        batchNo: batch.batch_no,
        medName: batch.med_name,
        systemQty: batch.qty_base,
        physicalQty: phys,
        variance,
      });
    }

    db.prepare('UPDATE stock_audits SET mismatch_count = ? WHERE id = ?').run(mismatchCount, auditId);

    logAudit({
      user: req.user,
      module: 'PHARMACY',
      action: 'STOCK_AUDIT',
      entityType: 'STOCK_AUDIT',
      entityId: auditId,
      summary: `Physical stock audit completed: ${items.length} batches checked, ${mismatchCount} mismatches found`,
      after: { auditId, mismatchCount },
      ipAddress: getClientIp(req),
    });

    return { auditId, totalChecked: items.length, mismatchCount, results };
  });

  res.status(201).json(out);
});
