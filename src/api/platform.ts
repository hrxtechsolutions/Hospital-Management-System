export interface CreateStaffInput {
  name: string;
  email: string;
  password: string;
  role: string;
  branchId?: string;
  specialty?: string;
  locationName?: string;
  shiftLabel?: string;
}

export interface CreateDepartmentInput {
  name: string;
  categoryName: string;
  workflow?: string;
  records?: string;
}

export interface ApiEnvelope<T> {
  ok: boolean;
  requestId?: string;
  data?: T;
  error?: { code: string; message: string } | string;
}

function getErrMessage(data: ApiEnvelope<unknown>, fallback: string): string {
  if (typeof data.error === "string") return data.error;
  if (data.error && typeof data.error === "object" && data.error.message) return data.error.message;
  return fallback;
}

async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = (await res.json().catch(() => ({ ok: false }))) as ApiEnvelope<T>;
  if (!res.ok || !data.ok || data.data === undefined) {
    throw new Error(getErrMessage(data, `Request failed (${res.status})`));
  }
  return data.data;
}

export async function createLiveStaff(input: CreateStaffInput) {
  return apiRequest<{
    userId: string;
    email: string;
    role: string;
    doctorId: string | null;
  }>("/api/v1/platform/staff", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function createLiveDepartment(input: CreateDepartmentInput) {
  return apiRequest<{
    id: number;
    code: string;
    name: string;
  }>("/api/v1/platform/departments", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------------------
// D1-04: Break-Glass Emergency Access & Scope Check
// ---------------------------------------------------------------------------
export interface EmergencyGrant {
  id: string;
  userId: string;
  userRole: string;
  patientId: string;
  branchId: string;
  reason: string;
  grantedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  reviewedBy: string | null;
  reviewStatus: string;
  reviewNotes: string | null;
}

export function grantEmergencyAccess(input: {
  patientId: string;
  branchId?: string;
  reason: string;
  durationMinutes?: number;
}) {
  return apiRequest<EmergencyGrant>("/api/v1/platform/emergency-access/grant", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listEmergencyAccessQueue() {
  return apiRequest<{ grants: EmergencyGrant[] }>("/api/v1/platform/emergency-access/review-queue");
}

export function reviewEmergencyAccess(
  grantId: string,
  input: { reviewStatus: "Approved" | "Flagged" | "Rejected"; reviewNotes?: string },
) {
  return apiRequest<EmergencyGrant>(
    `/api/v1/platform/emergency-access/${encodeURIComponent(grantId)}/review`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function checkAccessScope(input: {
  resource: string;
  action?: string;
  target?: { patientId?: string; branchId?: string; departmentId?: number };
}) {
  return apiRequest<{ allowed: boolean; reason?: string; scope?: string }>(
    "/api/v1/platform/scope/check",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

// ---------------------------------------------------------------------------
// D1-05: Governance — Hierarchy, Role Matrix, Settings, Overrides, Catalogue
// ---------------------------------------------------------------------------
export interface LocationHierarchy {
  organizations: Array<{ id: string; code: string; name: string }>;
  hospitals: Array<{ id: string; orgId?: string; code: string; name: string }>;
  branches: Array<{ id: string; hospitalId?: string; code: string; name: string }>;
  departments: Array<{ id: number; code: string; name: string; branchId?: string | null; categoryName?: string }>;
}

export interface SettingVersion {
  id: string;
  scopeType: string;
  scopeId: string;
  settingKey: string;
  settingValue: unknown;
  version: number;
  isActive: boolean;
  changeReason: string;
  updatedBy: string;
  createdAt: string;
}

export function getGovernanceHierarchy(params?: { branchId?: string; departmentId?: string }) {
  const qs = new URLSearchParams();
  if (params?.branchId) qs.set("branchId", params.branchId);
  if (params?.departmentId) qs.set("departmentId", params.departmentId);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<LocationHierarchy>(`/api/v1/platform/governance/hierarchy${query}`);
}

export function getGovernanceRoleMatrix() {
  return apiRequest<{ tiers: Record<string, Record<string, boolean>> }>(
    "/api/v1/platform/governance/role-matrix",
  );
}

export function upsertGovernanceSetting(input: {
  scopeType: "platform" | "hospital" | "branch" | "department";
  scopeId: string;
  settingKey: string;
  settingValue: unknown;
  changeReason: string;
}) {
  return apiRequest<SettingVersion>("/api/v1/platform/governance/settings", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getSettingHistory(key: string) {
  return apiRequest<{ key: string; versions: SettingVersion[] }>(
    `/api/v1/platform/governance/settings/${encodeURIComponent(key)}/history`,
  );
}

export function createGovernanceOverride(input: {
  branchId: string;
  departmentId?: number | null;
  roleCode: string;
  resource: string;
  action: string;
  effect: "allow" | "deny";
  reason: string;
}) {
  return apiRequest<Record<string, unknown>>("/api/v1/platform/governance/overrides", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function proposeCatalogueItem(input: {
  branchId?: string;
  code: string;
  name: string;
  category?: string;
  unitPriceCents: number;
}) {
  return apiRequest<{ id: string; code: string; name: string; status: string }>(
    "/api/v1/platform/governance/catalogue",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function approveCatalogueItem(itemId: string) {
  return apiRequest<{ id: string; status: string }>(
    `/api/v1/platform/governance/catalogue/${encodeURIComponent(itemId)}/approve`,
    { method: "POST" },
  );
}

// ---------------------------------------------------------------------------
// D1-06: Platform & HR — Requisition -> Hire & Employee Master
// ---------------------------------------------------------------------------
export interface HrEmployee {
  id: string;
  employeeCode: string;
  offerId: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  roleCode: string;
  staffCategory: string;
  branchId: string;
  departmentId: number | null;
  joiningDate: string | null;
  status: string;
}

export interface HrChecklistItem {
  id: string;
  itemKey: string;
  itemLabel: string;
  isCompleted: boolean;
  completedBy: string | null;
  completedAt: string | null;
  evidenceNote?: string | null;
  evidenceRef?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
}

export interface HrNotificationRow {
  id: string;
  recipientEmail: string;
  recipientName: string | null;
  stage: string;
  entityId: string | null;
  subject: string;
  bodyText: string;
  deliveryStatus: string;
  provider: string;
  createdAt: string;
}

export interface HrProvisionedLogin {
  userId: string;
  email: string;
  role: string;
  temporaryPassword: string | null;
  created: boolean;
}

export function createHrRequisition(input: {
  branchId?: string;
  departmentId?: number | null;
  roleCode: string;
  title: string;
  headcount?: number;
  justification?: string;
}) {
  return apiRequest<{ id: string; status: string; title: string; role_code: string }>(
    "/api/v1/platform/hr/requisitions",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function approveHrRequisition(requisitionId: string, decision: "Approved" | "Rejected") {
  return apiRequest<{ id: string; status: string }>(
    `/api/v1/platform/hr/requisitions/${encodeURIComponent(requisitionId)}/approve`,
    { method: "POST", body: JSON.stringify({ decision }) },
  );
}

export function createHrVacancy(input: { requisitionId: string; title?: string }) {
  return apiRequest<{ id: string; status: string; title: string }>(
    "/api/v1/platform/hr/vacancies",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function addHrApplicant(input: {
  vacancyId: string;
  fullName: string;
  email: string;
  phone?: string;
  notes?: string;
}) {
  return apiRequest<{ id: string; full_name: string; stage: string }>(
    "/api/v1/platform/hr/applicants",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function recordHrInterview(input: {
  applicantId: string;
  scheduledAt: string;
  score?: number | null;
  feedback?: string;
  recommendation?: string;
}) {
  return apiRequest<{ id: string; recommendation: string }>(
    "/api/v1/platform/hr/interviews",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function createHrOffer(input: {
  applicantId: string;
  branchId?: string;
  departmentId?: number | null;
  roleCode: string;
  salaryCents: number;
  joiningDate: string;
}) {
  return apiRequest<{ id: string; status: string }>(
    "/api/v1/platform/hr/offers",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function approveHrOfferAndHire(offerId: string) {
  return apiRequest<{
    employee: { id: string; employee_code: string; full_name: string; staff_category: string };
    checklist: Array<{ id: string; item_key: string; item_label: string; is_completed: boolean }>;
    provisionedLogin?: HrProvisionedLogin | null;
    notification?: { id: string; deliveryStatus: string; provider: string } | null;
  }>(`/api/v1/platform/hr/offers/${encodeURIComponent(offerId)}/approve`, { method: "POST" });
}

export function listHrEmployees(params?: { branchId?: string; staffCategory?: string }) {
  const qs = new URLSearchParams();
  if (params?.branchId) qs.set("branchId", params.branchId);
  if (params?.staffCategory) qs.set("staffCategory", params.staffCategory);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<{ employees: HrEmployee[] }>(`/api/v1/platform/hr/employees${query}`);
}

export interface HrRequisitionRow {
  id: string;
  branchId: string;
  roleCode: string;
  staffCategory: string;
  title: string;
  headcount: number;
  status: string;
  requestedBy: string;
}

export interface HrVacancyRow {
  id: string;
  requisitionId: string;
  title: string;
  status: string;
}

export interface HrApplicantRow {
  id: string;
  vacancyId: string;
  fullName: string;
  email: string;
  stage: string;
}

export interface HrOfferRow {
  id: string;
  applicantId: string;
  applicantName: string;
  roleCode: string;
  staffCategory: string;
  joiningDate: string;
  status: string;
}

export function listHrRequisitions() {
  return apiRequest<{ requisitions: HrRequisitionRow[] }>("/api/v1/platform/hr/requisitions");
}

export function listHrVacancies() {
  return apiRequest<{ vacancies: HrVacancyRow[] }>("/api/v1/platform/hr/vacancies");
}

export function listHrApplicants() {
  return apiRequest<{ applicants: HrApplicantRow[] }>("/api/v1/platform/hr/applicants");
}

export function listHrOffers() {
  return apiRequest<{ offers: HrOfferRow[] }>("/api/v1/platform/hr/offers");
}

export function getHrEmployeeChecklist(employeeId: string) {
  return apiRequest<{ employeeId: string; items: HrChecklistItem[] }>(
    `/api/v1/platform/hr/employees/${encodeURIComponent(employeeId)}/checklist`,
  );
}

export function toggleHrChecklistItem(
  employeeId: string,
  itemId: string,
  isCompleted: boolean,
  evidence?: { evidenceNote?: string; evidenceRef?: string },
) {
  return apiRequest<{ item: HrChecklistItem; pendingCount: number; employeeStatus: string }>(
    `/api/v1/platform/hr/employees/${encodeURIComponent(employeeId)}/checklist/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        isCompleted,
        ...(evidence?.evidenceNote !== undefined ? { evidenceNote: evidence.evidenceNote } : {}),
        ...(evidence?.evidenceRef !== undefined ? { evidenceRef: evidence.evidenceRef } : {}),
      }),
    },
  );
}

export function separateHrEmployee(employeeId: string, reason: string) {
  return apiRequest<{ employee: HrEmployee; loginLocked: boolean }>(
    `/api/v1/platform/hr/employees/${encodeURIComponent(employeeId)}/separate`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export function listHrNotifications(email?: string) {
  const qs = email ? `?email=${encodeURIComponent(email)}` : "";
  return apiRequest<{ notifications: HrNotificationRow[] }>(`/api/v1/platform/hr/notifications${qs}`);
}

// ---------------------------------------------------------------------------
// D1-07: Credentials, Clinical Privileges, Expiry Review & Appointment Letters
// ---------------------------------------------------------------------------
export interface HrCredentialRow {
  id: string;
  employeeId: string;
  credentialType: string;
  licenseNumber: string;
  issuingAuthority: string | null;
  issuedDate: string | null;
  expiryDate: string | null;
  documentRef: string | null;
  verificationStatus: string;
  submittedBy: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
}

export interface HrReviewTaskRow {
  id: string;
  employeeId: string;
  credentialId: string;
  taskType: string;
  dueDate: string | null;
  status: string;
  assignedRole: string;
  createdAt: string;
}

export function listHrCredentials(employeeId?: string) {
  const qs = employeeId ? `?employeeId=${encodeURIComponent(employeeId)}` : "";
  return apiRequest<{ credentials: HrCredentialRow[] }>(`/api/v1/platform/hr/credentials${qs}`);
}

export function addHrCredential(input: {
  employeeId: string;
  credentialType: string;
  licenseNumber: string;
  issuingAuthority?: string;
  issuedDate?: string;
  expiryDate?: string;
  documentRef?: string;
}) {
  return apiRequest<HrCredentialRow>("/api/v1/platform/hr/credentials", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function verifyHrCredential(credentialId: string, decision: "Verified" | "Rejected") {
  return apiRequest<HrCredentialRow>(
    `/api/v1/platform/hr/credentials/${encodeURIComponent(credentialId)}/verify`,
    { method: "POST", body: JSON.stringify({ decision }) },
  );
}

export function grantHrPrivilege(input: {
  employeeId: string;
  privilegeCode: string;
  credentialId: string;
}) {
  return apiRequest<{ id: string; status: string; privilegeCode: string }>(
    "/api/v1/platform/hr/privileges",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function checkHrPrivilege(employeeId: string, privilegeCode: string) {
  return apiRequest<{ allowed: boolean; privilegeId?: string }>(
    "/api/v1/platform/hr/privileges/check",
    { method: "POST", body: JSON.stringify({ employeeId, privilegeCode }) },
  );
}

export function scanExpiredCredentials() {
  return apiRequest<{ expiredCount: number; tasksCreated: number }>(
    "/api/v1/platform/hr/credentials/scan-expiry",
    { method: "POST" },
  );
}

export function listHrReviewTasks() {
  return apiRequest<{ tasks: HrReviewTaskRow[] }>("/api/v1/platform/hr/review-tasks");
}

export function issueHrAppointmentLetter(input: {
  employeeId: string;
  salarySummary?: string;
  termsSummary?: string;
}) {
  return apiRequest<{ letter: { id: string; letterRef: string; status: string } }>(
    "/api/v1/platform/hr/letters",
    { method: "POST", body: JSON.stringify(input) },
  );
}

// ---------------------------------------------------------------------------
// D1-08: Shift Rosters, On-Call, Attendance/Overtime & Shift Swaps
// ---------------------------------------------------------------------------
export interface HrRosterRow {
  id: string;
  employeeId: string;
  branchId: string;
  locationName: string | null;
  roleCode: string;
  shiftType: string;
  startsAt: string;
  endsAt: string;
  collisionWarning: boolean;
  restWarning: boolean;
  warningDetails: string | null;
  managerOverrideBy: string | null;
  publishedEventKey: string | null;
  status: string;
}

export interface HrAttendanceRow {
  id: string;
  employeeId: string;
  rosterId: string | null;
  workDate: string;
  clockIn: string;
  clockOut: string | null;
  totalMinutes: number;
  overtimeMinutes: number;
  status: string;
}

export interface HrSwapRow {
  id: string;
  rosterId: string;
  requesterEmployeeId: string;
  targetEmployeeId: string;
  reason: string | null;
  status: string;
  approvedBy: string | null;
}

export function listHrRosters() {
  return apiRequest<{ rosters: HrRosterRow[] }>("/api/v1/platform/hr/rosters");
}

export function createHrRoster(input: {
  employeeId: string;
  roleCode: string;
  shiftType: string;
  locationName?: string;
  startsAt: string;
  endsAt: string;
  managerOverride?: boolean;
}) {
  return apiRequest<{ roster: HrRosterRow; warnings: { collisionWarning: boolean; restWarning: boolean } }>(
    "/api/v1/platform/hr/rosters",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function publishHrRoster(rosterId: string) {
  return apiRequest<{ rosterId: string; targetDomain: string; eventKey: string; alreadyPublished: boolean }>(
    `/api/v1/platform/hr/rosters/${encodeURIComponent(rosterId)}/publish`,
    { method: "POST" },
  );
}

export function listHrAttendance() {
  return apiRequest<{ attendance: HrAttendanceRow[] }>("/api/v1/platform/hr/attendance");
}

export function recordHrAttendance(input: {
  employeeId: string;
  rosterId?: string | null;
  workDate: string;
  clockIn: string;
  clockOut?: string | null;
  status?: string;
}) {
  return apiRequest<HrAttendanceRow>("/api/v1/platform/hr/attendance", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listHrSwaps() {
  return apiRequest<{ swaps: HrSwapRow[] }>("/api/v1/platform/hr/swaps");
}

export function requestHrSwap(input: {
  rosterId: string;
  requesterEmployeeId: string;
  targetEmployeeId: string;
  reason?: string;
}) {
  return apiRequest<HrSwapRow>("/api/v1/platform/hr/swaps", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function approveHrSwap(swapId: string, decision: "Approved" | "Rejected") {
  return apiRequest<HrSwapRow>(
    `/api/v1/platform/hr/swaps/${encodeURIComponent(swapId)}/approve`,
    { method: "POST", body: JSON.stringify({ decision }) },
  );
}

// ---------------------------------------------------------------------------
// D1-09: Leave Balances, Approvals, Attendance Corrections & Payroll Inputs
// ---------------------------------------------------------------------------
export interface HrLeaveBalanceRow {
  id: string;
  employeeId: string;
  leaveType: string;
  year: number;
  allocatedDays: number;
  usedDays: number;
  remainingDays: number;
}

export interface HrLeaveRequestRow {
  id: string;
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: string;
  requestedBy: string;
  approvedBy: string | null;
}

export interface HrPayrollInputRow {
  id: string;
  employeeId: string;
  payPeriod: string;
  version: number;
  baseSalaryCents: number;
  overtimeMinutes: number;
  overtimePayCents: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeductionCents: number;
  allowancesCents: number;
  deductionsCents: number;
  netPayCents: number;
  isActive: boolean;
  status: string;
}

export function getHrLeaveBalances(employeeId: string, year?: number) {
  const qs = new URLSearchParams({ employeeId, ...(year ? { year: String(year) } : {}) });
  return apiRequest<{ balances: HrLeaveBalanceRow[] }>(`/api/v1/platform/hr/leaves/balances?${qs}`);
}

export function listHrLeaves() {
  return apiRequest<{ leaves: HrLeaveRequestRow[] }>("/api/v1/platform/hr/leaves");
}

export function submitHrLeave(input: {
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason?: string;
}) {
  return apiRequest<HrLeaveRequestRow>("/api/v1/platform/hr/leaves", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function approveHrLeave(leaveId: string, decision: "Approved" | "Rejected") {
  return apiRequest<{ request: HrLeaveRequestRow; affectedRosters: number }>(
    `/api/v1/platform/hr/leaves/${encodeURIComponent(leaveId)}/approve`,
    { method: "POST", body: JSON.stringify({ decision }) },
  );
}

export function upsertHrSalaryStructure(input: {
  employeeId: string;
  baseSalaryCents: number;
  allowancesCents?: number;
  deductionsCents?: number;
  effectiveFrom: string;
}) {
  return apiRequest<{ id: string; version: number; isActive: boolean }>(
    "/api/v1/platform/hr/salary-structures",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function listHrPayrollInputs() {
  return apiRequest<{ payrollInputs: HrPayrollInputRow[] }>("/api/v1/platform/hr/payroll-inputs");
}

export function generateHrPayrollInput(input: {
  employeeId: string;
  payPeriod: string;
  unpaidLeaveDays?: number;
}) {
  return apiRequest<HrPayrollInputRow>("/api/v1/platform/hr/payroll-inputs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
