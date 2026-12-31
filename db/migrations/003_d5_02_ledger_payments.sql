-- D5-02: Payer FK on Invoices, Dedicated Payments Table, and Double-Entry Ledger (Integer Paise)

ALTER TABLE d5_invoices
  ADD COLUMN IF NOT EXISTS payer_id TEXT REFERENCES d5_payers(id);

CREATE TABLE IF NOT EXISTS d5_payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES d5_invoices(id),
  payer_id TEXT REFERENCES d5_payers(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  method TEXT NOT NULL,
  reference_no TEXT,
  status TEXT NOT NULL DEFAULT 'Completed',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS d5_ledger_entries (
  id TEXT PRIMARY KEY,
  tx_group_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
  account_code TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_d5_payments_invoice ON d5_payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_d5_ledger_tx_group ON d5_ledger_entries(tx_group_id);
