-- 006_d1_04_rbac_scope_breakglass.sql
-- D1-04: Branch membership, care relationships, patient ownership scoping,
-- reason/time-limited audited emergency break-glass access with review,
-- and branch_id isolation columns across core operational tables.
-- Safe & idempotent.

-- 1. Branch / department / ward memberships
CREATE TABLE IF NOT EXISTS branch_memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  ward_name TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'Revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'system',
  UNIQUE (user_id, branch_id)
);

-- 2. Care relationships (authorized clinician <-> patient relationship)
CREATE TABLE IF NOT EXISTS care_relationships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL DEFAULT 'BRN-001' REFERENCES branches(id) ON DELETE RESTRICT,
  relationship_type TEXT NOT NULL DEFAULT 'treating'
    CHECK (relationship_type IN ('treating', 'consulting', 'nursing', 'diagnostic', 'pharmacy', 'referral')),
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Ended', 'Revoked')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  created_by TEXT NOT NULL DEFAULT 'system'
);

-- 3. Reason- and time-limited audited emergency (break-glass) access grants
CREATE TABLE IF NOT EXISTS emergency_access_grants (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  branch_id TEXT NOT NULL DEFAULT 'BRN-001',
  reason TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  review_status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (review_status IN ('Pending', 'Approved', 'Flagged')),
  review_notes TEXT
);

-- 4. Add branch_id scoping column safely to core patient/clinical/file/billing tables
ALTER TABLE patients        ADD COLUMN IF NOT EXISTS branch_id TEXT NOT NULL DEFAULT 'BRN-001';
ALTER TABLE appointments    ADD COLUMN IF NOT EXISTS branch_id TEXT NOT NULL DEFAULT 'BRN-001';
ALTER TABLE consultations   ADD COLUMN IF NOT EXISTS branch_id TEXT NOT NULL DEFAULT 'BRN-001';
ALTER TABLE lab_orders      ADD COLUMN IF NOT EXISTS branch_id TEXT NOT NULL DEFAULT 'BRN-001';
ALTER TABLE admissions      ADD COLUMN IF NOT EXISTS branch_id TEXT NOT NULL DEFAULT 'BRN-001';
ALTER TABLE stored_files    ADD COLUMN IF NOT EXISTS branch_id TEXT NOT NULL DEFAULT 'BRN-001';
ALTER TABLE billing_records ADD COLUMN IF NOT EXISTS branch_id TEXT NOT NULL DEFAULT 'BRN-001';

-- 5. Indexes for fast scope checks & break-glass review queues
CREATE INDEX IF NOT EXISTS idx_branch_memberships_user ON branch_memberships (user_id, status);
CREATE INDEX IF NOT EXISTS idx_care_rel_user_patient ON care_relationships (user_id, patient_id, status);
CREATE INDEX IF NOT EXISTS idx_emg_grants_active ON emergency_access_grants (user_id, patient_id, expires_at, revoked_at);
CREATE INDEX IF NOT EXISTS idx_emg_grants_review ON emergency_access_grants (review_status, granted_at DESC);
