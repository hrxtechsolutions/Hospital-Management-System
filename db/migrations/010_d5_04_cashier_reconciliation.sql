-- 010_d5_04_cashier_reconciliation.sql
-- Idempotent D5-04 Cashier, Payment Intents, Sandbox Callbacks, Credit Notes, Receipts & Shifts

CREATE TABLE IF NOT EXISTS d5_patient_deposits (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  remaining_paise INTEGER NOT NULL,
  method TEXT NOT NULL,
  reference_no TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_credit_notes (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES d5_invoices(id),
  patient_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Issued',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_receipts (
  id TEXT PRIMARY KEY,
  receipt_no TEXT UNIQUE NOT NULL,
  invoice_id TEXT NOT NULL REFERENCES d5_invoices(id),
  payment_id TEXT,
  patient_id TEXT NOT NULL,
  method TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  previous_balance_paise INTEGER NOT NULL,
  remaining_balance_paise INTEGER NOT NULL,
  reference_no TEXT,
  cashier_id TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_payment_intents (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES d5_invoices(id),
  patient_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  provider TEXT NOT NULL DEFAULT 'SANDBOX',
  idempotency_key TEXT UNIQUE NOT NULL,
  provider_tx_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'Pending',
  callback_payload_json TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_cashier_shifts (
  id TEXT PRIMARY KEY,
  cashier_id TEXT NOT NULL,
  opening_cash_paise INTEGER NOT NULL DEFAULT 0,
  expected_cash_paise INTEGER NOT NULL DEFAULT 0,
  actual_cash_paise INTEGER,
  cash_difference_paise INTEGER,
  total_collections_paise INTEGER NOT NULL DEFAULT 0,
  total_refunds_paise INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Open',
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);
