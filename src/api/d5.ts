import type { Role } from "../demo-auth";

export type D5PaymentInput = {
  billId: string;
  amountCents: number;
  method: "Cash" | "UPI" | "Card" | "Online";
  patientId?: string;
};

export async function loginD5Session(email: string, role: Role, password: string): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, role, password }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)hms_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

export async function postD5Payment(_role: Role, payload: D5PaymentInput) {
  try {
    const res = await fetch("/api/d5/cashier/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-csrf-token": getCsrfToken() },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, offline: true };
  }
}

export async function fetchD5Resource<T>(_role: Role, path: string): Promise<T | null> {
  try {
    const res = await fetch(`/api/d5/${path}`, {
      credentials: "include",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// --- D5-03 Billing Extensions ---
async function d5Fetch(path: string, init?: RequestInit) {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const d503Api = {
  getTariffCategories: () => d5Fetch("/api/d5/v3/tariffs/categories"),
  getTariffHistory: (serviceCode: string) => d5Fetch(`/api/d5/v3/tariffs/${encodeURIComponent(serviceCode)}/history`),
  setTariffStatus: (id: string, isActive: boolean) =>
    d5Fetch(`/api/d5/v3/tariffs/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
  createOpdCharge: (body: Record<string, unknown>) =>
    d5Fetch("/api/d5/v3/opd/charges", { method: "POST", body: JSON.stringify(body) }),
  createIpdCharge: (body: Record<string, unknown>) =>
    d5Fetch("/api/d5/v3/ipd/charges", { method: "POST", body: JSON.stringify(body) }),
  getEstimates: () => d5Fetch("/api/d5/v3/estimates"),
  createEstimate: (body: Record<string, unknown>) =>
    d5Fetch("/api/d5/v3/estimates", { method: "POST", body: JSON.stringify(body) }),
  approveEstimate: (id: string) =>
    d5Fetch(`/api/d5/v3/estimates/${encodeURIComponent(id)}/approve`, { method: "POST", body: JSON.stringify({}) }),
  convertEstimate: (id: string) =>
    d5Fetch(`/api/d5/v3/estimates/${encodeURIComponent(id)}/convert`, { method: "POST", body: JSON.stringify({}) }),
  getPackages: () => d5Fetch("/api/d5/v3/packages"),
  createPackage: (body: Record<string, unknown>) =>
    d5Fetch("/api/d5/v3/packages", { method: "POST", body: JSON.stringify(body) }),
  getDiscounts: () => d5Fetch("/api/d5/v3/discounts"),
  createDiscount: (body: Record<string, unknown>) =>
    d5Fetch("/api/d5/v3/discounts", { method: "POST", body: JSON.stringify(body) }),
  decideDiscount: (id: string, decision: "Approved" | "Rejected") =>
    d5Fetch(`/api/d5/v3/discounts/${encodeURIComponent(id)}/decision`, { method: "POST", body: JSON.stringify({ decision }) }),
  getInvoiceReconciliation: (id: string) =>
    d5Fetch(`/api/d5/v3/invoices/${encodeURIComponent(id)}/reconciliation`),
  getDepartmentFinance: (department: string) =>
    d5Fetch(`/api/d5/v3/department-finance?department=${encodeURIComponent(department)}`),
};

// --- D5-04 Cashier, Payment Intents, Shifts & Reconciliation ---
export const d504Api = {
  getDeposits: () => d5Fetch("/api/d5/v4/deposits"),
  createDeposit: (body: Record<string, unknown>) => d5Fetch("/api/d5/v4/deposits", { method: "POST", body: JSON.stringify(body) }),
  getCreditNotes: () => d5Fetch("/api/d5/v4/credit-notes"),
  createCreditNote: (body: Record<string, unknown>) => d5Fetch("/api/d5/v4/credit-notes", { method: "POST", body: JSON.stringify(body) }),
  getReceipts: () => d5Fetch("/api/d5/v4/receipts"),
  getShifts: () => d5Fetch("/api/d5/v4/shifts"),
  openShift: (openingCashPaise: number) => d5Fetch("/api/d5/v4/shifts/open", { method: "POST", body: JSON.stringify({ openingCashPaise }) }),
  closeShift: (id: string, actualCashPaise: number) => d5Fetch(`/api/d5/v4/shifts/${encodeURIComponent(id)}/close`, { method: "POST", body: JSON.stringify({ actualCashPaise }) }),
  getReconciliation: () => d5Fetch("/api/d5/v4/reconciliation"),
};
