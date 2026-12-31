-- D5-01 & D5-02 Remaining Pending Work: Tariff Versioning, Invoice Line Quantity/Unit Price/Unique Charge, Safe Additive Migration

ALTER TABLE d5_tariffs
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE d5_invoice_lines
  ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS unit_price_paise INTEGER;

UPDATE d5_invoice_lines
SET unit_price_paise = amount_paise
WHERE unit_price_paise IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_d5_invoice_lines_charge_unique
  ON d5_invoice_lines(charge_event_id);
