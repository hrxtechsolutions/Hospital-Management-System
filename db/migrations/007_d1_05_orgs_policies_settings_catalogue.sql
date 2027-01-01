-- 007_d1_05_orgs_policies_settings_catalogue.sql
-- D1-05: Organizations, hospitals/branches hierarchy, DB-backed FK filtering,
-- auditable facility/department access policy overrides, versioned settings,
-- and service catalogue governance with approval separation.
-- Safe & idempotent.

-- 1. Organizations & Hospitals
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'system'
);

CREATE TABLE IF NOT EXISTS hospitals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'system'
);

-- Link existing branches into the org -> hospital -> branch hierarchy
ALTER TABLE branches
  ADD COLUMN IF NOT EXISTS hospital_id TEXT REFERENCES hospitals(id) ON DELETE SET NULL;

-- 2. Auditable access policies & facility/department overrides
CREATE TABLE IF NOT EXISTS access_policies (
  id TEXT PRIMARY KEY,
  role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE RESTRICT,
  resource TEXT NOT NULL,
  action TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('platform', 'organization', 'hospital', 'branch', 'department', 'location', 'assigned', 'own')),
  branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE,
  department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
  effect TEXT NOT NULL DEFAULT 'allow' CHECK (effect IN ('allow', 'deny')),
  reason TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'system'
);

-- 3. Versioned settings (full immutable version history per scope/key)
CREATE TABLE IF NOT EXISTS versioned_settings (
  id BIGSERIAL PRIMARY KEY,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('platform', 'organization', 'hospital', 'branch', 'department')),
  scope_id TEXT NOT NULL,
  setting_key TEXT NOT NULL,
  setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  change_reason TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scope_type, scope_id, setting_key, version)
);

-- 4. Service catalogue governance (Draft -> PendingApproval -> Active -> Retired)
CREATE TABLE IF NOT EXISTS service_catalogue (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  base_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (base_price_cents >= 0),
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'PendingApproval'
    CHECK (status IN ('Draft', 'PendingApproval', 'Active', 'Retired')),
  proposed_by TEXT NOT NULL DEFAULT 'system',
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Seed default organization & hospital hierarchy (idempotent, dev-safe)
INSERT INTO organizations (id, code, name, status, created_by, updated_by)
VALUES ('ORG-001', 'NIRAMIO', 'niramio Healthcare Group', 'Active', 'migration-007', 'migration-007')
ON CONFLICT (id) DO NOTHING;

INSERT INTO hospitals (id, organization_id, code, name, status, created_by, updated_by)
VALUES ('HOSP-001', 'ORG-001', 'CENTRAL', 'niramio Central Hospital', 'Active', 'migration-007', 'migration-007')
ON CONFLICT (id) DO NOTHING;

UPDATE branches SET hospital_id = 'HOSP-001' WHERE hospital_id IS NULL;

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_hospitals_org ON hospitals (organization_id);
CREATE INDEX IF NOT EXISTS idx_branches_hospital ON branches (hospital_id);
CREATE INDEX IF NOT EXISTS idx_access_policies_lookup ON access_policies (role_code, resource, action, is_active);
CREATE INDEX IF NOT EXISTS idx_versioned_settings_active ON versioned_settings (scope_type, scope_id, setting_key, is_active);
CREATE INDEX IF NOT EXISTS idx_service_catalogue_scope ON service_catalogue (branch_id, department_id, status);
