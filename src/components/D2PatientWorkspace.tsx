import { useEffect, useState, type FormEvent } from "react";
import { d2Api, type D2ActorHeaders } from "../api/d2";
import { Badge, Icon } from "../ui";

export function D2PatientWorkspace({ actor }: { actor: D2ActorHeaders }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<any | null>(null);
  const [showRegister, setShowRegister] = useState(false);
  const [duplicates, setDuplicates] = useState<any[] | null>(null);
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const canRegister = actor.role === "Reception" || actor.role === "Admin" || actor.role === "SuperAdmin";

  async function loadPatients(qText = query, off = offset) {
    setLoading(true);
    setError("");
    const res = qText.trim()
      ? await d2Api.searchPatients(actor, qText.trim(), 25, off)
      : await d2Api.listPatients(actor, 25, off);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || "Unable to reach patient database API.");
      return;
    }
    setItems(res.data?.items ?? []);
    setTotal(res.data?.total ?? 0);
  }

  useEffect(() => {
    void loadPatients("", 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor.role, actor.branchId]);

  async function openDetail(patientId: string) {
    setError("");
    const res = await d2Api.getPatientDetail(actor, patientId);
    if (!res.ok) {
      setError(res.error || "Failed to load patient profile.");
      return;
    }
    setSelected(res.data);
  }

  async function submitRegistration(e: FormEvent<HTMLFormElement>, confirmNotDuplicate = false) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload: Record<string, unknown> = {
      name: String(fd.get("name") || "").trim(),
      dob: String(fd.get("dob") || "").trim(),
      sex: String(fd.get("sex") || "PreferNotToSay"),
      phone: String(fd.get("phone") || "").trim(),
      email: String(fd.get("email") || "").trim(),
      address: String(fd.get("address") || "").trim(),
      emergency: String(fd.get("emergency") || "").trim(),
      guardianName: String(fd.get("guardianName") || "").trim(),
      preferredLanguage: String(fd.get("preferredLanguage") || "English"),
      blood: String(fd.get("blood") || "").trim(),
      insurance: String(fd.get("insurance") || "").trim(),
      allergies: String(fd.get("allergies") || "").trim(),
      conditions: String(fd.get("conditions") || "").trim(),
      homeBranchId: actor.branchId || "OPD-1",
      confirmNotDuplicate,
    };
    const res = await d2Api.registerPatient(actor, payload);
    if (res.status === 409 && res.raw?.candidates) {
      setDuplicates(res.raw.candidates);
      setPendingPayload(payload);
      return;
    }
    if (!res.ok) {
      setError(res.error || "Registration failed.");
      return;
    }
    setShowRegister(false);
    setDuplicates(null);
    setPendingPayload(null);
    setStatusMsg(`Registered ${res.data?.patient?.name} (${res.data?.patient?.id} · ${res.data?.patient?.mrn})`);
    await loadPatients(query, 0);
  }

  async function confirmForceRegister() {
    if (!pendingPayload) return;
    const res = await d2Api.registerPatient(actor, { ...pendingPayload, confirmNotDuplicate: true });
    if (!res.ok) {
      setError(res.error || "Registration failed.");
      return;
    }
    setShowRegister(false);
    setDuplicates(null);
    setPendingPayload(null);
    setStatusMsg(`Registered ${res.data?.patient?.name} (${res.data?.patient?.id} · ${res.data?.patient?.mrn})`);
    await loadPatients(query, 0);
  }

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Patient Master &amp; MRN Directory</h2>
          <p className="text-xs text-muted">
            Server-paginated ({items.length} of {total} records) · Hospital {actor.hospitalId || "HOSP-001"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            className="mini w-56"
            aria-label="Search patients by MRN, name, or phone"
            placeholder="Search MRN, name, phone…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setOffset(0);
                void loadPatients(query, 0);
              }
            }}
          />
          <button type="button" className="mini" onClick={() => { setOffset(0); void loadPatients(query, 0); }}>
            Search
          </button>
          {canRegister && (
            <button type="button" className="btn action !min-h-9 !px-3 !py-1.5 !text-xs" onClick={() => { setShowRegister(true); setDuplicates(null); }}>
              <Icon name="plus" size={14} /> Register patient
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div role="status" className="mb-3 rounded-lg border border-primary/30 bg-primary-soft px-3 py-2 text-xs font-medium text-primary">
          {statusMsg}
        </div>
      )}
      {error && (
        <div role="alert" className="mb-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-muted">Loading patient records from database…</p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No matching patient records found.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-xs text-muted">
              <tr>
                <th className="px-3 py-2.5">Patient ID</th>
                <th className="px-3 py-2.5">MRN</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">DOB / Sex</th>
                <th className="px-3 py-2.5">Phone</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((p) => (
                <tr key={p.id} className="hover:bg-canvas/60">
                  <td className="px-3 py-2.5 font-mono text-xs">{p.id}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-primary">{p.mrn || "Pending MRN"}</td>
                  <td className="px-3 py-2.5 font-medium">{p.name}</td>
                  <td className="px-3 py-2.5 text-xs text-muted">{p.dob || "—"} · {p.sex || "—"}</td>
                  <td className="px-3 py-2.5 text-xs text-muted">{p.phoneMasked || p.phone || "—"}</td>
                  <td className="px-3 py-2.5"><Badge value={p.status || "Active"} /></td>
                  <td className="px-3 py-2.5 text-right">
                    <button type="button" className="mini" onClick={() => void openDetail(p.id)}>
                      Open profile
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 25 && (
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>Showing {offset + 1}–{Math.min(offset + 25, total)} of {total}</span>
          <div className="flex gap-2">
            <button type="button" className="mini" disabled={offset === 0} onClick={() => { const next = Math.max(0, offset - 25); setOffset(next); void loadPatients(query, next); }}>
              Previous
            </button>
            <button type="button" className="mini" disabled={offset + 25 >= total} onClick={() => { const next = offset + 25; setOffset(next); void loadPatients(query, next); }}>
              Next
            </button>
          </div>
        </div>
      )}

      {showRegister && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold">Register New Patient (DB + Atomic MRN)</h3>
              <button type="button" className="mini" onClick={() => setShowRegister(false)}>Close</button>
            </div>
            {duplicates && (
              <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="font-semibold">Potential duplicate patient(s) detected — review before creating a new MRN:</p>
                <ul className="my-2 list-disc pl-5">
                  {duplicates.map((c) => (
                    <li key={c.id}>{c.name} ({c.id} · {c.mrn || "No MRN"}) — DOB {c.dob}, Phone {c.phoneMasked}</li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <button type="button" className="mini" onClick={() => { setShowRegister(false); void openDetail(duplicates[0].id); }}>
                    Use existing record
                  </button>
                  <button type="button" className="btn action !min-h-8 !px-3 !py-1 !text-xs" onClick={() => void confirmForceRegister()}>
                    Confirm distinct patient &amp; generate MRN
                  </button>
                </div>
              </div>
            )}
            <form onSubmit={(e) => void submitRegistration(e, false)} className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold">Full name *<input name="name" required className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Date of birth *<input name="dob" type="date" required max={new Date().toISOString().slice(0, 10)} className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Sex *
                <select name="sex" className="mini mt-1 w-full">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                  <option value="PreferNotToSay">Prefer not to say</option>
                </select>
              </label>
              <label className="text-xs font-semibold">Phone<input name="phone" type="tel" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Email<input name="email" type="email" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Blood group<input name="blood" placeholder="e.g. O+" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Emergency contact<input name="emergency" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Guardian / Caregiver<input name="guardianName" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Preferred language<input name="preferredLanguage" defaultValue="English" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Insurance provider<input name="insurance" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold sm:col-span-2">Address<input name="address" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Allergies<input name="allergies" className="mini mt-1 w-full" /></label>
              <label className="text-xs font-semibold">Existing conditions<input name="conditions" className="mini mt-1 w-full" /></label>
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <button type="button" className="mini" onClick={() => setShowRegister(false)}>Cancel</button>
                <button type="submit" className="btn action">Save to Database</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-semibold">{selected.patient.name}</h3>
                <p className="font-mono text-xs text-primary">{selected.patient.id} · {selected.patient.mrn || "No MRN"}</p>
              </div>
              <button type="button" className="mini" onClick={() => setSelected(null)}>Close</button>
            </div>
            <dl className="grid grid-cols-2 gap-3 border-b border-line pb-4 text-xs">
              <div><dt className="text-muted">DOB / Sex</dt><dd className="font-medium">{selected.patient.dob} · {selected.patient.sex}</dd></div>
              <div><dt className="text-muted">Phone</dt><dd className="font-medium">{selected.patient.phone || "—"}</dd></div>
              <div><dt className="text-muted">Allergies</dt><dd className="font-medium">{selected.patient.allergies || "None"}</dd></div>
              <div><dt className="text-muted">Insurance</dt><dd className="font-medium">{selected.patient.insurance || "Self-pay"}</dd></div>
            </dl>
            <div className="mt-4 grid gap-3 text-xs">
              <p className="font-semibold">Encounters ({selected.encounters?.length || 0}) · Appointments ({selected.appointments?.length || 0}) · Orders ({selected.orders?.length || 0})</p>
              {selected.encounters?.map((enc: any) => (
                <div key={enc.id} className="rounded-lg border border-line p-2.5">
                  <div className="flex justify-between font-medium"><span>{enc.id} · {enc.department_name}</span><span>{enc.status}</span></div>
                  <p className="mt-1 text-muted">{enc.diagnosis || enc.chief_complaint || "No clinical summary yet."}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
