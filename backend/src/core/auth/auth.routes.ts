import { Router } from 'express';
import { getDb, getSetting } from '../db/database.js';
import {
  verifyPassword,
  hashPassword,
  signToken,
  requireAuth,
  getClientIp,
  parseAllowedModules,
  type UserRole,
} from './security.js';
import { logAudit } from '../audit/audit.service.js';
import { getPktIsoNow } from '../utils/time.js';
import { ALLOWED_THEMES } from '../db/seed.js';

export const authRouter = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

authRouter.post('/login', (req, res) => {
  const { username, password } = req.body ?? {};
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const db = getDb();
  const ip = getClientIp(req);
  const nowIso = getPktIsoNow();

  const user = db
    .prepare(
      `SELECT id, branch_id, username, full_name, role, phone, password_hash,
              preferred_theme, max_discount_pct, allowed_modules, can_view_cnic,
              is_active, failed_attempts, locked_until
       FROM users WHERE username = ? COLLATE NOCASE`
    )
    .get(String(username).trim()) as
    | {
        id: number;
        branch_id: number;
        username: string;
        full_name: string;
        role: UserRole;
        phone: string;
        password_hash: string;
        preferred_theme: string;
        max_discount_pct: number;
        allowed_modules?: string;
        can_view_cnic?: number;
        is_active: number;
        failed_attempts: number;
        locked_until: string | null;
      }
    | undefined;

  if (!user) {
    logAudit({
      actorName: String(username),
      actorRole: 'UNKNOWN',
      module: 'CORE',
      action: 'LOGIN_FAILED',
      entityType: 'AUTH',
      summary: `Failed login attempt for unknown username "${username}"`,
      ipAddress: ip,
    });
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({ error: 'Your account has been deactivated by the Owner.' });
    return;
  }

  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    const minsLeft = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
    res.status(423).json({
      error: `Account temporarily locked due to ${MAX_FAILED_ATTEMPTS} failed attempts. Try again in ${minsLeft} minute(s) or contact Owner.`,
    });
    return;
  }

  if (!verifyPassword(String(password), user.password_hash)) {
    const attempts = user.failed_attempts + 1;
    const lockUntil =
      attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_DURATION_MS).toISOString() : null;

    db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(
      attempts,
      lockUntil,
      user.id
    );

    logAudit({
      actorName: user.full_name,
      actorRole: user.role,
      branchId: user.branch_id,
      module: 'CORE',
      action: lockUntil ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
      entityType: 'USER',
      entityId: user.id,
      summary: lockUntil
        ? `Account locked after ${attempts} consecutive failed password attempts`
        : `Failed login attempt (${attempts}/${MAX_FAILED_ATTEMPTS})`,
      ipAddress: ip,
    });

    if (lockUntil) {
      res.status(423).json({
        error: `Account locked for 15 minutes after ${MAX_FAILED_ATTEMPTS} failed password attempts.`,
      });
      return;
    }

    res.status(401).json({
      error: `Invalid username or password. (${MAX_FAILED_ATTEMPTS - attempts} attempt(s) remaining before lock)`,
    });
    return;
  }

  // Successful login — reset lock counter
  db.prepare(
    'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?'
  ).run(nowIso, user.id);

  const token = signToken({ sub: user.id, role: user.role, branchId: user.branch_id });

  const authUser = {
    id: user.id,
    branchId: user.branch_id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    preferredTheme: user.preferred_theme,
    maxDiscountPct: user.max_discount_pct,
    allowedModules: parseAllowedModules(user.allowed_modules),
    canViewCnic: user.role === 'OWNER' || user.role === 'PARTNER' || Boolean(user.can_view_cnic),
  };

  logAudit({
    user: authUser,
    module: 'CORE',
    action: 'LOGIN_SUCCESS',
    entityType: 'USER',
    entityId: user.id,
    summary: `${user.full_name} logged in`,
    ipAddress: ip,
  });

  const modules = db.prepare('SELECT code, name, phase, description, is_enabled FROM modules ORDER BY phase').all();
  const clinic = {
    name: getSetting('clinic_name', 'Manzar General Clinic & Maternity Home', user.branch_id),
    subtitle: getSetting('clinic_subtitle', 'Medical ERP — Core + Pharmacy', user.branch_id),
    address: getSetting('clinic_address', '', user.branch_id),
    phone: getSetting('clinic_phone', '', user.branch_id),
    pharmacyLicenseNo: getSetting('pharmacy_license_no', '', user.branch_id),
    nearExpiryDays: Number(getSetting('near_expiry_days', '90', user.branch_id)),
    autoLogoutMinutes: Number(getSetting('auto_logout_minutes', '30', user.branch_id)),
    receiptFooter: getSetting('receipt_footer', '', user.branch_id),
    partnerName: getSetting('partner_name', 'Dr. Tariq (Partner)', user.branch_id),
    ownerSharePct: Number(getSetting('owner_share_pct', '50', user.branch_id)),
    partnerSharePct: Number(getSetting('partner_share_pct', '50', user.branch_id)),
  };

  res.json({ token, user: authUser, modules, clinic });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const u = req.user!;
  const modules = db.prepare('SELECT code, name, phase, description, is_enabled FROM modules ORDER BY phase').all();
  const clinic = {
    name: getSetting('clinic_name', 'Manzar General Clinic & Maternity Home', u.branchId),
    subtitle: getSetting('clinic_subtitle', 'Medical ERP — Core + Pharmacy', u.branchId),
    address: getSetting('clinic_address', '', u.branchId),
    phone: getSetting('clinic_phone', '', u.branchId),
    pharmacyLicenseNo: getSetting('pharmacy_license_no', '', u.branchId),
    nearExpiryDays: Number(getSetting('near_expiry_days', '90', u.branchId)),
    autoLogoutMinutes: Number(getSetting('auto_logout_minutes', '30', u.branchId)),
    receiptFooter: getSetting('receipt_footer', '', u.branchId),
    partnerName: getSetting('partner_name', 'Dr. Tariq (Partner)', u.branchId),
    ownerSharePct: Number(getSetting('owner_share_pct', '50', u.branchId)),
    partnerSharePct: Number(getSetting('partner_share_pct', '50', u.branchId)),
  };
  res.json({ user: u, modules, clinic });
});

// Persist any of the 10 Eye-Comfort Color Themes for the logged-in user
authRouter.patch('/theme', requireAuth, (req, res) => {
  const { theme } = req.body ?? {};
  if (!theme || !(ALLOWED_THEMES as readonly string[]).includes(String(theme))) {
    res.status(400).json({
      error: `Invalid theme. Allowed themes: ${ALLOWED_THEMES.join(', ')}`,
    });
    return;
  }

  const db = getDb();
  const prevTheme = req.user!.preferredTheme;
  db.prepare('UPDATE users SET preferred_theme = ?, updated_at = ? WHERE id = ?').run(
    String(theme),
    getPktIsoNow(),
    req.user!.id
  );

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'THEME_UPDATE',
    entityType: 'USER',
    entityId: req.user!.id,
    summary: `Changed UI color theme from "${prevTheme}" to "${theme}"`,
    before: { preferred_theme: prevTheme },
    after: { preferred_theme: String(theme) },
    ipAddress: getClientIp(req),
  });

  res.json({ theme: String(theme), ok: true });
});

authRouter.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (!currentPassword || !newPassword || String(newPassword).length < 6) {
    res.status(400).json({ error: 'Current password and new password (min 6 chars) required.' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(req.user!.id) as { password_hash: string };

  if (!verifyPassword(String(currentPassword), row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(String(newPassword)),
    getPktIsoNow(),
    req.user!.id
  );

  logAudit({
    user: req.user,
    module: 'CORE',
    action: 'PASSWORD_CHANGE',
    entityType: 'USER',
    entityId: req.user!.id,
    summary: `${req.user!.fullName} updated their password`,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});
