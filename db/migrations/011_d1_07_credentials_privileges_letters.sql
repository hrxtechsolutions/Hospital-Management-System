-- 011_d1_07_credentials_privileges_letters.sql
-- D1-07 Platform & HR:
--   Employee onboarding documents & credential/license expiry verification,
--   independent clinical privilege gating, appointment letters, and
--   automated expired-credential review tasks.
-- Safe & idempotent.

-- 1. Employee Credentials / Licenses
CREATE TABLE IF NOT EXISTS hr_employee_credentials (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  credential_type TEXT NOT NULL
    CHECK (credential_type IN (
      'MedicalLicense',
      'NursingLicense',
      'PharmacyLicense',
      'LabCertification',
      'GovernmentId',
      'DegreeCertificate',
      'BLS_ACLS',
      'Other'
    )),
  license_number TEXT NOT NULL,
  issuing_authority TEXT,
  issued_date DATE,
  expiry_date DATE,
  document_ref TEXT,
  verification_status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (verification_status IN ('Pending', 'Verified', 'Rejected', 'Expired')),
  submitted_by TEXT NOT NULL DEFAULT 'system',
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Clinical Privileges (decoupled from employment status)
CREATE TABLE IF NOT EXISTS hr_clinical_privileges (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  privilege_code TEXT NOT NULL
    CHECK (privilege_code IN (
      'prescribe',
      'verify_lab_result',
      'release_radiology_report',
      'admit_patient',
      'perform_surgery',
      'administer_anesthesia',
      'dispense_controlled_drug'
    )),
  credential_id TEXT NOT NULL REFERENCES hr_employee_credentials(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Active', 'Suspended', 'Revoked')),
  requested_by TEXT NOT NULL DEFAULT 'system',
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  suspension_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, privilege_code)
);

-- 3. Appointment Letters
CREATE TABLE IF NOT EXISTS hr_appointment_letters (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  letter_ref TEXT UNIQUE NOT NULL,
  role_code TEXT NOT NULL,
  joining_date DATE NOT NULL,
  salary_summary TEXT,
  terms_summary TEXT,
  status TEXT NOT NULL DEFAULT 'Issued'
    CHECK (status IN ('Draft', 'Issued', 'Accepted', 'Withdrawn')),
  issued_by TEXT NOT NULL DEFAULT 'system',
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Expired / Expiring Credential Review Tasks
CREATE TABLE IF NOT EXISTS hr_credential_review_tasks (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL REFERENCES hr_employee_credentials(id) ON DELETE CASCADE,
  task_type TEXT NOT NULL DEFAULT 'ExpiredCredential'
    CHECK (task_type IN ('ExpiredCredential', 'ExpiringSoon', 'VerificationRequired')),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'Open'
    CHECK (status IN ('Open', 'InReview', 'Resolved')),
  assigned_role TEXT NOT NULL DEFAULT 'HR',
  resolution_notes TEXT,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_hr_credentials_emp_status ON hr_employee_credentials (employee_id, verification_status, expiry_date);
CREATE INDEX IF NOT EXISTS idx_hr_privileges_emp_status ON hr_clinical_privileges (employee_id, privilege_code, status);
CREATE INDEX IF NOT EXISTS idx_hr_letters_emp ON hr_appointment_letters (employee_id, status);
CREATE INDEX IF NOT EXISTS idx_hr_review_tasks_status ON hr_credential_review_tasks (status, task_type, due_date);
