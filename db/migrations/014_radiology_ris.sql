-- 014_radiology_ris.sql
-- Day 05 (D4-05) — Radiology / RIS Scheduling, Safety Screening, Study, Images & Reporting
-- Numbered 014 to run cleanly after 013_lis_results_and_escalations.sql.

CREATE TABLE IF NOT EXISTS radiology_studies (
  study_id TEXT PRIMARY KEY CHECK (study_id ~ '^STD-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  order_id TEXT NOT NULL CHECK (order_id ~ '^(?:LAB|ORD)-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  accession_id TEXT NOT NULL UNIQUE CHECK (accession_id ~ '^ACC-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL,
  modality TEXT NOT NULL CHECK (modality IN ('X-ray', 'CT', 'MRI', 'Ultrasound', 'Nuclear Medicine')),
  body_region TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ,
  modality_room TEXT,
  safety_screening_approved BOOLEAN NOT NULL DEFAULT FALSE,
  pacs_mode TEXT NOT NULL DEFAULT 'sandbox' CHECK (pacs_mode IN ('sandbox', 'live')),
  pacs_study_uid TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'acquired', 'reported', 'verified', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_acquire_requires_safety CHECK (status IN ('scheduled') OR safety_screening_approved = TRUE)
);

CREATE TABLE IF NOT EXISTS radiology_safety_screenings (
  screening_id BIGSERIAL PRIMARY KEY,
  study_id TEXT NOT NULL REFERENCES radiology_studies(study_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  checklist_summary TEXT NOT NULL,
  approved BOOLEAN NOT NULL,
  screened_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  notes TEXT,
  screened_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS radiology_images (
  image_id TEXT PRIMARY KEY CHECK (image_id ~ '^IMG-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  study_id TEXT NOT NULL REFERENCES radiology_studies(study_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  storage_ref TEXT NOT NULL,
  pacs_instance_uid TEXT UNIQUE,
  pacs_adapter_mode TEXT NOT NULL DEFAULT 'sandbox' CHECK (pacs_adapter_mode IN ('sandbox', 'live')),
  uploaded_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS radiology_reports (
  report_id TEXT PRIMARY KEY CHECK (report_id ~ '^RPT-(?:[A-Z0-9]+-)?[0-9]{3,}$'),
  study_id TEXT NOT NULL REFERENCES radiology_studies(study_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  order_id TEXT NOT NULL,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  supersedes_report_id TEXT REFERENCES radiology_reports(report_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  findings TEXT NOT NULL,
  impression TEXT NOT NULL,
  amendment_reason TEXT,
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'reported', 'verified', 'released', 'amended')),
  authored_by_user_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  verified_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  verified_at TIMESTAMPTZ,
  released_by_user_id TEXT REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  released_at TIMESTAMPTZ,
  visible_to_patient BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_rad_patient_visible_requires_release CHECK (
    visible_to_patient = FALSE OR (state = 'released' AND verified_by_user_id IS NOT NULL AND verified_at IS NOT NULL AND released_by_user_id IS NOT NULL AND released_at IS NOT NULL)
  ),
  CONSTRAINT chk_rad_amendment_requires_previous CHECK (version = 1 OR supersedes_report_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_rad_studies_modality_status ON radiology_studies (modality, status);
CREATE INDEX IF NOT EXISTS idx_rad_reports_study_version ON radiology_reports (study_id, version DESC);
