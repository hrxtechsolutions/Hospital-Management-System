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
