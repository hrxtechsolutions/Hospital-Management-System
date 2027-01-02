-- 015_blood_bank.sql
-- Day 06 (D4-06) — Blood Bank Donor, Screening, Compatibility, Issue & Transfusion Trace
-- Numbered 015 to run cleanly after 014_radiology_ris.sql.

CREATE TABLE IF NOT EXISTS blood_donors (
  donor_id TEXT PRIMARY KEY CHECK (donor_id ~ '^DNR-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  full_name TEXT NOT NULL,
  blood_group TEXT NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-')),
  phone TEXT,
  consent_signed BOOLEAN NOT NULL DEFAULT FALSE,
  consent_signed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deferred', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_consent_timestamp CHECK (consent_signed = FALSE OR consent_signed_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS blood_units (
  unit_id TEXT PRIMARY KEY CHECK (unit_id ~ '^BG-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  unit_code TEXT NOT NULL UNIQUE,
  donor_id TEXT NOT NULL REFERENCES blood_donors(donor_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  blood_group TEXT NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-')),
  component TEXT NOT NULL CHECK (component IN ('Red cells', 'Plasma', 'Platelets', 'Whole blood')),
  collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expiry_date DATE NOT NULL,
  screening_status TEXT NOT NULL DEFAULT 'pending' CHECK (screening_status IN ('pending', 'cleared', 'rejected')),
  screened_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  screened_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'quarantined' CHECK (status IN ('quarantined', 'available', 'reserved', 'issued', 'transfused', 'returned', 'discarded')),
  reserved_for_patient_id TEXT REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  issued_to_patient_id TEXT REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_cleared_before_use CHECK (status IN ('quarantined', 'discarded', 'returned') OR screening_status = 'cleared')
);

CREATE TABLE IF NOT EXISTS blood_compatibility_checks (
  check_id TEXT PRIMARY KEY CHECK (check_id ~ '^CMP-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  unit_id TEXT NOT NULL REFERENCES blood_units(unit_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('compatible', 'incompatible')),
  verification_mode TEXT NOT NULL DEFAULT 'human_approved' CHECK (verification_mode = 'human_approved'),
  verified_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  verified_by_role TEXT NOT NULL,
  notes TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS blood_transfusion_events (
  event_id BIGSERIAL PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES blood_units(unit_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  patient_id TEXT REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN ('collected', 'screened', 'reserved', 'compatibility_verified', 'issued', 'transfused', 'reaction_reported', 'returned', 'discarded')),
  reaction_severity TEXT CHECK (reaction_severity IS NULL OR reaction_severity IN ('mild', 'moderate', 'severe')),
  details TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  actor_role TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blood_units_group_status ON blood_units (blood_group, status);
CREATE INDEX IF NOT EXISTS idx_blood_events_unit ON blood_transfusion_events (unit_id, occurred_at DESC);
