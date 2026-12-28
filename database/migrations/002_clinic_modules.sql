-- Manzar General Clinic & Maternity Home — Medical ERP
-- Migration 002: Full Clinic & Maternity Home Modules (Phase 2)
-- Covers: OPD, Laboratory, Ultrasound, Operation/Surgery, Normal Delivery (SVD),
-- Nebulization, Unified Patient History Timeline, Dedicated Multi-Dept Udhaar,
-- Department Expenses & Partner Profit Sharing, Granular RBAC & CNIC Privacy.

PRAGMA foreign_keys = OFF;

-- ============================================================
-- 1. UPGRADE USERS TABLE FOR PARTNER & CLINIC ROLES + GRANULAR ACCESS
-- ============================================================
CREATE TABLE IF NOT EXISTS users_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('OWNER', 'PARTNER', 'PHARMACIST', 'PURCHASE_STAFF', 'RECEPTION_CLINIC')),
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  preferred_theme TEXT NOT NULL DEFAULT 'teal',
  max_discount_pct REAL NOT NULL DEFAULT 5.0,
  allowed_modules TEXT NOT NULL DEFAULT '',
  can_view_cnic INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  created_by INTEGER REFERENCES users_v2(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO users_v2 (
  id, branch_id, username, full_name, role, phone, password_hash,
  preferred_theme, max_discount_pct, allowed_modules, can_view_cnic,
  is_active, failed_attempts, locked_until, last_login_at, created_by, created_at, updated_at
)
SELECT
  id, branch_id, username, full_name, role, phone, password_hash,
  preferred_theme, max_discount_pct, '',
  CASE WHEN role = 'OWNER' THEN 1 ELSE 0 END,
  is_active, failed_attempts, locked_until, last_login_at, created_by, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_v2 RENAME TO users;

PRAGMA foreign_keys = ON;

-- ============================================================
-- 2. EXTEND PATIENTS TABLE WITH CNIC, GUARDIAN, ADDRESS, BLOOD GROUP, ALLERGIES
-- ============================================================
ALTER TABLE patients ADD COLUMN cnic TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN guardian_name TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN address TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN blood_group TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN allergies TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_patients_cnic ON patients(branch_id, cnic);

-- ============================================================
-- 3. EXTEND PAYMENTS TABLE WITH CLINIC RECORD & DEPARTMENT REFERENCE
-- ============================================================
ALTER TABLE payments ADD COLUMN clinic_record_id INTEGER;
ALTER TABLE payments ADD COLUMN department TEXT NOT NULL DEFAULT 'PHARMACY';

-- ============================================================
-- 4. UNIFIED CLINIC RECORDS TABLE (OPD, LAB, ULTRASOUND, OPERATION, SVD, NEBULIZATION, GENERAL_UDHAAR)
-- ============================================================
CREATE TABLE IF NOT EXISTS clinic_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  record_no TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL CHECK(department IN ('OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'GENERAL_UDHAAR')),
  visit_date TEXT NOT NULL,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL DEFAULT '',
  patient_cnic TEXT NOT NULL DEFAULT '',
  patient_age INTEGER,
  patient_gender TEXT NOT NULL DEFAULT 'Unspecified',
  title TEXT NOT NULL,
  doctor_name TEXT NOT NULL DEFAULT 'Dr. Manzar',
  charges REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  net_charges REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_amount REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'CASH' CHECK(payment_method IN ('CASH', 'EASYPAISA', 'JAZZCASH', 'BANK', 'CREDIT')),
  payment_status TEXT NOT NULL DEFAULT 'PAID' CHECK(payment_status IN ('PAID', 'PARTIAL', 'UNPAID')),
  details_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  is_deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  deleted_by INTEGER REFERENCES users(id),
  entered_by INTEGER NOT NULL REFERENCES users(id),
  entered_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clinic_records_dept_date ON clinic_records(branch_id, department, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_clinic_records_patient ON clinic_records(branch_id, patient_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_clinic_records_due ON clinic_records(branch_id, due_amount);

-- ============================================================
-- 5. DEPARTMENT-WISE EXPENSES TABLE (FOR TRUE NET PROFIT & PARTNER SETTLEMENT)
-- ============================================================
CREATE TABLE IF NOT EXISTS clinic_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id INTEGER NOT NULL DEFAULT 1 REFERENCES branches(id),
  expense_date TEXT NOT NULL,
  department TEXT NOT NULL CHECK(department IN ('PHARMACY', 'OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'GENERAL_CLINIC')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  paid_to TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'CASH',
  notes TEXT NOT NULL DEFAULT '',
  is_deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  deleted_by INTEGER REFERENCES users(id),
  entered_by INTEGER NOT NULL REFERENCES users(id),
  entered_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clinic_expenses_date ON clinic_expenses(branch_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_clinic_expenses_dept ON clinic_expenses(branch_id, department, expense_date DESC);

-- ============================================================
-- 6. ACTIVATE ALL PHASE 2 CLINIC & MATERNITY MODULES IN REGISTRY
-- ============================================================
INSERT OR REPLACE INTO modules (code, name, phase, description, is_enabled, enabled_at) VALUES
  ('PHARMACY', 'Pharmacy & Stock ERP', 1, 'FEFO POS billing, A-Z multi-batch inventory, purchases, returns & cash closing', 1, datetime('now')),
  ('OPD', 'OPD Management', 2, 'Outpatient Parchi, symptoms, diagnosis, structured Rx prescriptions & visit history', 1, datetime('now')),
  ('LAB', 'Laboratory Management', 2, 'Multi-test lab billing, per-test charges, test results & daily/weekly/monthly reports', 1, datetime('now')),
  ('ULTRASOUND', 'Ultrasound Management', 2, 'Obstetric, pelvic & abdominal ultrasound scans, findings & revenue tracking', 1, datetime('now')),
  ('OPERATION', 'Operation / Surgery Management', 2, 'Surgeries, CNIC records, surgeon notes, agreed/paid/due tracking & surgical history', 1, datetime('now')),
  ('SVD', 'Normal Delivery (SVD) Management', 2, 'Spontaneous Vaginal Delivery & maternity records, baby details, charges & monthly reports', 1, datetime('now')),
  ('NEBULIZATION', 'Nebulization Management', 2, 'Nebulization sessions, solution tracking, per-session fees & daily/monthly reports', 1, datetime('now')),
  ('PATIENTS', 'Unified Patient History Timeline', 2, 'Complete chronological patient timeline linking Pharmacy, OPD, Lab, Ultrasound, Surgery & SVD', 1, datetime('now')),
  ('UDHAAR', 'Credit / Udhaar Khata', 2, 'Centralized multi-department receivable ledger with installment recovery history', 1, datetime('now')),
  ('EXPENSES', 'Expenses & Partner Net Profit', 2, 'Department-wise expenses, combined financial report & Owner/Partner monthly profit split', 1, datetime('now'));
