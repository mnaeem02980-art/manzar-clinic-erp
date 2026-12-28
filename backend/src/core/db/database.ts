import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../../../');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'database', 'migrations');

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string = process.env.ERP_DB_PATH || path.join(DATA_DIR, 'manzar_clinic_erp.db');

export function getDbPath(): string {
  return currentDbPath;
}

export function setDbPath(p: string): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  currentDbPath = p;
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(currentDbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(currentDbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');

  runMigrations(db);
  dbInstance = db;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      filename TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  if (!fs.existsSync(MIGRATIONS_DIR)) return;
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied = new Set(
    (db.prepare('SELECT filename FROM _migrations').all() as Array<{ filename: string }>).map(
      (r) => r.filename
    )
  );

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    db.exec(sql);
    db.prepare('INSERT INTO _migrations (filename) VALUES (?)').run(file);
  }
}

// Atomic ACID Transaction wrapper using BEGIN IMMEDIATE (prevents concurrent counter oversell races)
export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors if already rolled back
    }
    throw err;
  }
}

export function getSetting(key: string, fallback = '', branchId = 1): string {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM settings WHERE branch_id = ? AND key = ?')
    .get(branchId, key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string, branchId = 1): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO settings (branch_id, key, value, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(branch_id, key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(branchId, key, value);
}
