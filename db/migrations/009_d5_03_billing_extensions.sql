-- 009_d5_03_billing_extensions.sql
-- Idempotent D5-03 Finance & Support extensions:
-- Service categories, OPD/IPD billing metadata, estimates, packages, discount approvals & overrides

ALTER TABLE d5_tariffs
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'General',
  ADD COLUMN IF NOT EXISTS subcategory TEXT DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE d5_charge_events
  ADD COLUMN IF NOT EXISTS tariff_version INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS service_code TEXT,
  ADD COLUMN IF NOT EXISTS billing_type TEXT DEFAULT 'OPD',
  ADD COLUMN IF NOT EXISTS room_bed_ref TEXT,
  ADD COLUMN IF NOT EXISTS period_start DATE,
  ADD COLUMN IF NOT EXISTS period_end DATE,
  ADD COLUMN IF NOT EXISTS package_id TEXT,
  ADD COLUMN IF NOT EXISTS original_amount_paise INTEGER,
  ADD COLUMN IF NOT EXISTS discount_paise INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS override_reason TEXT;

ALTER TABLE d5_invoices
  ADD COLUMN IF NOT EXISTS package_adjustment_paise INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reconciliation_status TEXT DEFAULT 'Open';

CREATE TABLE IF NOT EXISTS d5_estimates (
  id TEXT PRIMARY KEY,
  estimate_type TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  encounter_id TEXT,
  package_id TEXT,
  items_json TEXT NOT NULL DEFAULT '[]',
  subtotal_paise INTEGER NOT NULL DEFAULT 0,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  tax_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL DEFAULT 0,
  valid_until DATE,
  status TEXT NOT NULL DEFAULT 'Draft',
  approved_by TEXT,
  converted_invoice_id TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_packages (
  id TEXT PRIMARY KEY,
  package_code TEXT NOT NULL,
  name TEXT NOT NULL,
  applicability TEXT NOT NULL DEFAULT 'BOTH',
  version INTEGER NOT NULL DEFAULT 1,
  price_paise INTEGER NOT NULL,
  included_services_json TEXT NOT NULL DEFAULT '[]',
  excluded_services_json TEXT NOT NULL DEFAULT '[]',
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_d5_packages_code_ver ON d5_packages (package_code, version);

CREATE TABLE IF NOT EXISTS d5_discount_approvals (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  discount_type TEXT NOT NULL,
  discount_value INTEGER NOT NULL,
  original_amount_paise INTEGER NOT NULL,
  discount_paise INTEGER NOT NULL,
  final_amount_paise INTEGER NOT NULL,
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);
