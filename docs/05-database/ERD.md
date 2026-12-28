# Database ERD & Schema Design — Manzar Clinic ERP

> **Role:** R08 — Database Engineer
> **Tareekh:** 24 Dec 2026 · **Version:** 1.0
> **Key Rules:**
> - `branch_id` included on every transactional/master table (5-year multi-branch readiness — R-G4)
> - **Soft-delete only** (`is_active`, `deleted_at`) — past sales records stay intact forever even if stock = 0
> - **Append-only `audit_logs`** enforced at DB trigger level (`RAISE(ABORT)` on `UPDATE` or `DELETE`)
> - **Stock Movement Ledger** (`stock_movements`) records every IN/OUT change (`OPENING`, `PURCHASE`, `BONUS`, `SALE`, `INTERNAL_USE`, `CUSTOMER_RETURN`, `SALE_CANCEL`, `SUPPLIER_RETURN`, `ADJUSTMENT`, `EXPIRED_WRITE_OFF`)
> - **Unified Billing (`invoices` + `payments`)** with `module = 'PHARMACY' | 'OPD' | 'LAB' | 'MATERNITY'`

```mermaid
erDiagram
    branches ||--o{ users : has
    branches ||--o{ patients : has
    branches ||--o{ medicines : has
    branches ||--o{ suppliers : has
    branches ||--o{ invoices : has

    users ||--o{ audit_logs : performs
    users ||--o{ invoices : creates
    users ||--o{ purchases : enters
    users ||--o{ approval_requests : requests

    companies ||--o{ medicines : manufactures
    medicines ||--o{ batches : has
    suppliers ||--o{ purchases : supplies
    purchases ||--o{ purchase_items : contains
    batches ||--o{ purchase_items : stocked_by

    patients ||--o{ invoices : billed_to
    invoices ||--o{ sale_items : contains
    batches ||--o{ sale_items : deducted_from
    invoices ||--o{ payments : paid_by

    batches ||--o{ stock_movements : tracked_in
    medicines ||--o{ stock_movements : summarized_in
    suppliers ||--o{ supplier_payments : paid_via
    users ||--o{ daily_closings : closes
```

## Core Tables (Shared across all Modules)
- `branches` — Default `branch_id = 1` (Manzar General Clinic & Maternity Home, Ahmedpur Sial)
- `modules` — `PHARMACY` (enabled=1), `OPD` (enabled=0), `LAB` (enabled=0), `MATERNITY` (enabled=0)
- `settings` — Clinic name, address, phone, pharmacy license #, default near-expiry days (`90`), default max staff discount % (`5`), default theme (`teal`)
- `users` — `id, branch_id, username, full_name, role (OWNER|PHARMACIST|PURCHASE_STAFF), password_hash, preferred_theme, is_active, failed_attempts, locked_until, max_discount_pct`
- `patients` — `id, branch_id, patient_code, full_name, phone, gender, age, balance_due, notes` (shared family phone allowed)
- `invoices` — `id, branch_id, invoice_no (PH-2026-000001), module, sale_type (RETAIL|INTERNAL_USE), patient_id, customer_name, customer_phone, subtotal, discount_amount, tax_amount, net_total, paid_amount, due_amount, payment_status (PAID|PARTIAL|UNPAID|CANCELLED), payment_method, notes, created_by, created_at`
- `payments` — `id, branch_id, invoice_id, patient_id, amount, method, direction (IN|REFUND), reference_note, created_by, created_at`
- `audit_logs` — `id, branch_id, user_id, actor_name, actor_role, module, action, entity_type, entity_id, summary, before_json, after_json, ip_address, created_at` (**DB triggers block UPDATE & DELETE**)

## Pharmacy Module Tables (Phase 1)
- `companies` — Manufacturer master (GSK, Getz, Searle, Sami, Hilton, Abbott, etc.)
- `suppliers` — Distributors master + opening/current payable tracking
- `medicines` — Unique normalized key `(branch_id, normalized_key)` preventing duplicates; `name, generic_name, strength, dosage_form, category (MEDICINE|SURGICAL|OTHER), company_id, base_unit, strip_unit, box_unit, units_per_strip, strips_per_box, min_stock_level, rack_no, is_controlled, is_fridge_item, is_active`
- `batches` — `id, branch_id, medicine_id, batch_no, expiry_date, qty_base, purchase_price_base, sale_price_base, mrp_box, supplier_id, is_active`
- `purchases` & `purchase_items` — Multi-item supplier invoices with `qty_units`, `bonus_qty`, `trade_discount_pct`, effective cost calculation
- `supplier_payments` — Payments made to suppliers for Supplier Ledger
- `sale_items` — `invoice_id, medicine_id, medicine_name_snapshot, batch_id, batch_no_snapshot, sell_unit, qty_input, qty_base, unit_sale_price, unit_cost_base, line_total, line_cost, line_profit, returned_qty_base`
- `stock_movements` — Immutable ledger of every stock delta (`qty_delta_base`, `balance_after_base`, `movement_type`, `ref_type`, `ref_id`, `reason`, `created_by`, `created_at`)
- `held_bills` — Rush-hour Hold / Resume POS bills
- `approval_requests` — Pending Owner approvals (`CUSTOMER_RETURN`, `SALE_CANCEL`, `STOCK_ADJUSTMENT`, `SUPPLIER_RETURN`, `EXPIRED_WRITE_OFF`, `PRICE_OVERRIDE`)
- `stock_audits` & `stock_audit_items` — Physical stock count vs system stock mismatch reports
- `daily_closings` — Staff shift cash closing (`expected_cash`, `counted_cash`, `variance`, `verified_by`)
