-- Manzar General Clinic & Maternity Home — Medical ERP
-- Migration 001: Core Layer + Pharmacy Module (Phase 1)
-- Multi-branch ready (branch_id), Soft-delete only, Append-only Audit Log, Stock Movement Ledger

PRAGMA foreign_keys = ON;

-- ============================================================
-- 1. CORE LAYER TABLES (Shared across all future modules)
-- ============================================================

CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  pharmacy_license_no TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS modules (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phase INTEGER NOT NULL,
  description TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 0,
  enabled_at TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(branch_id, key)
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('OWNER', 'PHARMACIST', 'PURCHASE_STAFF')),
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  preferred_theme TEXT NOT NULL DEFAULT 'teal',
  max_discount_pct REAL NOT NULL DEFAULT 5.0,
  is_active INTEGER NOT NULL DEFAULT 1,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  patient_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'Unspecified',
  age INTEGER,
  balance_due REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(branch_id, phone);
CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(branch_id, full_name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  user_id INTEGER REFERENCES users(id),
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(branch_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_module ON audit_logs(branch_id, module, created_at DESC);

-- Tamper-proof Audit Log Enforcement (Nobody — not even Owner — can UPDATE or DELETE audit records)
CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'Audit logs are immutable and cannot be modified');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'Audit logs are immutable and cannot be deleted');
END;

-- Unified Invoice & Payment model (Pharmacy, OPD, Lab, Maternity)
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  invoice_no TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL DEFAULT 'PHARMACY' CHECK(module IN ('PHARMACY', 'OPD', 'LAB', 'MATERNITY')),
  sale_type TEXT NOT NULL DEFAULT 'RETAIL' CHECK(sale_type IN ('RETAIL', 'INTERNAL_USE')),
  sale_date TEXT NOT NULL, -- YYYY-MM-DD in Asia/Karachi
  patient_id INTEGER REFERENCES patients(id),
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  customer_phone TEXT NOT NULL DEFAULT '',
  subtotal REAL NOT NULL DEFAULT 0,
  discount_pct REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  net_total REAL NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  total_profit REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_amount REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'PAID' CHECK(payment_status IN ('PAID', 'PARTIAL', 'UNPAID', 'CANCELLED', 'INTERNAL')),
  payment_method TEXT NOT NULL DEFAULT 'CASH' CHECK(payment_method IN ('CASH', 'EASYPAISA', 'JAZZCASH', 'BANK', 'CREDIT', 'INTERNAL')),
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(branch_id, module, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_staff ON invoices(branch_id, created_by, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_patient ON invoices(branch_id, patient_id);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  invoice_id INTEGER REFERENCES invoices(id),
  patient_id INTEGER REFERENCES patients(id),
  amount REAL NOT NULL,
  method TEXT NOT NULL DEFAULT 'CASH',
  direction TEXT NOT NULL DEFAULT 'IN' CHECK(direction IN ('IN', 'REFUND')),
  payment_date TEXT NOT NULL,
  reference_note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(branch_id, payment_date DESC);

-- ============================================================
-- 2. PHARMACY MODULE TABLES (Phase 1)
-- ============================================================

CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  name TEXT NOT NULL COLLATE NOCASE,
  short_code TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(branch_id, name)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  name TEXT NOT NULL COLLATE NOCASE,
  contact_person TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  balance_payable REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(branch_id, name)
);

CREATE TABLE IF NOT EXISTS medicines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  name TEXT NOT NULL,
  generic_name TEXT NOT NULL DEFAULT '',
  strength TEXT NOT NULL DEFAULT '',
  dosage_form TEXT NOT NULL DEFAULT 'Tablet',
  category TEXT NOT NULL DEFAULT 'MEDICINE' CHECK(category IN ('MEDICINE', 'SURGICAL', 'OTHER')),
  company_id INTEGER NOT NULL REFERENCES companies(id),
  normalized_key TEXT NOT NULL,
  base_unit TEXT NOT NULL DEFAULT 'Tablet',
  strip_unit TEXT NOT NULL DEFAULT 'Strip',
  box_unit TEXT NOT NULL DEFAULT 'Box',
  units_per_strip INTEGER NOT NULL DEFAULT 10,
  strips_per_box INTEGER NOT NULL DEFAULT 10,
  min_stock_level INTEGER NOT NULL DEFAULT 20, -- in base units
  rack_no TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL DEFAULT '',
  is_controlled INTEGER NOT NULL DEFAULT 0,
  is_fridge_item INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  merged_into_id INTEGER REFERENCES medicines(id),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(branch_id, normalized_key)
);
CREATE INDEX IF NOT EXISTS idx_medicines_name_az ON medicines(branch_id, is_active, name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_medicines_generic ON medicines(branch_id, generic_name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_no TEXT NOT NULL COLLATE NOCASE,
  expiry_date TEXT NOT NULL, -- YYYY-MM-DD
  qty_base INTEGER NOT NULL DEFAULT 0 CHECK(qty_base >= 0),
  purchase_price_base REAL NOT NULL DEFAULT 0,
  sale_price_base REAL NOT NULL DEFAULT 0,
  supplier_id INTEGER REFERENCES suppliers(id),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(branch_id, medicine_id, batch_no)
);
CREATE INDEX IF NOT EXISTS idx_batches_fefo ON batches(branch_id, medicine_id, expiry_date ASC);
CREATE INDEX IF NOT EXISTS idx_batches_expiry ON batches(branch_id, expiry_date ASC);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  purchase_no TEXT NOT NULL UNIQUE,
  supplier_invoice_no TEXT NOT NULL DEFAULT '',
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  purchase_date TEXT NOT NULL,
  subtotal REAL NOT NULL DEFAULT 0,
  trade_discount_amount REAL NOT NULL DEFAULT 0,
  net_total REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_amount REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'PAID' CHECK(payment_status IN ('PAID', 'PARTIAL', 'UNPAID')),
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_purchases_date ON purchases(branch_id, purchase_date DESC);

CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id),
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER NOT NULL REFERENCES batches(id),
  batch_no TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  unit_type TEXT NOT NULL DEFAULT 'BOX' CHECK(unit_type IN ('BASE', 'STRIP', 'BOX')),
  qty_paid_units REAL NOT NULL,
  bonus_units REAL NOT NULL DEFAULT 0,
  qty_base_total INTEGER NOT NULL,
  cost_per_unit REAL NOT NULL,
  trade_discount_pct REAL NOT NULL DEFAULT 0,
  effective_cost_base REAL NOT NULL,
  sale_price_base REAL NOT NULL,
  line_total REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  purchase_id INTEGER REFERENCES purchases(id),
  amount REAL NOT NULL,
  method TEXT NOT NULL DEFAULT 'CASH',
  payment_date TEXT NOT NULL,
  reference_note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  medicine_name_snapshot TEXT NOT NULL,
  company_name_snapshot TEXT NOT NULL DEFAULT '',
  batch_id INTEGER NOT NULL REFERENCES batches(id),
  batch_no_snapshot TEXT NOT NULL,
  expiry_date_snapshot TEXT NOT NULL,
  sell_unit TEXT NOT NULL DEFAULT 'STRIP' CHECK(sell_unit IN ('BASE', 'STRIP', 'BOX')),
  qty_input REAL NOT NULL,
  qty_base INTEGER NOT NULL,
  unit_sale_price REAL NOT NULL,
  sale_price_base REAL NOT NULL,
  cost_price_base REAL NOT NULL,
  line_total REAL NOT NULL,
  line_cost REAL NOT NULL,
  line_profit REAL NOT NULL,
  returned_qty_base INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sale_items_invoice ON sale_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_medicine ON sale_items(medicine_id);

CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER NOT NULL REFERENCES batches(id),
  movement_type TEXT NOT NULL CHECK(movement_type IN (
    'OPENING', 'PURCHASE', 'BONUS', 'SALE', 'INTERNAL_USE',
    'CUSTOMER_RETURN', 'SALE_CANCEL', 'SUPPLIER_RETURN',
    'ADJUSTMENT', 'EXPIRED_WRITE_OFF', 'MERGE_TRANSFER'
  )),
  qty_delta_base INTEGER NOT NULL,
  balance_after_base INTEGER NOT NULL,
  unit_cost_base REAL NOT NULL DEFAULT 0,
  ref_type TEXT NOT NULL DEFAULT '',
  ref_id TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stock_mov_med ON stock_movements(branch_id, medicine_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_mov_batch ON stock_movements(branch_id, batch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_mov_created ON stock_movements(branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS held_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  label TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  request_type TEXT NOT NULL CHECK(request_type IN (
    'CUSTOMER_RETURN', 'SALE_CANCEL', 'STOCK_ADJUSTMENT',
    'SUPPLIER_RETURN', 'EXPIRED_WRITE_OFF'
  )),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED')),
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  summary TEXT NOT NULL,
  reason TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  requested_by INTEGER NOT NULL REFERENCES users(id),
  requested_at TEXT NOT NULL,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approval_requests(branch_id, status, requested_at DESC);

CREATE TABLE IF NOT EXISTS stock_audits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  audit_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  total_items_checked INTEGER NOT NULL DEFAULT 0,
  mismatch_count INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_audit_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id INTEGER NOT NULL REFERENCES stock_audits(id),
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER NOT NULL REFERENCES batches(id),
  system_qty_base INTEGER NOT NULL,
  physical_qty_base INTEGER NOT NULL,
  variance_base INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_closings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  closing_date TEXT NOT NULL,
  shift_name TEXT NOT NULL DEFAULT 'Full Day',
  staff_id INTEGER NOT NULL REFERENCES users(id),
  total_sales REAL NOT NULL DEFAULT 0,
  cash_sales REAL NOT NULL DEFAULT 0,
  udhaar_sales REAL NOT NULL DEFAULT 0,
  due_collections REAL NOT NULL DEFAULT 0,
  refunds_total REAL NOT NULL DEFAULT 0,
  expected_cash REAL NOT NULL DEFAULT 0,
  counted_cash REAL NOT NULL DEFAULT 0,
  variance REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  verified_by INTEGER REFERENCES users(id),
  verified_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_daily_closings_date ON daily_closings(branch_id, closing_date DESC);
