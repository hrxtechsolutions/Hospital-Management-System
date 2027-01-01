-- 007_d5_ops_tables.sql
-- Idempotent creation of D5 Operations tables used by server/d5-routes.mjs
-- Safe to run after 006_d1_04_rbac_scope_breakglass.sql

CREATE TABLE IF NOT EXISTS d5_finance_transactions (
  id TEXT PRIMARY KEY,
  kind TEXT,
  category TEXT,
  department TEXT,
  amount_cents INTEGER,
  payment_method TEXT,
  reference_id TEXT,
  description TEXT,
  tx_date TEXT,
  status TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_insurance_claims (
  id TEXT PRIMARY KEY,
  patient_id TEXT,
  provider_name TEXT,
  policy_number TEXT,
  bill_id TEXT,
  claim_amount_cents INTEGER,
  approved_amount_cents INTEGER,
  status TEXT,
  notes TEXT,
  submitted_at TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_diet_plans (
  id TEXT PRIMARY KEY,
  patient_id TEXT,
  diet_type TEXT,
  allergies TEXT,
  restrictions TEXT,
  meals_json TEXT,
  doctor_instructions TEXT,
  status TEXT,
  updated_at TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_kitchen_inventory (
  id TEXT PRIMARY KEY,
  item_name TEXT,
  quantity INTEGER,
  unit TEXT,
  expiry_date TEXT,
  wastage_qty INTEGER,
  status TEXT
);

CREATE TABLE IF NOT EXISTS d5_housekeeping_tasks (
  id TEXT PRIMARY KEY,
  location TEXT,
  task_type TEXT,
  priority TEXT,
  assigned_staff TEXT,
  patient_id TEXT,
  status TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_laundry_requests (
  id TEXT PRIMARY KEY,
  ward TEXT,
  item_type TEXT,
  quantity INTEGER,
  disinfection_status TEXT,
  status TEXT,
  damaged_qty INTEGER,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_maintenance_requests (
  id TEXT PRIMARY KEY,
  asset_name TEXT,
  category TEXT,
  location TEXT,
  issue TEXT,
  technician TEXT,
  warranty_until TEXT,
  status TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_assets (
  id TEXT PRIMARY KEY,
  name TEXT,
  category TEXT,
  purchase_date TEXT,
  purchase_cost_cents INTEGER,
  vendor TEXT,
  department TEXT,
  location TEXT,
  warranty_until TEXT,
  depreciation_rate NUMERIC,
  lifecycle_status TEXT,
  maintenance_history TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_security_logs (
  id TEXT PRIMARY KEY,
  log_type TEXT,
  subject_name TEXT,
  patient_id TEXT,
  ward TEXT,
  pass_code TEXT,
  status TEXT,
  notes TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_logistics_requests (
  id TEXT PRIMARY KEY,
  req_type TEXT,
  department TEXT,
  item_or_vehicle TEXT,
  driver_name TEXT,
  quantity INTEGER,
  status TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_waste_logs (
  id TEXT PRIMARY KEY,
  waste_type TEXT,
  category TEXT,
  quantity_kg NUMERIC,
  department TEXT,
  storage_location TEXT,
  vendor_name TEXT,
  status TEXT,
  compliance_ref TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);
