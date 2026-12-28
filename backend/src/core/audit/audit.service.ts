import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole, type AuthUser } from '../auth/security.js';
import { getPktIsoNow } from '../utils/time.js';

export interface AuditEntryInput {
  user?: AuthUser | null;
  actorName?: string;
  actorRole?: string;
  branchId?: number;
  module: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  summary: string;
  before?: unknown;
  after?: unknown;
  ipAddress?: string;
}

export function logAudit(entry: AuditEntryInput): void {
  const db = getDb();
  const now = getPktIsoNow();
  db.prepare(
    `INSERT INTO audit_logs (
       branch_id, user_id, actor_name, actor_role, module, action,
       entity_type, entity_id, summary, before_json, after_json, ip_address, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.branchId ?? entry.user?.branchId ?? 1,
    entry.user?.id ?? null,
    entry.actorName ?? entry.user?.fullName ?? 'System',
    entry.actorRole ?? entry.user?.role ?? 'SYSTEM',
    entry.module,
    entry.action,
    entry.entityType,
    entry.entityId !== undefined ? String(entry.entityId) : '',
    entry.summary,
    entry.before !== undefined ? JSON.stringify(entry.before) : null,
    entry.after !== undefined ? JSON.stringify(entry.after) : null,
    entry.ipAddress ?? '127.0.0.1',
    now
  );
}

export const auditRouter = Router();

// Owner-only immutable audit trail viewer
auditRouter.get('/', requireAuth, requireRole('OWNER'), (req, res) => {
  const db = getDb();
  const { userId, module, action, from, to, search, limit } = req.query;
  const clauses: string[] = ['branch_id = ?'];
  const params: Array<string | number> = [req.user!.branchId];

  if (userId && userId !== 'ALL') {
    clauses.push('user_id = ?');
    params.push(Number(userId));
  }
  if (module && module !== 'ALL') {
    clauses.push('module = ?');
    params.push(String(module));
  }
  if (action && action !== 'ALL') {
    clauses.push('action = ?');
    params.push(String(action));
  }
  if (from) {
    clauses.push('substr(created_at, 1, 10) >= ?');
    params.push(String(from));
  }
  if (to) {
    clauses.push('substr(created_at, 1, 10) <= ?');
    params.push(String(to));
  }
  if (search) {
    clauses.push('(summary LIKE ? OR actor_name LIKE ? OR entity_id LIKE ?)');
    const q = `%${String(search)}%`;
    params.push(q, q, q);
  }

  const lim = Math.min(Math.max(Number(limit) || 150, 1), 500);
  const rows = db
    .prepare(
      `SELECT id, user_id, actor_name, actor_role, module, action, entity_type, entity_id,
              summary, before_json, after_json, ip_address, created_at
       FROM audit_logs
       WHERE ${clauses.join(' AND ')}
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(...params, lim);

  res.json({ logs: rows });
});
