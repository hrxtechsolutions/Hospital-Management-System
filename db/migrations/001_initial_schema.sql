-- 001_initial_schema.sql
-- Canonical initial schema for niramio Hospital Management System (Neon Postgres 18)
-- Safe & idempotent: all tables use CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category_id INTEGER NOT NULL,
  category_name TEXT NOT NULL,
  workflow TEXT NOT NULL,
  records TEXT NOT NULL,
  module_link TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS locations (
  name TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  allowed_roles TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  dob TEXT,
  blood TEXT,
  allergies TEXT,
  conditions TEXT,
  emergency TEXT,
  insurance TEXT,
  address TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doctors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  days TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  location TEXT,
  visit_date TEXT NOT NULL,
  visit_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Confirmed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS consultations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  diagnosis TEXT,
  visit_date TEXT,
  subjective TEXT,
  objective TEXT,
  plan TEXT,
  followup TEXT,
  notes TEXT,
  prescription TEXT,
  lab_order TEXT,
  status TEXT NOT NULL DEFAULT 'Completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nursing_vitals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  pressure TEXT,
  pulse TEXT,
  temperature TEXT,
  oxygen TEXT,
  recorded_date TEXT,
  status TEXT NOT NULL DEFAULT 'Recorded',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_orders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  ordered_date TEXT,
  result TEXT,
  reference_range TEXT,
  flag TEXT,
  consultation TEXT,
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pharmacy_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  patient_id TEXT,
  stock_ref TEXT,
  quantity INTEGER NOT NULL DEFAULT 0,
  batch TEXT,
  expiry_date TEXT,
  dispensed_date TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admissions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  ward TEXT,
  patient_id TEXT,
  admitted_date TEXT,
  from_bed TEXT,
  to_bed TEXT,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'Vacant',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS billing_records (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  total_cents INTEGER,
  paid_cents INTEGER,
  amount_cents INTEGER,
  method TEXT,
  bill_ref TEXT,
  items TEXT,
  reason TEXT,
  refunded_cents INTEGER,
  record_date TEXT,
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  approver TEXT NOT NULL,
  auto_next_step TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Waiting',
  updated_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stored_files (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  size_label TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  location TEXT,
  uploaded_at DATE NOT NULL DEFAULT CURRENT_DATE,
  expires_at DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '180 days'),
  content_base64 TEXT,
  mime_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGSERIAL PRIMARY KEY,
  role TEXT NOT NULL,
  event TEXT NOT NULL,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helpful read indexes for location/status/expiry queries
CREATE INDEX IF NOT EXISTS idx_departments_category ON departments (category_id);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date ON appointments (doctor_id, visit_date);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments (patient_id);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals (status);
CREATE INDEX IF NOT EXISTS idx_stored_files_expires_at ON stored_files (expires_at);
CREATE INDEX IF NOT EXISTS idx_activity_logs_logged_at ON activity_logs (logged_at DESC);
