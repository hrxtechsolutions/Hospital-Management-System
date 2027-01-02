-- 013_lis_results_and_escalations.sql
-- Day 04 (D4-04) — LIS Processing, Test Panels, Results, Amendments & Escalations
-- Numbered 013 to run cleanly after 012_d1_08_rosters_attendance_swaps.sql on main.
-- Safe & idempotent: uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS lab_test_panels (
  panel_code TEXT PRIMARY KEY,
  service_code TEXT REFERENCES diagnostic_service_catalog(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  analyte_name TEXT NOT NULL,
  units TEXT NOT NULL,
  normal_low NUMERIC(12, 4),
  normal_high NUMERIC(12, 4),
  critical_low NUMERIC(12, 4),
  critical_high NUMERIC(12, 4),
  reference_label TEXT NOT NULL,
  configured_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_normal_range_order CHECK (
    normal_low IS NULL OR normal_high IS NULL OR normal_low <= normal_high
  ),
  CONSTRAINT chk_critical_range_order CHECK (
    critical_low IS NULL OR critical_high IS NULL OR critical_low <= critical_high
  )
);

CREATE TABLE IF NOT EXISTS diagnostic_results (
  result_id TEXT PRIMARY KEY CHECK (result_id ~ '^RES-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  order_id TEXT NOT NULL CHECK (order_id ~ '^(?:LAB|ORD)-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  accession_id TEXT REFERENCES specimen_accessions(accession_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  panel_code TEXT REFERENCES lab_test_panels(panel_code) ON UPDATE CASCADE ON DELETE RESTRICT,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  supersedes_result_id TEXT REFERENCES diagnostic_results(result_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  result_value TEXT NOT NULL,
  numeric_value NUMERIC(12, 4),
  units TEXT,
  reference_range TEXT,
  flag TEXT NOT NULL DEFAULT 'normal' CHECK (flag IN ('normal', 'low', 'high', 'abnormal', 'critical')),
  state TEXT NOT NULL DEFAULT 'draft' CHECK (
    state IN ('draft', 'entered', 'verified', 'released', 'acknowledged', 'amended')
  ),
  amendment_reason TEXT,
  entered_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  entered_at TIMESTAMPTZ,
  verified_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  verified_at TIMESTAMPTZ,
  released_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  released_at TIMESTAMPTZ,
  visible_to_patient BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_patient_visible_requires_release CHECK (
    visible_to_patient = FALSE
    OR (
      state IN ('released', 'acknowledged')
      AND verified_by_user_id IS NOT NULL
      AND verified_at IS NOT NULL
      AND released_by_user_id IS NOT NULL
      AND released_at IS NOT NULL
    )
  ),
  CONSTRAINT chk_amendment_requires_previous CHECK (
    version = 1 OR supersedes_result_id IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS result_acknowledgements (
  acknowledgement_id TEXT PRIMARY KEY CHECK (acknowledgement_id ~ '^ACK-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  result_id TEXT NOT NULL REFERENCES diagnostic_results(result_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  order_id TEXT NOT NULL,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL,
  acknowledged_by_clinician_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  clinical_action_note TEXT NOT NULL CHECK (length(trim(clinical_action_note)) > 0),
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS critical_result_escalations (
  escalation_id TEXT PRIMARY KEY CHECK (escalation_id ~ '^ESC-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  result_id TEXT NOT NULL REFERENCES diagnostic_results(result_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  order_id TEXT NOT NULL,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL,
  flag TEXT NOT NULL CHECK (flag IN ('critical', 'abnormal')),
  notified_target_role TEXT NOT NULL,
  notified_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  sla_due_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'escalated_further', 'closed')),
  acknowledgement_id TEXT REFERENCES result_acknowledgements(acknowledgement_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  escalated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_diagnostic_results_order ON diagnostic_results (order_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_diagnostic_results_patient_visible ON diagnostic_results (patient_id, visible_to_patient, state);
CREATE INDEX IF NOT EXISTS idx_escalations_open ON critical_result_escalations (status, sla_due_at);
CREATE INDEX IF NOT EXISTS idx_acknowledgements_result ON result_acknowledgements (result_id);
