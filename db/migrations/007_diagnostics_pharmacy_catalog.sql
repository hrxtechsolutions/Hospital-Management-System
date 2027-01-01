-- 007_diagnostics_pharmacy_catalog.sql
-- Day 02 (Thursday, 31 December 2026) — Diagnostics, Pharmacy & Supply Chain Schema
-- Numbered 007 to run cleanly after 001..006 on main.
-- Safe & idempotent: uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS.
-- Aligns with canonical contracts in shared/diagnostics-pharmacy/contracts.ts (v1.0.0).

CREATE TABLE IF NOT EXISTS measurement_units (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('count', 'volume', 'mass', 'service')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY CHECK (id ~ '^SUP-[A-Z0-9-]*[0-9]{3,}$'),
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS storage_bins (
  id TEXT PRIMARY KEY CHECK (id ~ '^BIN-[A-Z0-9-]*[0-9]{2,}$'),
  location_name TEXT NOT NULL REFERENCES locations(name) ON UPDATE CASCADE ON DELETE RESTRICT,
  branch_id TEXT NOT NULL DEFAULT 'BR-01',
  bin_code TEXT NOT NULL,
  zone_type TEXT NOT NULL CHECK (zone_type IN ('ambient', 'cold_chain', 'controlled', 'sterile', 'quarantine')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (location_name, bin_code)
);

CREATE TABLE IF NOT EXISTS catalog_items (
  id TEXT PRIMARY KEY CHECK (id ~ '^ITM-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  sku TEXT NOT NULL UNIQUE,
  generic_name TEXT NOT NULL,
  brand_name TEXT,
  category TEXT NOT NULL CHECK (category IN ('medicine', 'consumable', 'reagent', 'blood_product', 'equipment')),
  unit_code TEXT NOT NULL REFERENCES measurement_units(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  reorder_level INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  requires_prescription BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS diagnostic_service_catalog (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  service_kind TEXT NOT NULL CHECK (
    service_kind IN (
      'laboratory',
      'radiology',
      'pathology',
      'microbiology',
      'molecular',
      'blood_bank',
      'cardiology_ecg_eeg_endoscopy'
    )
  ),
  department_id INTEGER REFERENCES departments(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  unit_code TEXT NOT NULL REFERENCES measurement_units(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  specimen_type TEXT,
  reference_range TEXT,
  turnaround_minutes INTEGER CHECK (turnaround_minutes IS NULL OR turnaround_minutes > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_lots (
  id TEXT PRIMARY KEY CHECK (id ~ '^LOT-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  item_id TEXT NOT NULL REFERENCES catalog_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  storage_bin_id TEXT NOT NULL REFERENCES storage_bins(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  supplier_id TEXT REFERENCES suppliers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  branch_id TEXT NOT NULL DEFAULT 'BR-01',
  batch_code TEXT NOT NULL,
  expiry_date DATE NOT NULL,
  quantity_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  unit_cost_minor INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'quarantined', 'recalled', 'expired', 'depleted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (item_id, batch_code, storage_bin_id)
);

CREATE TABLE IF NOT EXISTS diagnostic_medication_orders (
  order_id TEXT PRIMARY KEY CHECK (order_id ~ '^(?:LAB|RX)-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  order_type TEXT NOT NULL CHECK (order_type IN ('diagnostic', 'medication')),
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL,
  branch_id TEXT NOT NULL DEFAULT 'BR-01',
  service_code TEXT REFERENCES diagnostic_service_catalog(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  item_id TEXT REFERENCES catalog_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ordered_quantity INTEGER NOT NULL DEFAULT 1 CHECK (ordered_quantity > 0),
  priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine', 'urgent', 'stat')),
  ordered_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'signed' CHECK (status IN ('signed', 'accepted', 'in_progress', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_order_target_matches_type CHECK (
    (order_type = 'diagnostic' AND service_code IS NOT NULL AND item_id IS NULL)
    OR (order_type = 'medication' AND item_id IS NOT NULL AND service_code IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS stock_ledger_entries (
  id TEXT PRIMARY KEY CHECK (id ~ '^LED-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  branch_id TEXT NOT NULL DEFAULT 'BR-01',
  storage_bin_id TEXT NOT NULL REFERENCES storage_bins(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  item_id TEXT NOT NULL REFERENCES catalog_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  lot_id TEXT NOT NULL REFERENCES inventory_lots(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (
    movement_type IN (
      'grn_receipt',
      'dispense_issue',
      'dispense_return',
      'transfer_in',
      'transfer_out',
      'adjustment',
      'expiry_writeoff',
      'supplier_return'
    )
  ),
  quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  source_entity_type TEXT NOT NULL CHECK (
    source_entity_type IN ('grn', 'dispense', 'transfer', 'cycle_count', 'supplier_return')
  ),
  source_entity_id TEXT NOT NULL,
  performed_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_category ON catalog_items (category);
CREATE INDEX IF NOT EXISTS idx_diagnostic_services_kind ON diagnostic_service_catalog (service_kind);
CREATE INDEX IF NOT EXISTS idx_inventory_lots_item_expiry ON inventory_lots (item_id, expiry_date);
CREATE INDEX IF NOT EXISTS idx_inventory_lots_status ON inventory_lots (status);
CREATE INDEX IF NOT EXISTS idx_diag_med_orders_patient ON diagnostic_medication_orders (patient_id, status);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_lot_time ON stock_ledger_entries (lot_id, occurred_at DESC);
