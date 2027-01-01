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

export async function createLiveStaff(input: CreateStaffInput) {
  const res = await fetch("/api/v1/platform/staff", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({ ok: false }))) as ApiEnvelope<{
    userId: string;
    email: string;
    role: string;
    doctorId: string | null;
  }>;
  if (!res.ok || !data.ok || !data.data) {
    throw new Error(getErrMessage(data, `Request failed (${res.status})`));
  }
  return data.data;
}

export async function createLiveDepartment(input: CreateDepartmentInput) {
  const res = await fetch("/api/v1/platform/departments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({ ok: false }))) as ApiEnvelope<{
    id: number;
    code: string;
    name: string;
  }>;
  if (!res.ok || !data.ok || !data.data) {
    throw new Error(getErrMessage(data, `Request failed (${res.status})`));
  }
  return data.data;
}
