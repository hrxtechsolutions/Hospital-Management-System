import { useEffect, useState, type FormEvent } from "react";
import { d2Api, type D2ActorHeaders } from "../api/d2";
import { Badge } from "../ui";

export function D2OpdWorkspace({
  actor,
  doctors,
}: {
  actor: D2ActorHeaders;
  doctors: { id: string; name: string; data: Record<string, string> }[];
}) {
  const [queue, setQueue] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [activeEnc, setActiveEnc] = useState<any | null>(null);

  async function refresh() {
    setError("");
    const [qRes, pRes] = await Promise.all([d2Api.getOpdQueue(actor), d2Api.listPatients(actor, 50, 0)]);
    if (!qRes.ok) setError(qRes.error || "Unable to load OPD queue.");
    else setQueue(qRes.data?.items ?? []);
    if (pRes.ok) setPatients(pRes.data?.items ?? []);
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor.role, actor.branchId]);

  async function handleCheckIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMsg("");
    const fd = new FormData(e.currentTarget);
    const res = await d2Api.checkInOpd(actor, {
      patientId: String(fd.get("patientId") || ""),
      doctorId: String(fd.get("doctorId") || ""),
      priority: String(fd.get("priority") || "Normal"),
      chiefComplaint: String(fd.get("chiefComplaint") || ""),
      branchId: actor.branchId || "OPD-1",
    });
    if (!res.ok) {
      setError(res.error || "Check-in failed.");
      return;
    }
    setMsg(`Token ${res.data?.token?.token_number} issued · Encounter ${res.data?.encounter?.id}`);
    e.currentTarget.reset();
    await refresh();
  }

  async function setQueueStatus(tokenId: string, status: string) {
    const res = await d2Api.updateQueueStatus(actor, tokenId, status);
    if (!res.ok) {
      setError(res.error || "Failed to update token status.");
      return;
    }
    await refresh();
  }

  async function submitConsult(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeEnc) return;
    const fd = new FormData(e.currentTarget);
    const sign = Boolean(fd.get("sign"));
    const res = await d2Api.saveConsultation(actor, activeEnc.encounter_id, {
      chiefComplaint: String(fd.get("chiefComplaint") || ""),
      examination: String(fd.get("examination") || ""),
      diagnosis: String(fd.get("diagnosis") || ""),
      treatmentPlan: String(fd.get("treatmentPlan") || ""),
      followupDate: String(fd.get("followupDate") || ""),
      handoffTarget: String(fd.get("handoffTarget") || ""),
      sign,
    });
    if (!res.ok) {
      setError(res.error || "Failed to save consultation.");
      return;
    }
    const labTest = String(fd.get("labTest") || "").trim();
    if (labTest) {
      await d2Api.createOrder(actor, activeEnc.encounter_id, {
        patientId: activeEnc.patient_id,
        category: "Laboratory",
        testName: labTest,
      });
    }
    const med = String(fd.get("medicationName") || "").trim();
    if (med) {
      await d2Api.createPrescription(actor, activeEnc.encounter_id, {
        patientId: activeEnc.patient_id,
        medicationName: med,
        dosage: String(fd.get("dosage") || "500mg"),
        frequency: String(fd.get("frequency") || "BD"),
      });
    }
    setMsg(`Consultation ${activeEnc.encounter_id} saved${sign ? " and signed" : ""}.`);
    setActiveEnc(null);
    await refresh();
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">OPD Reception, Visit Queue &amp; Consultation</h2>
          <p className="text-xs text-muted">Branch: {actor.branchId || "OPD-1"} · Live tokens &amp; encounters</p>
        </div>
        <button type="button" className="mini" onClick={() => void refresh()}>Refresh queue</button>
      </div>

      {msg && <div role="status" className="rounded-lg border border-primary/30 bg-primary-soft px-3 py-2 text-xs text-primary">{msg}</div>}
      {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}

      {(actor.role === "Reception" || actor.role === "Nurse" || actor.role === "Admin") && (
        <form onSubmit={(e) => void handleCheckIn(e)} className="grid gap-3 rounded-xl border border-line bg-canvas/60 p-4 sm:grid-cols-5">
          <select name="patientId" required className="mini" aria-label="Select patient for check-in">
            <option value="">Select patient…</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.mrn || p.id})</option>
            ))}
          </select>
          <select name="doctorId" required className="mini" aria-label="Select doctor">
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select name="priority" className="mini" aria-label="Priority">
            <option value="Normal">Normal</option>
            <option value="Urgent">Urgent</option>
          </select>
          <input name="chiefComplaint" placeholder="Presenting complaint…" className="mini" />
          <button type="submit" className="btn action !min-h-9 !text-xs">Check in &amp; Issue Token</button>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-canvas text-xs text-muted">
            <tr>
              <th className="px-3 py-2.5">Token</th>
              <th className="px-3 py-2.5">Patient</th>
              <th className="px-3 py-2.5">Doctor</th>
              <th className="px-3 py-2.5">Wait</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {queue.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-xs text-muted">No patients currently in OPD queue.</td></tr>
            ) : (
              queue.map((q) => (
                <tr key={q.id}>
                  <td className="px-3 py-2.5 font-mono text-xs font-semibold text-primary">{q.token_number}</td>
                  <td className="px-3 py-2.5">{q.patientName || q.patient_id} <span className="text-xs text-muted">{q.patientMrn || ""}</span></td>
                  <td className="px-3 py-2.5 text-xs">{q.doctorName || q.doctor_id}</td>
                  <td className="px-3 py-2.5 text-xs text-muted">{q.waitMinutes ?? 0} min</td>
                  <td className="px-3 py-2.5"><Badge value={q.status} /></td>
                  <td className="px-3 py-2.5 text-right space-x-1">
                    {q.status === "Waiting" && <button type="button" className="mini" onClick={() => void setQueueStatus(q.id, "Called")}>Call</button>}
                    {(q.status === "Called" || q.status === "Waiting") && <button type="button" className="mini" onClick={() => void setQueueStatus(q.id, "InConsultation")}>Start</button>}
                    {q.status === "InConsultation" && <button type="button" className="mini" onClick={() => void setQueueStatus(q.id, "Completed")}>Complete</button>}
                    {actor.role === "Doctor" && q.status !== "Completed" && (
                      <button type="button" className="btn action !min-h-8 !px-2.5 !py-1 !text-xs" onClick={() => setActiveEnc(q)}>Consult</button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {activeEnc && (
        <form onSubmit={(e) => void submitConsult(e)} className="grid gap-3 rounded-xl border border-primary/40 bg-white p-4 sm:grid-cols-2">
          <div className="flex items-center justify-between sm:col-span-2">
            <h3 className="font-semibold">OPD Consultation · {activeEnc.encounter_id} ({activeEnc.patientName})</h3>
            <button type="button" className="mini" onClick={() => setActiveEnc(null)}>Close</button>
          </div>
          <label className="text-xs font-semibold">Presenting complaint<textarea name="chiefComplaint" className="mini mt-1 w-full" /></label>
          <label className="text-xs font-semibold">Clinical examination<textarea name="examination" className="mini mt-1 w-full" /></label>
          <label className="text-xs font-semibold">Diagnosis *<input name="diagnosis" required className="mini mt-1 w-full" /></label>
          <label className="text-xs font-semibold">Treatment plan<input name="treatmentPlan" className="mini mt-1 w-full" /></label>
          <label className="text-xs font-semibold">Signed Lab Order (for D4)<input name="labTest" placeholder="e.g. Complete Blood Count" className="mini mt-1 w-full" /></label>
          <label className="text-xs font-semibold">Signed Prescription (for D4)<input name="medicationName" placeholder="e.g. Paracetamol 500mg" className="mini mt-1 w-full" /></label>
          <label className="text-xs font-semibold">Follow-up date<input name="followupDate" type="date" className="mini mt-1 w-full" /></label>
          <label className="text-xs font-semibold">Handoff target
            <select name="handoffTarget" className="mini mt-1 w-full">
              <option value="FollowUp">OPD Follow-up</option>
              <option value="D3_IPD">D3 IPD Admission</option>
              <option value="D3_Emergency">D3 Emergency</option>
              <option value="Discharged">Home / Discharged</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold sm:col-span-2">
            <input type="checkbox" name="sign" defaultChecked /> Sign clinical note &amp; orders
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="submit" className="btn action">Save Consultation &amp; Orders</button>
          </div>
        </form>
      )}
    </div>
  );
}
