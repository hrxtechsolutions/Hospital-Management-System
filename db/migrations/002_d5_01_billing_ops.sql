-- D5-01: Tariffs, Charge Events, Invoices, Payers, Financial Clearance, Meal Contracts, Facility Work Orders
-- All monetary values stored in integer minor units (paise for INR).

CREATE TABLE IF NOT EXISTS d5_tariffs (
  id TEXT PRIMARY KEY,
  service_code TEXT NOT NULL UNIQUE,
  service_name TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_charge_events (
  id TEXT PRIMARY KEY,
  encounter_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  tariff_id TEXT REFERENCES d5_tariffs(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  status TEXT NOT NULL DEFAULT 'Posted',
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (source_type, source_id)
);

CREATE TABLE IF NOT EXISTS d5_invoices (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  encounter_id TEXT NOT NULL,
  subtotal_paise INTEGER NOT NULL DEFAULT 0,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  tax_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL DEFAULT 0,
  paid_paise INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Open',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_invoice_lines (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES d5_invoices(id),
  charge_event_id TEXT NOT NULL REFERENCES d5_charge_events(id),
  description TEXT NOT NULL,
  amount_paise INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS d5_payers (
  id TEXT PRIMARY KEY,
  payer_type TEXT NOT NULL,
  name TEXT NOT NULL,
  policy_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_financial_clearances (
  id TEXT PRIMARY KEY,
  encounter_id TEXT NOT NULL UNIQUE,
  patient_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  notes TEXT,
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_meal_contracts (
  id TEXT PRIMARY KEY,
  vendor_name TEXT NOT NULL,
  meal_plan TEXT NOT NULL,
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  valid_from DATE NOT NULL,
  valid_to DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_facility_work_orders (
  id TEXT PRIMARY KEY,
  department TEXT NOT NULL,
  source_module TEXT NOT NULL,
  source_id TEXT,
  title TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Normal',
  assigned_to TEXT,
  status TEXT NOT NULL DEFAULT 'Open',
  created_at TIMESTAMP DEFAULT NOW()
);
