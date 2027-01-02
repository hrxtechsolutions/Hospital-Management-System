-- 016_pharmacy_medicine_master.sql
-- Day 07 (D4-07) — Pharmacy Medicine Master, Drug Restrictions & Store Transfers
-- Numbered 016 to run cleanly after 015_blood_bank.sql.

CREATE TABLE IF NOT EXISTS medicine_master (
  medicine_id TEXT PRIMARY KEY CHECK (medicine_id ~ '^MED-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  item_id TEXT NOT NULL UNIQUE REFERENCES catalog_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  generic_name TEXT NOT NULL,
  brand_name TEXT,
  dosage_form TEXT NOT NULL,
  strength TEXT NOT NULL,
  route TEXT NOT NULL,
  restriction_level TEXT NOT NULL DEFAULT 'standard' CHECK (restriction_level IN ('otc', 'standard', 'restricted_antibiotic', 'controlled_narcotic', 'high_alert')),
  requires_pharmacist_verify BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drug_restrictions (
  restriction_id BIGSERIAL PRIMARY KEY,
  medicine_id TEXT NOT NULL REFERENCES medicine_master(medicine_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  restriction_type TEXT NOT NULL CHECK (restriction_type IN ('age_limit', 'max_daily_dose', 'controlled_register', 'consultant_approval', 'cold_chain')),
  rule_description TEXT NOT NULL,
  requires_override_approval BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_transfer_requests (
  transfer_id TEXT PRIMARY KEY CHECK (transfer_id ~ '^TRF-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  item_id TEXT NOT NULL REFERENCES catalog_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  source_lot_id TEXT NOT NULL REFERENCES inventory_lots(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  source_branch_id TEXT NOT NULL,
  source_store_bin_id TEXT NOT NULL REFERENCES storage_bins(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  target_branch_id TEXT NOT NULL,
  target_store_bin_id TEXT NOT NULL REFERENCES storage_bins(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'verified', 'completed', 'cancelled')),
  requested_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  verified_by_pharmacist_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  verified_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_transfer_distinct_bins CHECK (source_store_bin_id <> target_store_bin_id),
  CONSTRAINT chk_transfer_verify_required CHECK (status NOT IN ('verified', 'completed') OR (verified_by_pharmacist_id IS NOT NULL AND verified_at IS NOT NULL))
);
