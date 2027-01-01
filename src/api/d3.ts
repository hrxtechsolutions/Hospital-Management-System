export type D3ActorHeaders = {
  role: string;
  userId?: string;
  userName?: string;
};

function buildHeaders(actor: D3ActorHeaders): HeadersInit {
  return {
    "Content-Type": "application/json",
    "x-hms-role": actor.role,
    "x-hms-user-id": actor.userId || "USR-SYSTEM",
    "x-hms-user-name": actor.userName || actor.role,
  };
}

async function request<T>(url: string, actor: D3ActorHeaders, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: { ...buildHeaders(actor), ...(options?.headers || {}) },
  });
  const data = (await res.json()) as T & { ok?: boolean; error?: string; message?: string };
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data;
}

export type D3EmergencyCase = {
  id: string;
  patient_id: string;
  encounter_id: string | null;
  chief_complaint: string;
  triage_priority: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  triage_notes: string | null;
  status: "WAITING" | "IN_TREATMENT" | "ADMITTED" | "DISCHARGED";
  admitted_admission_id: string | null;
  attending_doctor: string | null;
  arrived_at: string;
};

export type D3Bed = {
  id: string;
  ward: string;
  room: string;
  bed_type: "GENERAL" | "ICU" | "PRIVATE" | "SEMI_PRIVATE" | "ER";
  status: "AVAILABLE" | "OCCUPIED" | "VACATED" | "CLEANING";
  current_admission_id: string | null;
  current_patient_id: string | null;
};

export type D3Admission = {
  id: string;
  patient_id: string;
  encounter_id: string | null;
  emergency_case_id: string | null;
  department: string;
  doctor_id: string | null;
  doctor_name: string;
  admission_reason: string;
  care_unit: "WARD" | "ICU";
  bed_id: string | null;
  admission_date: string;
  status: "ADMITTED" | "DISCHARGED";
};

export type D3BedTransfer = {
  id: string;
  admission_id: string;
  patient_id: string;
  from_bed_id: string | null;
  to_bed_id: string;
  reason: string | null;
  transferred_by: string | null;
  transferred_at: string;
};

export type D3CleaningTask = {
  id: string;
  bed_id: string;
  admission_id: string | null;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  requested_at: string;
  completed_at: string | null;
  completed_by: string | null;
};

export type D3NursingNote = {
  id: string;
  admission_id: string;
  patient_id: string;
  note: string;
  nurse_name: string;
  created_at: string;
};

export type D3NursingTask = {
  id: string;
  admission_id: string;
  patient_id: string;
  title: string;
  due_time: string | null;
  status: "PENDING" | "DONE";
  assigned_to: string | null;
  created_at: string;
};

export type D3OtProcedure = {
  id: string;
  admission_id: string | null;
  patient_id: string;
  procedure_name: string;
  theatre_room: string;
  surgeon_name: string;
  anesthetist_name: string | null;
  scheduled_at: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  procedure_notes: string | null;
  post_op_notes: string | null;
};

export type D3IcuObservation = {
  id: string;
  admission_id: string;
  patient_id: string;
  observation: string;
  ventilator_status: string | null;
  spo2: string | null;
  heart_rate: string | null;
  bp: string | null;
  recorded_by: string | null;
  recorded_at: string;
};

export type D3Discharge = {
  id: string;
  admission_id: string;
  patient_id: string;
  doctor_name: string;
  disposition: "HOME" | "TRANSFERRED" | "LAMA" | "EXPIRED" | "REHAB";
  discharge_summary: string;
  follow_up_instructions: string | null;
  discharged_at: string;
};

export type D3Overview = {
  ok: boolean;
  emergencyCases: D3EmergencyCase[];
  beds: D3Bed[];
  admissions: D3Admission[];
  transfers: D3BedTransfer[];
  cleaningTasks: D3CleaningTask[];
  nursingNotes: D3NursingNote[];
  nursingTasks: D3NursingTask[];
  otProcedures: D3OtProcedure[];
  icuObservations: D3IcuObservation[];
  discharges: D3Discharge[];
  vitals: { id: string; patient_id: string; pressure: string; pulse: string; temperature: string; oxygen: string; recorded_date: string }[];
  patients: { id: string; name: string; mrn?: string; phone?: string; blood?: string; allergies?: string }[];
  doctors: { id: string; name: string; specialty: string }[];
  clinicalOrders: { id: string; patient_id: string; encounter_id: string | null; order_type: string; test_or_item: string; status: string; ordered_at: string }[];
};

export const d3Api = {
  overview: (actor: D3ActorHeaders) => request<D3Overview>("/api/d3/overview", actor),

  createEmergency: (actor: D3ActorHeaders, body: { patientId: string; encounterId?: string; chiefComplaint: string; triagePriority: string; triageNotes?: string; attendingDoctor?: string }) =>
    request("/api/d3/emergency", actor, { method: "POST", body: JSON.stringify(body) }),

  createTempEmergency: (actor: D3ActorHeaders, body: { tempLabel?: string; chiefComplaint: string; triagePriority: string; triageNotes?: string; attendingDoctor?: string }) =>
    request("/api/d3/emergency/temporary", actor, { method: "POST", body: JSON.stringify(body) }),

  reconcileEmergencyIdentity: (actor: D3ActorHeaders, emergencyCaseId: string, body: { patientId: string; notes?: string }) =>
    request(`/api/d3/emergency/${encodeURIComponent(emergencyCaseId)}/reconcile`, actor, { method: "POST", body: JSON.stringify(body) }),

  updateEmergency: (actor: D3ActorHeaders, id: string, body: { status?: string; triagePriority?: string; triageNotes?: string }) =>
    request(`/api/d3/emergency/${encodeURIComponent(id)}`, actor, { method: "PATCH", body: JSON.stringify(body) }),

  admitPatient: (actor: D3ActorHeaders, body: { patientId: string; encounterId?: string; emergencyCaseId?: string; department: string; doctorId?: string; doctorName: string; admissionReason: string; careUnit: "WARD" | "ICU"; bedId?: string }) =>
    request("/api/d3/admissions", actor, { method: "POST", body: JSON.stringify(body) }),

  transferBed: (actor: D3ActorHeaders, body: { admissionId: string; toBedId: string; reason?: string }) =>
    request("/api/d3/beds/transfer", actor, { method: "POST", body: JSON.stringify(body) }),

  updateBedStatus: (actor: D3ActorHeaders, bedId: string, status: "AVAILABLE" | "CLEANING" | "VACATED") =>
    request(`/api/d3/beds/${encodeURIComponent(bedId)}/status`, actor, { method: "PATCH", body: JSON.stringify({ status }) }),

  recordVitals: (actor: D3ActorHeaders, body: { patientId: string; pressure: string; pulse: string; temperature: string; oxygen: string }) =>
    request("/api/d3/nursing/vitals", actor, { method: "POST", body: JSON.stringify(body) }),

  addNursingNote: (actor: D3ActorHeaders, body: { admissionId: string; patientId: string; note: string }) =>
    request("/api/d3/nursing/notes", actor, { method: "POST", body: JSON.stringify(body) }),

  addNursingTask: (actor: D3ActorHeaders, body: { admissionId: string; patientId: string; title: string; dueTime?: string }) =>
    request("/api/d3/nursing/tasks", actor, { method: "POST", body: JSON.stringify(body) }),

  toggleNursingTask: (actor: D3ActorHeaders, id: string, status: "PENDING" | "DONE") =>
    request(`/api/d3/nursing/tasks/${encodeURIComponent(id)}`, actor, { method: "PATCH", body: JSON.stringify({ status }) }),

  scheduleOt: (actor: D3ActorHeaders, body: { admissionId?: string; patientId: string; procedureName: string; theatreRoom: string; surgeonName: string; anesthetistName?: string; scheduledAt: string }) =>
    request("/api/d3/ot", actor, { method: "POST", body: JSON.stringify(body) }),

  updateOt: (actor: D3ActorHeaders, id: string, body: { status?: string; procedureNotes?: string; postOpNotes?: string }) =>
    request(`/api/d3/ot/${encodeURIComponent(id)}`, actor, { method: "PATCH", body: JSON.stringify(body) }),

  addIcuObservation: (actor: D3ActorHeaders, body: { admissionId: string; patientId: string; observation: string; ventilatorStatus?: string; spo2?: string; heartRate?: string; bp?: string }) =>
    request("/api/d3/icu/observations", actor, { method: "POST", body: JSON.stringify(body) }),

  dischargePatient: (actor: D3ActorHeaders, body: { admissionId: string; disposition: string; dischargeSummary: string; followUpInstructions?: string }) =>
    request("/api/d3/discharges", actor, { method: "POST", body: JSON.stringify(body) }),
};
