/**
 * D2-Owned API Client for Patient Master, MRN, Appointments, OPD Queue,
 * Encounters, Clinical Orders/Prescriptions, and Patient Portal.
 */

export type D2ActorHeaders = {
  role: string;
  userId?: string;
  hospitalId?: string;
  branchId?: string;
  patientId?: string;
};

function headers(actor: D2ActorHeaders): HeadersInit {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "x-hms-role": actor.role,
    "x-hms-hospital-id": actor.hospitalId ?? "HOSP-001",
    "x-hms-branch-id": actor.branchId ?? "OPD-1",
  };
  if (actor.userId) h["x-hms-user-id"] = actor.userId;
  if (actor.patientId) h["x-hms-patient-id"] = actor.patientId;
  return h;
}

async function requestJson<T>(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; data?: T; error?: string; raw?: any }> {
  try {
    const res = await fetch(url, init);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, error: body.message || body.error || `HTTP ${res.status}`, raw: body };
    }
    return { ok: true, status: res.status, data: body as T, raw: body };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : "Network error" };
  }
}

export const d2Api = {
  searchPatients(actor: D2ActorHeaders, q: string, limit = 25, offset = 0) {
    return requestJson<{ ok: true; total: number; items: any[] }>(
      `/api/patients/search?q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}`,
      { headers: headers(actor) },
    );
  },
  listPatients(actor: D2ActorHeaders, limit = 25, offset = 0) {
    return requestJson<{ ok: true; total: number; items: any[] }>(
      `/api/patients?limit=${limit}&offset=${offset}`,
      { headers: headers(actor) },
    );
  },
  registerPatient(actor: D2ActorHeaders, payload: Record<string, unknown>) {
    return requestJson<{ ok: true; patient: any }>(`/api/patients`, {
      method: "POST",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
  getPatientDetail(actor: D2ActorHeaders, patientId: string) {
    return requestJson<{ ok: true; patient: any; appointments: any[]; encounters: any[]; orders: any[]; prescriptions: any[] }>(
      `/api/patients/${encodeURIComponent(patientId)}`,
      { headers: headers(actor) },
    );
  },
  updatePatient(actor: D2ActorHeaders, patientId: string, payload: Record<string, unknown>) {
    return requestJson<{ ok: true; patient: any }>(`/api/patients/${encodeURIComponent(patientId)}`, {
      method: "PATCH",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
  listAppointments(actor: D2ActorHeaders, limit = 25, offset = 0) {
    return requestJson<{ ok: true; total: number; items: any[] }>(
      `/api/appointments?limit=${limit}&offset=${offset}`,
      { headers: headers(actor) },
    );
  },
  bookAppointment(actor: D2ActorHeaders, payload: Record<string, unknown>) {
    return requestJson<{ ok: true; appointment: any }>(`/api/appointments`, {
      method: "POST",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
  checkInOpd(actor: D2ActorHeaders, payload: Record<string, unknown>) {
    return requestJson<{ ok: true; encounter: any; token: any }>(`/api/opd/check-in`, {
      method: "POST",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
  getOpdQueue(actor: D2ActorHeaders) {
    return requestJson<{ ok: true; items: any[] }>(`/api/opd/queue`, { headers: headers(actor) });
  },
  updateQueueStatus(actor: D2ActorHeaders, tokenId: string, status: string) {
    return requestJson<{ ok: true; token: any }>(`/api/opd/queue/${encodeURIComponent(tokenId)}`, {
      method: "PATCH",
      headers: headers(actor),
      body: JSON.stringify({ status }),
    });
  },
  saveConsultation(actor: D2ActorHeaders, encounterId: string, payload: Record<string, unknown>) {
    return requestJson<{ ok: true; encounter: any }>(`/api/encounters/${encodeURIComponent(encounterId)}/consult`, {
      method: "POST",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
  createOrder(actor: D2ActorHeaders, encounterId: string, payload: Record<string, unknown>) {
    return requestJson<{ ok: true; order: any }>(`/api/encounters/${encodeURIComponent(encounterId)}/orders`, {
      method: "POST",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
  releaseOrderToPatient(actor: D2ActorHeaders, orderId: string) {
    return requestJson<{ ok: true; order: any }>(`/api/orders/${encodeURIComponent(orderId)}/release`, {
      method: "POST",
      headers: headers(actor),
    });
  },
  createPrescription(actor: D2ActorHeaders, encounterId: string, payload: Record<string, unknown>) {
    return requestJson<{ ok: true; prescription: any }>(`/api/encounters/${encodeURIComponent(encounterId)}/prescriptions`, {
      method: "POST",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
  getPortalMe(actor: D2ActorHeaders) {
    return requestJson<{ ok: true; patient: any; appointments: any[]; encounters: any[]; releasedReports: any[]; prescriptions: any[]; consents: any[] }>(
      `/api/portal/me`,
      { headers: headers(actor) },
    );
  },
  grantConsent(actor: D2ActorHeaders, payload: { caregiverName: string; caregiverContact: string; scope?: string }) {
    return requestJson<{ ok: true; consent: any }>(`/api/portal/consents`, {
      method: "POST",
      headers: headers(actor),
      body: JSON.stringify(payload),
    });
  },
};
