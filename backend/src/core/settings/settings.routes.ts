import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { getDb, getDbPath, getSetting, setSetting } from '../db/database.js';
import { requireAuth, requireRole, getClientIp } from '../auth/security.js';
import { logAudit } from '../audit/audit.service.js';
import { getPktIsoNow, getPktToday } from '../utils/time.js';

export const coreRouter = Router();

coreRouter.get('/modules', requireAuth, (_req, res) => {
  const db = getDb();
  const modules = db
    .prepare('SELECT code, name, phase, description, is_enabled, enabled_at FROM modules ORDER BY phase ASC')
    .all();
  res.json({ modules });
});

coreRouter.get('/settings', requireAuth, (req, res) => {
  const bId = req.user!.branchId;
  res.json({
    clinic_name: getSetting('clinic_name', 'Manzar General Clinic & Maternity Home', bId),
    clinic_subtitle: getSetting('clinic_subtitle', 'Medical ERP — Core + Pharmacy', bId),
    clinic_address: getSetting('clinic_address', '', bId),
    clinic_phone: getSetting('clinic_phone', '', bId),
    pharmacy_license_no: getSetting('pharmacy_license_no', '', bId),
    near_expiry_days: Number(getSetting('near_expiry_days', '90', bId)),
    auto_logout_minutes: Number(getSetting('auto_logout_minutes', '30', bId)),
    receipt_footer: getSetting('receipt_footer', '', bId),
    default_theme: getSetting('default_theme', 'teal', bId),
    partner_name: getSetting('partner_name', 'Dr. Tariq (Partner)', bId),
    owner_share_pct: Number(getSetting('owner_share_pct', '50', bId)),
    partner_share_pct: Number(getSetting('partner_share_pct', '50', bId)),
  });
});

coreRouter.put('/settings', requireAuth, requireRole('OWNER'), (req, res) => {
  const bId = req.user!.branchId;
  const allowedKeys = [
    'clinic_name',
    'clinic_subtitle',
    'clinic_address',
    'clinic_phone',
    'pharmacy_license_no',
    'near_expiry_days',
    'auto_logout_minutes',
    'receipt_footer',
    'default_theme',
    'partner_name',
    'owner_share_pct',
    'partner_share_pct',
  ];

  const before: Record<string, string> = {};
  const after: Record<string, string> = {};

  for (const k of allowedKeys) {
    if (req.body && req.body[k] !== undefined) {
      before[k] = getSetting(k, '', bId);
      const val = String(req.body[k]).trim();
      setSetting(k, val, bId);
      after[k] = val;
    }
  }

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'SETTINGS_UPDATE',
    entityType: 'SETTINGS',
    entityId: bId,
    summary: `Updated clinic settings (${Object.keys(after).join(', ')})`,
    before,
    after,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true, updated: after });
});

// Owner-only live JSON Backup Download
coreRouter.get('/backup/json', requireAuth, requireRole('OWNER'), (req, res) => {
  const db = getDb();
  const tables = [
    'branches',
    'modules',
    'settings',
    'companies',
    'suppliers',
    'patients',
    'clinic_records',
    'clinic_expenses',
    'medicines',
    'batches',
    'purchases',
    'purchase_items',
    'supplier_payments',
    'invoices',
    'sale_items',
    'payments',
    'stock_movements',
    'approval_requests',
    'daily_closings',
    'audit_logs',
  ];

  const snapshot: Record<string, unknown> = {
    exportedAt: getPktIsoNow(),
    exportedBy: req.user!.fullName,
    erpVersion: '1.0.0',
    tables: {} as Record<string, unknown[]>,
  };

  for (const t of tables) {
    (snapshot.tables as Record<string, unknown[]>)[t] = db.prepare(`SELECT * FROM ${t}`).all();
  }

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'BACKUP_DOWNLOAD',
    entityType: 'DATABASE',
    summary: 'Downloaded full Clinic ERP JSON backup',
    ipAddress: getClientIp(req),
  });

  const filename = `manzar-clinic-erp-backup-${getPktToday()}.json`;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(JSON.stringify(snapshot, null, 2));
});

// Owner-only live SQLite DB Snapshot Download (flushes WAL checkpoint first!)
coreRouter.get('/backup/sqlite', requireAuth, requireRole('OWNER'), (req, res) => {
  const db = getDb();
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    res.status(404).json({ error: 'Database file not found.' });
    return;
  }

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'BACKUP_SQLITE_DOWNLOAD',
    entityType: 'DATABASE',
    summary: 'Downloaded raw SQLite database backup file',
    ipAddress: getClientIp(req),
  });

  const filename = `manzar-clinic-erp-${getPktToday()}.db`;
  res.download(path.resolve(dbPath), filename);
});
