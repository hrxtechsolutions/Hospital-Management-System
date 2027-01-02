-- 013_d1_09_leave_corrections_payroll_inputs.sql
-- D1-09 Platform & HR:
--   Leave balances, leave requests & approvals (with conflict check & roster sync),
--   attendance corrections, versioned salary structures, and versioned payroll inputs.
-- Safe & idempotent.

-- 1. Leave Balances
CREATE TABLE IF NOT EXISTS hr_leave_balances (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL
    CHECK (leave_type IN ('Annual', 'Sick', 'Casual', 'Emergency')),
  year INTEGER NOT NULL,
  allocated_days NUMERIC(5,1) NOT NULL DEFAULT 0 CHECK (allocated_days >= 0),
  used_days NUMERIC(5,1) NOT NULL DEFAULT 0 CHECK (used_days >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, leave_type, year)
);

-- 2. Leave Requests
CREATE TABLE IF NOT EXISTS hr_leave_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL
    CHECK (leave_type IN ('Annual', 'Sick', 'Casual', 'Emergency')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  days NUMERIC(5,1) NOT NULL CHECK (days > 0),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
  requested_by TEXT NOT NULL DEFAULT 'system',
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

-- 3. Attendance Corrections
CREATE TABLE IF NOT EXISTS hr_attendance_corrections (
  id TEXT PRIMARY KEY,
  attendance_id TEXT NOT NULL REFERENCES hr_attendance_logs(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  corrected_clock_in TIMESTAMPTZ NOT NULL,
  corrected_clock_out TIMESTAMPTZ,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  requested_by TEXT NOT NULL DEFAULT 'system',
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Versioned Salary Structures
CREATE TABLE IF NOT EXISTS hr_salary_structures (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  base_salary_cents BIGINT NOT NULL DEFAULT 0 CHECK (base_salary_cents >= 0),
  allowances_cents BIGINT NOT NULL DEFAULT 0 CHECK (allowances_cents >= 0),
  deductions_cents BIGINT NOT NULL DEFAULT 0 CHECK (deductions_cents >= 0),
  effective_from DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, version)
);

-- 5. Versioned Payroll Inputs
CREATE TABLE IF NOT EXISTS hr_payroll_inputs (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  pay_period TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  base_salary_cents BIGINT NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_pay_cents BIGINT NOT NULL DEFAULT 0,
  unpaid_leave_days NUMERIC(5,1) NOT NULL DEFAULT 0,
  unpaid_leave_deduction_cents BIGINT NOT NULL DEFAULT 0,
  allowances_cents BIGINT NOT NULL DEFAULT 0,
  deductions_cents BIGINT NOT NULL DEFAULT 0,
  net_pay_cents BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Approved')),
  created_by TEXT NOT NULL DEFAULT 'system',
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, pay_period, version)
);

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_hr_leave_bal_emp_year ON hr_leave_balances (employee_id, year);
CREATE INDEX IF NOT EXISTS idx_hr_leave_req_emp_dates ON hr_leave_requests (employee_id, start_date, end_date, status);
CREATE INDEX IF NOT EXISTS idx_hr_att_corr_status ON hr_attendance_corrections (status, employee_id);
CREATE INDEX IF NOT EXISTS idx_hr_salary_struct_emp ON hr_salary_structures (employee_id, is_active);
CREATE INDEX IF NOT EXISTS idx_hr_payroll_inputs_period ON hr_payroll_inputs (pay_period, employee_id, is_active);
