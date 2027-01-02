-- 017_pharmacy_dispensing.sql
-- Day 08 (D4-08) — Prescription Review, Dispensing (Full/Partial/Substitution), Returns & Reconciliation
-- Numbered 017 to run cleanly after 016_pharmacy_medicine_master.sql.
-- Links directly to D2's live `d2_prescriptions` table (RX-* IDs).

CREATE TABLE IF NOT EXISTS dispense_records (
  dispense_id TEXT PRIMARY KEY CHECK (dispense_id ~ '^DSP-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  prescription_id TEXT NOT NULL CHECK (prescription_id ~ '^RX-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES catalog_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  lot_id TEXT NOT NULL REFERENCES inventory_lots(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  batch_code TEXT NOT NULL,
  prescribed_qty INTEGER NOT NULL CHECK (prescribed_qty > 0),
  dispensed_qty INTEGER NOT NULL CHECK (dispensed_qty > 0),
  fill_type TEXT NOT NULL CHECK (fill_type IN ('full', 'partial', 'substitution')),
  is_substitution BOOLEAN NOT NULL DEFAULT FALSE,
  pharmacist_approved_by TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  clinician_approved_by TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  counselling_completed BOOLEAN NOT NULL DEFAULT FALSE,
  counselling_notes TEXT,
  lifecycle_stage TEXT NOT NULL DEFAULT 'dispense_fulfilment' CHECK (lifecycle_stage = 'dispense_fulfilment'),
  state TEXT NOT NULL CHECK (state IN ('partially_dispensed', 'dispensed', 'returned')),
  charge_event_key TEXT NOT NULL UNIQUE,
  dispensed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_substitution_requires_clinician CHECK (
    is_substitution = FALSE OR clinician_approved_by IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS dispense_returns (
  return_id TEXT PRIMARY KEY CHECK (return_id ~ '^RET-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  dispense_id TEXT NOT NULL REFERENCES dispense_records(dispense_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  lot_id TEXT NOT NULL REFERENCES inventory_lots(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  returned_qty INTEGER NOT NULL CHECK (returned_qty > 0),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  credit_event_key TEXT NOT NULL UNIQUE,
  returned_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  returned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refill_reviews (
  review_id TEXT PRIMARY KEY CHECK (review_id ~ '^RFL-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  prescription_id TEXT NOT NULL CHECK (prescription_id ~ '^RX-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  eligible BOOLEAN NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'pending')),
  review_notes TEXT NOT NULL,
  reviewed_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dispense_rx ON dispense_records (prescription_id);
CREATE INDEX IF NOT EXISTS idx_dispense_patient ON dispense_records (patient_id, dispensed_at DESC);
CREATE INDEX IF NOT EXISTS idx_returns_dispense ON dispense_returns (dispense_id);
