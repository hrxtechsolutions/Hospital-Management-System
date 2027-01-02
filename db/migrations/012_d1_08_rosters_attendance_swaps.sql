-- 012_d1_08_rosters_attendance_swaps.sql
-- D1-08 Platform & HR:
--   Shift rosters, on-call, duty assignments, attendance/overtime linked to unique employee,
--   shift swaps, collision/rest-rule warnings, and idempotent availability publishing for D2/D3.
-- Safe & idempotent.

CREATE TABLE IF NOT EXISTS hr_shift_rosters (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL DEFAULT 'BRN-001' REFERENCES branches(id) ON DELETE RESTRICT,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  location_name TEXT,
  role_code TEXT NOT NULL,
  shift_type TEXT NOT NULL
    CHECK (shift_type IN ('Morning', 'Evening', 'Night', 'OnCall', 'OT_Duty')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  collision_warning BOOLEAN NOT NULL DEFAULT FALSE,
  rest_warning BOOLEAN NOT NULL DEFAULT FALSE,
  warning_details TEXT,
  manager_override_by TEXT,
  published_event_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'Scheduled'
    CHECK (status IN ('Scheduled', 'Published', 'Completed', 'Cancelled')),
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS hr_attendance_logs (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  roster_id TEXT REFERENCES hr_shift_rosters(id) ON DELETE SET NULL,
  work_date DATE NOT NULL,
  clock_in TIMESTAMPTZ NOT NULL,
  clock_out TIMESTAMPTZ,
  total_minutes INTEGER NOT NULL DEFAULT 0 CHECK (total_minutes >= 0),
  overtime_minutes INTEGER NOT NULL DEFAULT 0 CHECK (overtime_minutes >= 0),
  status TEXT NOT NULL DEFAULT 'Present'
    CHECK (status IN ('Present', 'Late', 'Absent', 'OnLeave')),
  recorded_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_shift_swaps (
  id TEXT PRIMARY KEY,
  roster_id TEXT NOT NULL REFERENCES hr_shift_rosters(id) ON DELETE CASCADE,
  requester_employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  target_employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  requested_by TEXT NOT NULL DEFAULT 'system',
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (requester_employee_id <> target_employee_id)
);

CREATE INDEX IF NOT EXISTS idx_hr_rosters_emp_time ON hr_shift_rosters (employee_id, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_hr_rosters_branch_status ON hr_shift_rosters (branch_id, role_code, status);
CREATE INDEX IF NOT EXISTS idx_hr_attendance_emp_date ON hr_attendance_logs (employee_id, work_date);
CREATE INDEX IF NOT EXISTS idx_hr_swaps_status ON hr_shift_swaps (status, roster_id);
