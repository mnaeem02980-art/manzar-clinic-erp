import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole, hashPassword, getClientIp, type UserRole } from '../auth/security.js';
import { logAudit } from '../audit/audit.service.js';
import { getPktIsoNow } from '../utils/time.js';

export const usersRouter = Router();

// List staff accounts (Owner sees full details; other staff only get basic id/name list for display if needed)
usersRouter.get('/', requireAuth, requireRole('OWNER'), (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, username, full_name, role, phone, preferred_theme, max_discount_pct,
              is_active, failed_attempts, locked_until, last_login_at, created_at
       FROM users
       WHERE branch_id = ?
       ORDER BY id ASC`
    )
    .all(req.user!.branchId);

  res.json({ users: rows });
});

// Create new individual staff login (Owner only)
usersRouter.post('/', requireAuth, requireRole('OWNER'), (req, res) => {
  const { username, fullName, role, phone = '', password, maxDiscountPct = 5 } = req.body ?? {};
  const allowedRoles: UserRole[] = ['OWNER', 'PHARMACIST', 'PURCHASE_STAFF'];
  if (!username || !fullName || !password || !allowedRoles.includes(role)) {
    res.status(400).json({ error: 'username, fullName, password (min 6 chars), and valid role are required.' });
    return;
  }
  if (String(password).length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const db = getDb();
  const now = getPktIsoNow();
  const cleanUser = String(username).trim().toLowerCase();

  const existing = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(cleanUser);
  if (existing) {
    res.status(409).json({ error: `Username "${cleanUser}" already exists. Each staff member needs a unique login.` });
    return;
  }

  const id = Number(
    db
      .prepare(
        `INSERT INTO users (
           branch_id, username, full_name, role, phone, password_hash,
           max_discount_pct, is_active, created_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
      .run(
        req.user!.branchId,
        cleanUser,
        String(fullName).trim(),
        role,
        String(phone).trim(),
        hashPassword(String(password)),
        Number(maxDiscountPct) || 0,
        req.user!.id,
        now,
        now
      ).lastInsertRowid
  );

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'STAFF_CREATE',
    entityType: 'USER',
    entityId: id,
    summary: `Created staff account "${cleanUser}" (${fullName}, Role: ${role})`,
    after: { username: cleanUser, fullName, role, maxDiscountPct },
    ipAddress: getClientIp(req),
  });

  res.status(201).json({ id, username: cleanUser, fullName, role });
});

// Update staff status / role / discount limit / unlock / reset password (Owner only)
usersRouter.patch('/:id', requireAuth, requireRole('OWNER'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db
    .prepare('SELECT id, username, full_name, role, phone, max_discount_pct, is_active FROM users WHERE id = ? AND branch_id = ?')
    .get(id, req.user!.branchId) as
    | { id: number; username: string; full_name: string; role: string; phone: string; max_discount_pct: number; is_active: number }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Staff account not found.' });
    return;
  }

  const { fullName, role, phone, maxDiscountPct, isActive, newPassword, unlock } = req.body ?? {};
  if (id === req.user!.id && isActive === false) {
    res.status(400).json({ error: 'Owner cannot deactivate their own active account.' });
    return;
  }

  const nextFullName = fullName !== undefined ? String(fullName).trim() : existing.full_name;
  const nextRole = role !== undefined ? String(role) : existing.role;
  const nextPhone = phone !== undefined ? String(phone).trim() : existing.phone;
  const nextDisc = maxDiscountPct !== undefined ? Number(maxDiscountPct) : existing.max_discount_pct;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;

  db.prepare(
    `UPDATE users
     SET full_name = ?, role = ?, phone = ?, max_discount_pct = ?, is_active = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextFullName, nextRole, nextPhone, nextDisc, nextActive, getPktIsoNow(), id);

  if (unlock) {
    db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(id);
  }
  if (newPassword && String(newPassword).length >= 6) {
    db.prepare('UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?').run(
      hashPassword(String(newPassword)),
      id
    );
  }

  logAudit({
    user: req.user,
    module: 'CORE',
    action: nextActive !== existing.is_active ? (nextActive ? 'STAFF_ACTIVATE' : 'STAFF_DEACTIVATE') : 'STAFF_UPDATE',
    entityType: 'USER',
    entityId: id,
    summary: `Updated staff account "${existing.username}"${newPassword ? ' (password reset)' : ''}${unlock ? ' (unlocked)' : ''}`,
    before: existing,
    after: { full_name: nextFullName, role: nextRole, phone: nextPhone, max_discount_pct: nextDisc, is_active: nextActive },
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});
