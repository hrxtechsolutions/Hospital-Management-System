-- 008_lis_specimen_accession.sql
-- Day 03 (Friday, 01 January 2027) — LIS Specimen Accession, Barcode & Routing
-- Numbered 008 to run cleanly after 007_diagnostics_pharmacy_catalog.sql.
-- Safe & idempotent: uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS.
-- Aligns with shared/diagnostics-pharmacy/contracts.ts (SPECIMEN_STATES, SPECIMEN_TRANSITIONS).

CREATE TABLE IF NOT EXISTS specimen_accessions (
  accession_id TEXT PRIMARY KEY CHECK (accession_id ~ '^ACC-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  order_id TEXT NOT NULL REFERENCES diagnostic_medication_orders(order_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  barcode TEXT NOT NULL UNIQUE CHECK (length(trim(barcode)) >= 4),
  specimen_type TEXT NOT NULL,
  collection_center TEXT NOT NULL REFERENCES locations(name) ON UPDATE CASCADE ON DELETE RESTRICT,
  target_lab TEXT NOT NULL REFERENCES locations(name) ON UPDATE CASCADE ON DELETE RESTRICT,
  state TEXT NOT NULL DEFAULT 'ordered' CHECK (
    state IN ('ordered', 'collected', 'rejected', 'recollected', 'received', 'processing', 'completed')
  ),
  collected_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  collected_at TIMESTAMPTZ,
  received_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  received_at TIMESTAMPTZ,
  rejection_reason TEXT,
  previous_accession_id TEXT REFERENCES specimen_accessions(accession_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_rejected_requires_reason CHECK (
    state <> 'rejected' OR (rejection_reason IS NOT NULL AND length(trim(rejection_reason)) > 0)
  ),
  CONSTRAINT chk_recollected_links_previous CHECK (
    state <> 'recollected' OR previous_accession_id IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS specimen_accession_events (
  event_id BIGSERIAL PRIMARY KEY,
  accession_id TEXT NOT NULL REFERENCES specimen_accessions(accession_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  order_id TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT NOT NULL,
  reason TEXT,
  actor_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  actor_role TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_specimen_order_id ON specimen_accessions (order_id);
CREATE INDEX IF NOT EXISTS idx_specimen_state ON specimen_accessions (state);
CREATE INDEX IF NOT EXISTS idx_specimen_center_routing ON specimen_accessions (collection_center, target_lab);
CREATE INDEX IF NOT EXISTS idx_specimen_events_accession ON specimen_accession_events (accession_id, occurred_at DESC);
