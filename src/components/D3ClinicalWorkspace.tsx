import { useCallback, useEffect, useState } from "react";
import { d3Api, type D3ActorHeaders, type D3Overview } from "../api/d3";

type TabKey = "Emergency" | "Admissions" | "Beds" | "Nursing" | "OT" | "ICU" | "Discharge";
const TABS: TabKey[] = ["Emergency", "Admissions", "Beds", "Nursing", "OT", "ICU", "Discharge"];

const priorityColor: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800 border-red-300",
  HIGH: "bg-orange-100 text-orange-800 border-orange-300",
  MEDIUM: "bg-amber-100 text-amber-800 border-amber-300",
  LOW: "bg-emerald-100 text-emerald-800 border-emerald-300",
};

const bedStatusColor: Record<string, string> = {
  AVAILABLE: "bg-emerald-100 text-emerald-800",
  OCCUPIED: "bg-[#faeae9] text-[#b33d37]",
  VACATED: "bg-amber-100 text-amber-800",
  CLEANING: "bg-purple-100 text-purple-800",
};

export function D3ClinicalWorkspace({
  actor,
  initialTab = "Emergency",
}: {
  actor: D3ActorHeaders;
  initialTab?: TabKey;
}) {
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [data, setData] = useState<D3Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await d3Api.overview(actor);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load D3 data");
    } finally {
      setLoading(false);
    }
  }, [actor]);

  useEffect(() => {
    load();
  }, [load]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  // Form states
  const [erForm, setErForm] = useState({ patientId: "", encounterId: "", chiefComplaint: "", triagePriority: "HIGH", triageNotes: "" });
  const [admForm, setAdmForm] = useState({ patientId: "", encounterId: "", emergencyCaseId: "", department: "General medicine", doctorName: "", admissionReason: "", careUnit: "WARD" as "WARD" | "ICU", bedId: "" });
  const [transferForm, setTransferForm] = useState({ admissionId: "", toBedId: "", reason: "" });
  const [vitalForm, setVitalForm] = useState({ patientId: "", pressure: "120/80", pulse: "78", temperature: "98.6", oxygen: "98" });
  const [noteForm, setNoteForm] = useState({ admissionId: "", note: "" });
  const [taskForm, setTaskForm] = useState({ admissionId: "", title: "", dueTime: "" });
  const [otForm, setOtForm] = useState({ patientId: "", admissionId: "", procedureName: "", theatreRoom: "OT-1", surgeonName: "", anesthetistName: "", scheduledAt: "" });
  const [icuForm, setIcuForm] = useState({ admissionId: "", observation: "", ventilatorStatus: "Room Air", spo2: "98%", heartRate: "80", bp: "120/80" });
  const [disForm, setDisForm] = useState({ admissionId: "", disposition: "HOME", dischargeSummary: "", followUpInstructions: "" });

  const patientName = (id: string) => data?.patients.find((p) => p.id === id)?.name || id;
  const activeAdmissions = data?.admissions.filter((a) => a.status === "ADMITTED") || [];
  const availableBeds = data?.beds.filter((b) => b.status === "AVAILABLE") || [];
  const icuBeds = data?.beds.filter((b) => b.bed_type === "ICU") || [];
  const icuAdmissions = activeAdmissions.filter((a) => a.care_unit === "ICU");

  const runAction = async (fn: () => Promise<unknown>, successMsg: string) => {
    try {
      setError(null);
      await fn();
      flash(successMsg);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation failed");
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-slate-600">Loading D3 Clinical & IPD workspace…</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">D3 Clinical & IPD Workspace</h2>
          <p className="text-xs text-slate-500">
            Emergency · Admission · Beds & Transfers · Nursing · OT · ICU · Discharge (PostgreSQL-persisted)
          </p>
        </div>
        <button className="btn ghost text-xs" onClick={load}>
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              tab === t
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</div>}

      {/* 1. EMERGENCY */}
      {tab === "Emergency" && (
        <div className="grid gap-4 md:grid-cols-3">
          <form
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(
                async () => {
                  await d3Api.createEmergency(actor, erForm);
                  setErForm({ patientId: "", encounterId: "", chiefComplaint: "", triagePriority: "HIGH", triageNotes: "" });
                },
                "Emergency case recorded.",
              );
            }}
          >
            <h3 className="text-sm font-semibold">Record Emergency Triage</h3>
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={erForm.patientId} onChange={(e) => setErForm({ ...erForm, patientId: e.target.value })} required>
              <option value="">Select registered patient…</option>
              {data?.patients.map((p) => (
                <option key={p.id} value={p.id}>{p.id} — {p.name}</option>
              ))}
            </select>
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Encounter ID (optional)" value={erForm.encounterId} onChange={(e) => setErForm({ ...erForm, encounterId: e.target.value })} />
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Chief complaint *" value={erForm.chiefComplaint} onChange={(e) => setErForm({ ...erForm, chiefComplaint: e.target.value })} required />
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={erForm.triagePriority} onChange={(e) => setErForm({ ...erForm, triagePriority: e.target.value })}>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
            <textarea className="w-full border rounded px-2.5 py-1.5 text-xs" rows={2} placeholder="Triage notes" value={erForm.triageNotes} onChange={(e) => setErForm({ ...erForm, triageNotes: e.target.value })} />
            <button type="submit" className="btn action w-full text-xs">Add Emergency Case</button>
          </form>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold mb-2">Emergency Queue ({data?.emergencyCases.length || 0})</h3>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-1.5 pr-2">ID</th>
                  <th className="py-1.5 pr-2">Patient</th>
                  <th className="py-1.5 pr-2">Priority</th>
                  <th className="py-1.5 pr-2">Complaint</th>
                  <th className="py-1.5 pr-2">Status</th>
                  <th className="py-1.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data?.emergencyCases.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-mono">{c.id}</td>
                    <td className="py-2 pr-2">{patientName(c.patient_id)}</td>
                    <td className="py-2 pr-2">
                      <span className={`px-1.5 py-0.5 rounded border text-[11px] font-medium ${priorityColor[c.triage_priority] || ""}`}>{c.triage_priority}</span>
                    </td>
                    <td className="py-2 pr-2">{c.chief_complaint}</td>
                    <td className="py-2 pr-2">{c.status}</td>
                    <td className="py-2 flex gap-1">
                      {c.status === "WAITING" && (
                        <button className="px-2 py-0.5 rounded border text-[11px]" onClick={() => runAction(() => d3Api.updateEmergency(actor, c.id, { status: "IN_TREATMENT" }), "Marked In Treatment")}>Start</button>
                      )}
                      {c.status !== "ADMITTED" && c.status !== "DISCHARGED" && (
                        <button
                          className="px-2 py-0.5 rounded bg-slate-900 text-white text-[11px]"
                          onClick={() => {
                            setAdmForm({ ...admForm, patientId: c.patient_id, encounterId: c.encounter_id || "", emergencyCaseId: c.id, admissionReason: c.chief_complaint });
                            setTab("Admissions");
                          }}
                        >
                          Transfer to IPD
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!data?.emergencyCases.length && (
                  <tr><td colSpan={6} className="py-4 text-slate-400">No emergency cases recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. ADMISSIONS */}
      {tab === "Admissions" && (
        <div className="grid gap-4 md:grid-cols-3">
          <form
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(
                async () => {
                  await d3Api.admitPatient(actor, { ...admForm, bedId: admForm.bedId || undefined, encounterId: admForm.encounterId || undefined, emergencyCaseId: admForm.emergencyCaseId || undefined });
                  setAdmForm({ patientId: "", encounterId: "", emergencyCaseId: "", department: "General medicine", doctorName: "", admissionReason: "", careUnit: "WARD", bedId: "" });
                },
                "Patient admitted to IPD.",
              );
            }}
          >
            <h3 className="text-sm font-semibold">New IPD Admission</h3>
            {admForm.emergencyCaseId && <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">From Emergency Case: {admForm.emergencyCaseId}</div>}
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={admForm.patientId} onChange={(e) => setAdmForm({ ...admForm, patientId: e.target.value })} required>
              <option value="">Select patient *</option>
              {data?.patients.map((p) => (
                <option key={p.id} value={p.id}>{p.id} — {p.name}</option>
              ))}
            </select>
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Encounter ID (from D2, optional)" value={admForm.encounterId} onChange={(e) => setAdmForm({ ...admForm, encounterId: e.target.value })} />
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Department *" value={admForm.department} onChange={(e) => setAdmForm({ ...admForm, department: e.target.value })} required />
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={admForm.doctorName} onChange={(e) => setAdmForm({ ...admForm, doctorName: e.target.value })} required>
              <option value="">Select admitting doctor *</option>
              {data?.doctors.map((d) => (
                <option key={d.id} value={d.name}>{d.name} ({d.specialty})</option>
              ))}
            </select>
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={admForm.careUnit} onChange={(e) => setAdmForm({ ...admForm, careUnit: e.target.value as "WARD" | "ICU" })}>
              <option value="WARD">General / Ward</option>
              <option value="ICU">ICU</option>
            </select>
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={admForm.bedId} onChange={(e) => setAdmForm({ ...admForm, bedId: e.target.value })}>
              <option value="">Allocate available bed (optional)</option>
              {availableBeds.map((b) => (
                <option key={b.id} value={b.id}>{b.id} — {b.ward} ({b.bed_type})</option>
              ))}
            </select>
            <textarea className="w-full border rounded px-2.5 py-1.5 text-xs" rows={2} placeholder="Admission reason *" value={admForm.admissionReason} onChange={(e) => setAdmForm({ ...admForm, admissionReason: e.target.value })} required />
            <button type="submit" className="btn action w-full text-xs">Admit Patient</button>
          </form>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold mb-2">Admissions ({data?.admissions.length || 0})</h3>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-1.5 pr-2">ID</th>
                  <th className="py-1.5 pr-2">Patient</th>
                  <th className="py-1.5 pr-2">Dept / Doctor</th>
                  <th className="py-1.5 pr-2">Unit / Bed</th>
                  <th className="py-1.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {data?.admissions.map((a) => (
                  <tr key={a.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-mono">{a.id}</td>
                    <td className="py-2 pr-2">{patientName(a.patient_id)}</td>
                    <td className="py-2 pr-2">{a.department} · {a.doctor_name}</td>
                    <td className="py-2 pr-2">{a.care_unit} {a.bed_id ? `(${a.bed_id})` : "(Unassigned)"}</td>
                    <td className="py-2">{a.status}</td>
                  </tr>
                ))}
                {!data?.admissions.length && <tr><td colSpan={5} className="py-4 text-slate-400">No admissions yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. BEDS & TRANSFERS */}
      {tab === "Beds" && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-5">
            {data?.beds.map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold">{b.id}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${bedStatusColor[b.status] || ""}`}>{b.status}</span>
                </div>
                <div className="text-[11px] text-slate-500">{b.ward} · {b.bed_type}</div>
                {b.current_patient_id && <div className="text-[11px] font-medium">{patientName(b.current_patient_id)}</div>}
                {b.status === "VACATED" && (
                  <button className="w-full text-[11px] border rounded py-1" onClick={() => runAction(() => d3Api.updateBedStatus(actor, b.id, "CLEANING"), `${b.id} marked CLEANING`)}>Start Cleaning</button>
                )}
                {b.status === "CLEANING" && (
                  <button className="w-full text-[11px] bg-emerald-600 text-white rounded py-1" onClick={() => runAction(() => d3Api.updateBedStatus(actor, b.id, "AVAILABLE"), `${b.id} is now AVAILABLE`)}>Mark Available</button>
                )}
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <form
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  async () => {
                    await d3Api.transferBed(actor, transferForm);
                    setTransferForm({ admissionId: "", toBedId: "", reason: "" });
                  },
                  "Bed transfer completed.",
                );
              }}
            >
              <h3 className="text-sm font-semibold">Transfer Patient Bed</h3>
              <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={transferForm.admissionId} onChange={(e) => setTransferForm({ ...transferForm, admissionId: e.target.value })} required>
                <option value="">Select active admission *</option>
                {activeAdmissions.map((a) => (
                  <option key={a.id} value={a.id}>{a.id} — {patientName(a.patient_id)} (Current: {a.bed_id || "None"})</option>
                ))}
              </select>
              <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={transferForm.toBedId} onChange={(e) => setTransferForm({ ...transferForm, toBedId: e.target.value })} required>
                <option value="">Select target available bed *</option>
                {availableBeds.map((b) => (
                  <option key={b.id} value={b.id}>{b.id} — {b.ward} ({b.bed_type})</option>
                ))}
              </select>
              <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Reason for transfer" value={transferForm.reason} onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })} />
              <button type="submit" className="btn action w-full text-xs">Transfer Bed</button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold mb-2">Cleaning Queue ({data?.cleaningTasks.filter((t) => t.status !== "COMPLETED").length || 0} active)</h3>
              <div className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
                {data?.cleaningTasks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between border-b pb-1">
                    <span><span className="font-mono">{t.bed_id}</span> · {t.status}</span>
                    <span className="text-[11px] text-slate-400">{t.id}</span>
                  </div>
                ))}
                {!data?.cleaningTasks.length && <p className="text-slate-400">No cleaning tasks triggered yet.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. NURSING */}
      {tab === "Nursing" && (
        <div className="grid gap-4 md:grid-cols-3">
          <form
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(() => d3Api.recordVitals(actor, vitalForm), "Vitals recorded.");
            }}
          >
            <h3 className="text-sm font-semibold">Record Vitals</h3>
            <select className="w-full border rounded px-2 py-1.5 text-xs" value={vitalForm.patientId} onChange={(e) => setVitalForm({ ...vitalForm, patientId: e.target.value })} required>
              <option value="">Select inpatient *</option>
              {activeAdmissions.map((a) => (
                <option key={a.id} value={a.patient_id}>{patientName(a.patient_id)} ({a.bed_id || a.care_unit})</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input className="border rounded px-2 py-1 text-xs" placeholder="BP" value={vitalForm.pressure} onChange={(e) => setVitalForm({ ...vitalForm, pressure: e.target.value })} />
              <input className="border rounded px-2 py-1 text-xs" placeholder="Pulse" value={vitalForm.pulse} onChange={(e) => setVitalForm({ ...vitalForm, pulse: e.target.value })} />
              <input className="border rounded px-2 py-1 text-xs" placeholder="Temp °F" value={vitalForm.temperature} onChange={(e) => setVitalForm({ ...vitalForm, temperature: e.target.value })} />
              <input className="border rounded px-2 py-1 text-xs" placeholder="SpO2 %" value={vitalForm.oxygen} onChange={(e) => setVitalForm({ ...vitalForm, oxygen: e.target.value })} />
            </div>
            <button type="submit" className="btn action w-full text-xs">Save Vitals</button>
          </form>

          <form
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const adm = activeAdmissions.find((a) => a.id === noteForm.admissionId);
              if (!adm) return;
              runAction(async () => {
                await d3Api.addNursingNote(actor, { admissionId: adm.id, patientId: adm.patient_id, note: noteForm.note });
                setNoteForm({ admissionId: "", note: "" });
              }, "Nursing note added.");
            }}
          >
            <h3 className="text-sm font-semibold">Add Nursing Note</h3>
            <select className="w-full border rounded px-2 py-1.5 text-xs" value={noteForm.admissionId} onChange={(e) => setNoteForm({ ...noteForm, admissionId: e.target.value })} required>
              <option value="">Select admission *</option>
              {activeAdmissions.map((a) => (
                <option key={a.id} value={a.id}>{a.id} — {patientName(a.patient_id)}</option>
              ))}
            </select>
            <textarea className="w-full border rounded px-2 py-1.5 text-xs" rows={3} placeholder="Nursing note *" value={noteForm.note} onChange={(e) => setNoteForm({ ...noteForm, note: e.target.value })} required />
            <button type="submit" className="btn action w-full text-xs">Save Note</button>
          </form>

          <form
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const adm = activeAdmissions.find((a) => a.id === taskForm.admissionId);
              if (!adm) return;
              runAction(async () => {
                await d3Api.addNursingTask(actor, { admissionId: adm.id, patientId: adm.patient_id, title: taskForm.title, dueTime: taskForm.dueTime });
                setTaskForm({ admissionId: "", title: "", dueTime: "" });
              }, "Nursing task created.");
            }}
          >
            <h3 className="text-sm font-semibold">Add Nursing Task</h3>
            <select className="w-full border rounded px-2 py-1.5 text-xs" value={taskForm.admissionId} onChange={(e) => setTaskForm({ ...taskForm, admissionId: e.target.value })} required>
              <option value="">Select admission *</option>
              {activeAdmissions.map((a) => (
                <option key={a.id} value={a.id}>{a.id} — {patientName(a.patient_id)}</option>
              ))}
            </select>
            <input className="w-full border rounded px-2 py-1.5 text-xs" placeholder="Task description *" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} required />
            <input className="w-full border rounded px-2 py-1.5 text-xs" placeholder="Due time (e.g. 14:00)" value={taskForm.dueTime} onChange={(e) => setTaskForm({ ...taskForm, dueTime: e.target.value })} />
            <button type="submit" className="btn action w-full text-xs">Create Task</button>
          </form>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold mb-2">Nursing Tasks ({data?.nursingTasks.length || 0})</h3>
            <div className="space-y-1.5 text-xs">
              {data?.nursingTasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between border-b pb-1.5">
                  <div>
                    <span className={t.status === "DONE" ? "line-through text-slate-400" : ""}>{t.title}</span>
                    <span className="text-slate-400 ml-2">{patientName(t.patient_id)}</span>
                  </div>
                  <button
                    className={`px-2 py-0.5 rounded text-[11px] border ${t.status === "DONE" ? "bg-emerald-50 text-emerald-700" : ""}`}
                    onClick={() => runAction(() => d3Api.toggleNursingTask(actor, t.id, t.status === "DONE" ? "PENDING" : "DONE"), "Task updated")}
                  >
                    {t.status === "DONE" ? "Done" : "Mark Done"}
                  </button>
                </div>
              ))}
              {!data?.nursingTasks.length && <p className="text-slate-400">No nursing tasks yet.</p>}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold mb-2">Clinical Orders (D2 Read-Only)</h3>
            <div className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
              {data?.clinicalOrders.map((o) => (
                <div key={o.id} className="border-b pb-1">
                  <div className="font-medium">{o.test_or_item}</div>
                  <div className="text-[11px] text-slate-500">{o.order_type} · {o.status} · {patientName(o.patient_id)}</div>
                </div>
              ))}
              {!data?.clinicalOrders.length && <p className="text-slate-400">No D2 clinical orders found.</p>}
            </div>
          </div>
        </div>
      )}

      {/* 5. OT */}
      {tab === "OT" && (
        <div className="grid gap-4 md:grid-cols-3">
          <form
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(async () => {
                await d3Api.scheduleOt(actor, { ...otForm, admissionId: otForm.admissionId || undefined });
                setOtForm({ patientId: "", admissionId: "", procedureName: "", theatreRoom: "OT-1", surgeonName: "", anesthetistName: "", scheduledAt: "" });
              }, "OT procedure scheduled.");
            }}
          >
            <h3 className="text-sm font-semibold">Schedule OT Procedure</h3>
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={otForm.patientId} onChange={(e) => setOtForm({ ...otForm, patientId: e.target.value })} required>
              <option value="">Select patient *</option>
              {data?.patients.map((p) => (
                <option key={p.id} value={p.id}>{p.id} — {p.name}</option>
              ))}
            </select>
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Procedure name *" value={otForm.procedureName} onChange={(e) => setOtForm({ ...otForm, procedureName: e.target.value })} required />
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Theatre room (e.g. OT-1) *" value={otForm.theatreRoom} onChange={(e) => setOtForm({ ...otForm, theatreRoom: e.target.value })} required />
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Surgeon name *" value={otForm.surgeonName} onChange={(e) => setOtForm({ ...otForm, surgeonName: e.target.value })} required />
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" type="datetime-local" value={otForm.scheduledAt} onChange={(e) => setOtForm({ ...otForm, scheduledAt: e.target.value })} required />
            <button type="submit" className="btn action w-full text-xs">Schedule Procedure</button>
          </form>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold mb-2">OT Schedule ({data?.otProcedures.length || 0})</h3>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-1.5 pr-2">ID</th>
                  <th className="py-1.5 pr-2">Patient</th>
                  <th className="py-1.5 pr-2">Procedure</th>
                  <th className="py-1.5 pr-2">Room / Surgeon</th>
                  <th className="py-1.5 pr-2">Status</th>
                  <th className="py-1.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data?.otProcedures.map((o) => (
                  <tr key={o.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-mono">{o.id}</td>
                    <td className="py-2 pr-2">{patientName(o.patient_id)}</td>
                    <td className="py-2 pr-2">{o.procedure_name}</td>
                    <td className="py-2 pr-2">{o.theatre_room} · {o.surgeon_name}</td>
                    <td className="py-2 pr-2">{o.status}</td>
                    <td className="py-2 flex gap-1">
                      {o.status === "SCHEDULED" && (
                        <button className="px-2 py-0.5 rounded border text-[11px]" onClick={() => runAction(() => d3Api.updateOt(actor, o.id, { status: "IN_PROGRESS" }), "Procedure started")}>Start</button>
                      )}
                      {o.status === "IN_PROGRESS" && (
                        <button className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px]" onClick={() => runAction(() => d3Api.updateOt(actor, o.id, { status: "COMPLETED", postOpNotes: "Procedure completed smoothly." }), "Procedure completed")}>Complete</button>
                      )}
                    </td>
                  </tr>
                ))}
                {!data?.otProcedures.length && <tr><td colSpan={6} className="py-4 text-slate-400">No OT procedures scheduled.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. ICU */}
      {tab === "ICU" && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-4">
            {icuBeds.map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold">{b.id}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${bedStatusColor[b.status] || ""}`}>{b.status}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">{b.current_patient_id ? patientName(b.current_patient_id) : "Available"}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <form
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                const adm = icuAdmissions.find((a) => a.id === icuForm.admissionId);
                if (!adm) return;
                runAction(async () => {
                  await d3Api.addIcuObservation(actor, { ...icuForm, patientId: adm.patient_id });
                  setIcuForm({ admissionId: "", observation: "", ventilatorStatus: "Room Air", spo2: "98%", heartRate: "80", bp: "120/80" });
                }, "ICU observation recorded.");
              }}
            >
              <h3 className="text-sm font-semibold">Record ICU Observation</h3>
              <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={icuForm.admissionId} onChange={(e) => setIcuForm({ ...icuForm, admissionId: e.target.value })} required>
                <option value="">Select ICU patient *</option>
                {icuAdmissions.map((a) => (
                  <option key={a.id} value={a.id}>{a.id} — {patientName(a.patient_id)} ({a.bed_id || "No bed"})</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input className="border rounded px-2 py-1 text-xs" placeholder="Ventilator status" value={icuForm.ventilatorStatus} onChange={(e) => setIcuForm({ ...icuForm, ventilatorStatus: e.target.value })} />
                <input className="border rounded px-2 py-1 text-xs" placeholder="SpO2" value={icuForm.spo2} onChange={(e) => setIcuForm({ ...icuForm, spo2: e.target.value })} />
                <input className="border rounded px-2 py-1 text-xs" placeholder="HR" value={icuForm.heartRate} onChange={(e) => setIcuForm({ ...icuForm, heartRate: e.target.value })} />
                <input className="border rounded px-2 py-1 text-xs" placeholder="BP" value={icuForm.bp} onChange={(e) => setIcuForm({ ...icuForm, bp: e.target.value })} />
              </div>
              <textarea className="w-full border rounded px-2.5 py-1.5 text-xs" rows={2} placeholder="Clinical observation *" value={icuForm.observation} onChange={(e) => setIcuForm({ ...icuForm, observation: e.target.value })} required />
              <button type="submit" className="btn action w-full text-xs">Save Observation</button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold mb-2">Recent ICU Observations ({data?.icuObservations.length || 0})</h3>
              <div className="space-y-2 text-xs max-h-60 overflow-y-auto">
                {data?.icuObservations.map((o) => (
                  <div key={o.id} className="border-b pb-1.5">
                    <div className="font-medium">{patientName(o.patient_id)} <span className="text-slate-400 font-normal">({o.ventilator_status || "—"} · SpO2 {o.spo2 || "—"})</span></div>
                    <div className="text-slate-600">{o.observation}</div>
                  </div>
                ))}
                {!data?.icuObservations.length && <p className="text-slate-400">No ICU observations recorded.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. DISCHARGE */}
      {tab === "Discharge" && (
        <div className="grid gap-4 md:grid-cols-3">
          <form
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(async () => {
                await d3Api.dischargePatient(actor, disForm);
                setDisForm({ admissionId: "", disposition: "HOME", dischargeSummary: "", followUpInstructions: "" });
              }, "Patient clinically discharged. Bed marked VACATED and cleaning notified.");
            }}
          >
            <h3 className="text-sm font-semibold">Clinical Discharge (Doctor Only)</h3>
            <p className="text-[11px] text-slate-500">Clinical discharge is independent of billing/payment completion.</p>
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={disForm.admissionId} onChange={(e) => setDisForm({ ...disForm, admissionId: e.target.value })} required>
              <option value="">Select active admission *</option>
              {activeAdmissions.map((a) => (
                <option key={a.id} value={a.id}>{a.id} — {patientName(a.patient_id)} ({a.bed_id || a.care_unit})</option>
              ))}
            </select>
            <select className="w-full border rounded px-2.5 py-1.5 text-xs" value={disForm.disposition} onChange={(e) => setDisForm({ ...disForm, disposition: e.target.value })}>
              <option value="HOME">HOME</option>
              <option value="TRANSFERRED">TRANSFERRED</option>
              <option value="REHAB">REHAB</option>
              <option value="LAMA">LAMA</option>
              <option value="EXPIRED">EXPIRED</option>
            </select>
            <textarea className="w-full border rounded px-2.5 py-1.5 text-xs" rows={3} placeholder="Discharge summary *" value={disForm.dischargeSummary} onChange={(e) => setDisForm({ ...disForm, dischargeSummary: e.target.value })} required />
            <input className="w-full border rounded px-2.5 py-1.5 text-xs" placeholder="Follow-up instructions" value={disForm.followUpInstructions} onChange={(e) => setDisForm({ ...disForm, followUpInstructions: e.target.value })} />
            <button type="submit" className="btn action w-full text-xs">Initiate Clinical Discharge</button>
          </form>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold mb-2">Discharges ({data?.discharges.length || 0})</h3>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-1.5 pr-2">ID</th>
                  <th className="py-1.5 pr-2">Admission</th>
                  <th className="py-1.5 pr-2">Patient</th>
                  <th className="py-1.5 pr-2">Disposition</th>
                  <th className="py-1.5">Summary</th>
                </tr>
              </thead>
              <tbody>
                {data?.discharges.map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="py-2 pr-2 font-mono">{d.id}</td>
                    <td className="py-2 pr-2 font-mono">{d.admission_id}</td>
                    <td className="py-2 pr-2">{patientName(d.patient_id)}</td>
                    <td className="py-2 pr-2">{d.disposition}</td>
                    <td className="py-2">{d.discharge_summary}</td>
                  </tr>
                ))}
                {!data?.discharges.length && <tr><td colSpan={5} className="py-4 text-slate-400">No discharges recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
