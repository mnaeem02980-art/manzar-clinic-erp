import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/database.js';

export type UserRole = 'OWNER' | 'PARTNER' | 'PHARMACIST' | 'PURCHASE_STAFF' | 'RECEPTION_CLINIC';

export interface AuthUser {
  id: number;
  branchId: number;
  username: string;
  fullName: string;
  role: UserRole;
  preferredTheme: string;
  maxDiscountPct: number;
  allowedModules?: string[];
  canViewCnic?: boolean;
}

export function parseAllowedModules(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
  }
}

export function maskCnicForUser(cnic: string | null | undefined, user?: AuthUser): string {
  const clean = String(cnic || '').trim();
  if (!clean) return '';
  if (user && (user.role === 'OWNER' || user.role === 'PARTNER' || user.canViewCnic)) {
    return clean;
  }
  return `*****-*******-${clean.slice(-1)}`;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const JWT_SECRET =
  process.env.ERP_JWT_SECRET || 'manzar-clinic-erp-local-secret-key-2026-ahmedpur-sial';
const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 hours max session

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexKey] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(hexKey, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

export function signToken(payload: { sub: number; role: UserRole; branchId: number }): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(
    JSON.stringify({ ...payload, iat: now, exp: now + TOKEN_TTL_SECONDS })
  );
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(sig)}`;
}

export function verifyToken(
  token: string
): { sub: number; role: UserRole; branchId: number; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = base64UrlEncode(
      crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  let token = '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (typeof req.query.token === 'string' && req.query.token.length > 0) {
    // Allow token query param strictly for direct file download links (Excel/PDF/Backup)
    token = req.query.token;
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    return;
  }

  const db = getDb();
  const user = db
    .prepare(
      `SELECT id, branch_id, username, full_name, role, preferred_theme, max_discount_pct,
              allowed_modules, can_view_cnic, is_active
       FROM users WHERE id = ?`
    )
    .get(decoded.sub) as
    | {
        id: number;
        branch_id: number;
        username: string;
        full_name: string;
        role: UserRole;
        preferred_theme: string;
        max_discount_pct: number;
        allowed_modules?: string;
        can_view_cnic?: number;
        is_active: number;
      }
    | undefined;

  if (!user || !user.is_active) {
    res.status(401).json({ error: 'Account is inactive or deactivated. Contact Owner.' });
    return;
  }

  req.user = {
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
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}. Your role: ${req.user.role}.`,
      });
      return;
    }
    next();
  };
}
