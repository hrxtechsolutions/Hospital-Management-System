-- 009_d1_06_hr_recruitment_employee_master.sql
-- D1-06 Platform & HR:
--   Requisition -> Approval -> Vacancy -> Applicant -> Interview -> Offer -> Approval
--   -> Atomic Unique Employee Record (Doctor / Nurse / All Staff) + Onboarding Checklist.
-- Safe & idempotent.

-- 1. HR Requisitions
CREATE TABLE IF NOT EXISTS hr_requisitions (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL DEFAULT 'BRN-001' REFERENCES branches(id) ON DELETE RESTRICT,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  role_code TEXT NOT NULL,
  staff_category TEXT NOT NULL
    CHECK (staff_category IN ('Doctor', 'Nurse', 'Diagnostics', 'Pharmacy', 'Admin', 'Support')),
  title TEXT NOT NULL,
  headcount INTEGER NOT NULL DEFAULT 1 CHECK (headcount >= 1),
  justification TEXT,
  status TEXT NOT NULL DEFAULT 'PendingApproval'
    CHECK (status IN ('Draft', 'PendingApproval', 'Approved', 'Rejected', 'Closed')),
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Vacancies (created from approved requisitions)
CREATE TABLE IF NOT EXISTS hr_vacancies (
  id TEXT PRIMARY KEY,
  requisition_id TEXT NOT NULL REFERENCES hr_requisitions(id) ON DELETE RESTRICT,
  branch_id TEXT NOT NULL DEFAULT 'BRN-001' REFERENCES branches(id) ON DELETE RESTRICT,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Paused', 'Filled', 'Closed')),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Applicants
CREATE TABLE IF NOT EXISTS hr_applicants (
  id TEXT PRIMARY KEY,
  vacancy_id TEXT NOT NULL REFERENCES hr_vacancies(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  resume_ref TEXT,
  stage TEXT NOT NULL DEFAULT 'Applied'
    CHECK (stage IN ('Applied', 'Screening', 'Interview', 'Offered', 'Hired', 'Rejected')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Interviews
CREATE TABLE IF NOT EXISTS hr_interviews (
  id TEXT PRIMARY KEY,
  applicant_id TEXT NOT NULL REFERENCES hr_applicants(id) ON DELETE CASCADE,
  interviewer_user_id TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  score INTEGER CHECK (score IS NULL OR (score >= 1 AND score <= 10)),
  feedback TEXT,
  recommendation TEXT NOT NULL DEFAULT 'Pending'
    CHECK (recommendation IN ('Pending', 'StrongHire', 'Hire', 'Hold', 'NoHire')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Offers (requires approval before creating employee master record)
CREATE TABLE IF NOT EXISTS hr_offers (
  id TEXT PRIMARY KEY,
  applicant_id TEXT NOT NULL REFERENCES hr_applicants(id) ON DELETE RESTRICT,
  branch_id TEXT NOT NULL DEFAULT 'BRN-001' REFERENCES branches(id) ON DELETE RESTRICT,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  role_code TEXT NOT NULL,
  staff_category TEXT NOT NULL
    CHECK (staff_category IN ('Doctor', 'Nurse', 'Diagnostics', 'Pharmacy', 'Admin', 'Support')),
  salary_cents BIGINT NOT NULL DEFAULT 0 CHECK (salary_cents >= 0),
  joining_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'PendingApproval'
    CHECK (status IN ('Draft', 'PendingApproval', 'Approved', 'Rejected', 'Withdrawn')),
  proposed_by TEXT NOT NULL,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Unified Employee Master (doctors, nurses, diagnostics, pharmacy, admin, support)
CREATE TABLE IF NOT EXISTS hr_employees (
  id TEXT PRIMARY KEY,
  employee_code TEXT UNIQUE NOT NULL,
  offer_id TEXT UNIQUE REFERENCES hr_offers(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  role_code TEXT NOT NULL,
  staff_category TEXT NOT NULL
    CHECK (staff_category IN ('Doctor', 'Nurse', 'Diagnostics', 'Pharmacy', 'Admin', 'Support')),
  branch_id TEXT NOT NULL DEFAULT 'BRN-001' REFERENCES branches(id) ON DELETE RESTRICT,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  joining_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Onboarding'
    CHECK (status IN ('Onboarding', 'Active', 'OnLeave', 'Separated')),
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Onboarding Checklists (auto-generated on approved hire)
CREATE TABLE IF NOT EXISTS hr_onboarding_checklists (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  item_label TEXT NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_by TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, item_key)
);

-- 8. Indexes
CREATE INDEX IF NOT EXISTS idx_hr_requisitions_status ON hr_requisitions (status, branch_id);
CREATE INDEX IF NOT EXISTS idx_hr_vacancies_req ON hr_vacancies (requisition_id, status);
CREATE INDEX IF NOT EXISTS idx_hr_applicants_vacancy ON hr_applicants (vacancy_id, stage);
CREATE INDEX IF NOT EXISTS idx_hr_interviews_applicant ON hr_interviews (applicant_id);
CREATE INDEX IF NOT EXISTS idx_hr_offers_status ON hr_offers (status, branch_id);
CREATE INDEX IF NOT EXISTS idx_hr_employees_scope ON hr_employees (branch_id, department_id, staff_category, status);
CREATE INDEX IF NOT EXISTS idx_hr_onboarding_emp ON hr_onboarding_checklists (employee_id, is_completed);
