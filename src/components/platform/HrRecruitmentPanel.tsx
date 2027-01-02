import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  addHrApplicant,
  approveHrOfferAndHire,
  approveHrRequisition,
  createHrOffer,
  createHrRequisition,
  createHrVacancy,
  getHrEmployeeChecklist,
  listHrApplicants,
  listHrEmployees,
  listHrNotifications,
  listHrOffers,
  listHrRequisitions,
  listHrVacancies,
  recordHrInterview,
  separateHrEmployee,
  toggleHrChecklistItem,
  type HrApplicantRow,
  type HrChecklistItem,
  type HrEmployee,
  type HrNotificationRow,
  type HrOfferRow,
  type HrProvisionedLogin,
  type HrRequisitionRow,
  type HrVacancyRow,
} from "../../api/platform";
import {
  EmptyState,
  FeedbackBanner,
  INPUT_CLS,
  PRIMARY_BTN_CLS,
  SECONDARY_BTN_CLS,
  SectionCard,
  StatusBadge,
} from "./PlatformPrimitives";

const HR_ROLES = [
  "Doctor",
  "Surgeon",
  "Anesthesiologist",
  "Nurse",
  "Lab",
  "Pathologist",
  "Pharmacy",
  "Reception",
  "Cashier",
  "Accountant",
  "HR",
  "Admin",
];

type HrStage = "requisition" | "vacancy" | "applicant" | "interview" | "offer";

export function HrRecruitmentPanel() {
  const [stage, setStage] = useState<HrStage>("requisition");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Live pipeline records
  const [requisitions, setRequisitions] = useState<HrRequisitionRow[]>([]);
  const [vacancies, setVacancies] = useState<HrVacancyRow[]>([]);
  const [applicants, setApplicants] = useState<HrApplicantRow[]>([]);
  const [offers, setOffers] = useState<HrOfferRow[]>([]);
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [notifications, setNotifications] = useState<HrNotificationRow[]>([]);
  const [lastProvisioned, setLastProvisioned] = useState<{
    employeeCode: string;
    fullName: string;
    login: HrProvisionedLogin;
  } | null>(null);
  const [evidenceDrafts, setEvidenceDrafts] = useState<
    Record<string, { note: string; ref: string }>
  >({});
  const [separatingEmp, setSeparatingEmp] = useState<HrEmployee | null>(null);
  const [separationReason, setSeparationReason] = useState("");

  // Selected IDs
  const [reqId, setReqId] = useState("");
  const [vacId, setVacId] = useState("");
  const [appId, setAppId] = useState("");
  const [offerId, setOfferId] = useState("");

  // Form fields
  const [roleCode, setRoleCode] = useState("Doctor");
  const [title, setTitle] = useState("");
  const [headcount, setHeadcount] = useState("1");
  const [justification, setJustification] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [scheduledAt, setScheduledAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [score, setScore] = useState("8");
  const [salaryInr, setSalaryInr] = useState("120000");
  const [joiningDate, setJoiningDate] = useState("2027-02-01");

  // Onboarding checklist drawer
  const [selectedEmp, setSelectedEmp] = useState<HrEmployee | null>(null);
  const [checklist, setChecklist] = useState<HrChecklistItem[]>([]);

  const refreshAll = useCallback(async () => {
    try {
      const [reqData, vacData, appData, offData, empData, notifData] = await Promise.all([
        listHrRequisitions(),
        listHrVacancies(),
        listHrApplicants(),
        listHrOffers(),
        listHrEmployees(),
        listHrNotifications(),
      ]);
      setRequisitions(reqData.requisitions);
      setVacancies(vacData.vacancies);
      setApplicants(appData.applicants);
      setOffers(offData.offers);
      setEmployees(empData.employees);
      setNotifications(notifData.notifications);
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not load HR pipeline data.",
      });
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  async function inspectEmployee(emp: HrEmployee) {
    setSelectedEmp(emp);
    try {
      const data = await getHrEmployeeChecklist(emp.id);
      setChecklist(data.items);
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not load onboarding checklist.",
      });
    }
  }

  async function onConfirmSeparate(e: FormEvent) {
    e.preventDefault();
    if (!separatingEmp) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await separateHrEmployee(separatingEmp.id, separationReason.trim());
      setEmployees((prev) =>
        prev.map((emp) => (emp.id === separatingEmp.id ? { ...emp, status: "Separated" } : emp)),
      );
      if (selectedEmp?.id === separatingEmp.id) {
        setSelectedEmp((prev) => (prev ? { ...prev, status: "Separated" } : prev));
      }
      setFeedback({
        kind: "ok",
        text: `${separatingEmp.fullName} (${separatingEmp.employeeCode}) marked Separated${
          res.loginLocked ? " — platform login locked & active sessions revoked." : "."
        }`,
      });
      setSeparatingEmp(null);
      setSeparationReason("");
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not separate employee.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onToggleChecklist(item: HrChecklistItem, forceSaveEvidence = false) {
    if (!selectedEmp) return;
    setBusy(true);
    setFeedback(null);
    const draft = evidenceDrafts[item.id];
    const nextDone = forceSaveEvidence ? item.isCompleted : !item.isCompleted;
    try {
      const res = await toggleHrChecklistItem(
        selectedEmp.id,
        item.id,
        nextDone,
        draft
          ? { evidenceNote: draft.note, evidenceRef: draft.ref }
          : undefined,
      );
      setChecklist((prev) => prev.map((c) => (c.id === item.id ? res.item : c)));
      setSelectedEmp((prev) => (prev ? { ...prev, status: res.employeeStatus } : prev));
      setEmployees((prev) =>
        prev.map((e) => (e.id === selectedEmp.id ? { ...e, status: res.employeeStatus } : e)),
      );
      if (forceSaveEvidence) {
        setFeedback({ kind: "ok", text: `Saved prerequisite details for "${item.itemLabel}".` });
      } else if (res.pendingCount === 0) {
        setFeedback({
          kind: "ok",
          text: `${selectedEmp.fullName} completed all onboarding prerequisites and is now Active.`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not update checklist task.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onCreateReq(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createHrRequisition({
        roleCode,
        title: title.trim(),
        headcount: Math.max(1, Number(headcount) || 1),
        justification: justification.trim(),
      });
      setReqId(res.id);
      setTitle("");
      setJustification("");
      setFeedback({ kind: "ok", text: `Requisition ${res.id} created (${res.status}).` });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onApproveReq() {
    if (!reqId.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await approveHrRequisition(reqId.trim(), "Approved");
      setFeedback({ kind: "ok", text: `Requisition ${res.id} ${res.status}.` });
      await refreshAll();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Approval failed (self-approval blocked).",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onCreateVacancy(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createHrVacancy({
        requisitionId: reqId.trim(),
        title: title.trim() || undefined,
      });
      setVacId(res.id);
      setTitle("");
      setFeedback({ kind: "ok", text: `Vacancy ${res.id} published (${res.status}).` });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onAddApplicant(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await addHrApplicant({
        vacancyId: vacId.trim(),
        fullName: fullName.trim(),
        email: email.trim(),
      });
      setAppId(res.id);
      setFullName("");
      setEmail("");
      setFeedback({ kind: "ok", text: `Applicant ${res.full_name} added (${res.id}).` });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onInterview(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await recordHrInterview({
        applicantId: appId.trim(),
        scheduledAt: new Date(scheduledAt).toISOString(),
        score: Number(score) || null,
        recommendation: "Hire",
      });
      setFeedback({ kind: "ok", text: `Interview ${res.id} recorded (${res.recommendation}).` });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onCreateOffer(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createOfferHelper();
      setOfferId(res.id);
      setFeedback({ kind: "ok", text: `Offer ${res.id} created (${res.status}).` });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function createOfferHelper() {
    return createHrOffer({
      applicantId: appId.trim(),
      roleCode,
      salaryCents: Math.max(0, Math.round((Number(salaryInr) || 0) * 100)),
      joiningDate,
    });
  }

  async function onApproveOffer() {
    if (!offerId.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await approveHrOfferAndHire(offerId.trim());
      if (res.provisionedLogin) {
        setLastProvisioned({
          employeeCode: res.employee.employee_code,
          fullName: res.employee.full_name,
          login: res.provisionedLogin,
        });
      }
      setFeedback({
        kind: "ok",
        text: `Hired ${res.employee.full_name} as ${res.employee.employee_code} with ${res.checklist.length} onboarding tasks${
          res.provisionedLogin?.created ? " and a live platform login" : ""
        }.`,
      });
      await refreshAll();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Hire failed (self-approval or duplicate blocked).",
      });
    } finally {
      setBusy(false);
    }
  }

  const STAGES: { id: HrStage; label: string; count: number }[] = [
    { id: "requisition", label: "1. Requisition", count: requisitions.length },
    { id: "vacancy", label: "2. Vacancy", count: vacancies.length },
    { id: "applicant", label: "3. Applicant", count: applicants.length },
    { id: "interview", label: "4. Interview", count: applicants.filter((a) => a.stage === "Interview").length },
    { id: "offer", label: "5. Offer & Hire", count: offers.length },
  ];

  const completedCount = checklist.filter((i) => i.isCompleted).length;

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <SectionCard
          title="Hiring Pipeline"
          subtitle="Requisition → Vacancy → Applicant → Interview → Offer → Employee."
        >
          <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="HR hiring stages">
            {STAGES.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={stage === s.id}
                onClick={() => setStage(s.id)}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  stage === s.id
                    ? "bg-primary text-white"
                    : "border border-line bg-canvas text-ink hover:bg-primary-soft hover:text-primary"
                }`}
              >
                {s.label}
                {s.count > 0 && (
                  <span
                    className={`ml-1.5 rounded-full px-1.5 py-0.2 text-[10px] ${
                      stage === s.id ? "bg-white/25 text-white" : "bg-white text-muted"
                    }`}
                  >
                    {s.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {stage === "requisition" && (
            <form onSubmit={onCreateReq} className="grid gap-2.5">
              <div className="grid gap-2 sm:grid-cols-2">
                <select value={roleCode} onChange={(e) => setRoleCode(e.target.value)} className={INPUT_CLS}>
                  {HR_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  placeholder="Headcount"
                  value={headcount}
                  onChange={(e) => setHeadcount(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
              <input
                required
                placeholder="Role title (e.g. Consultant Cardiologist)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={INPUT_CLS}
              />
              <input
                placeholder="Justification"
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                className={INPUT_CLS}
              />
              <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
                Create Requisition
              </button>
              <div className="mt-1 flex flex-wrap gap-2 border-t border-line/70 pt-2.5">
                <select
                  value={reqId}
                  onChange={(e) => setReqId(e.target.value)}
                  className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-primary sm:min-h-9"
                >
                  <option value="">Select requisition to approve…</option>
                  {requisitions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.title} ({r.status})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !reqId.trim()}
                  onClick={() => void onApproveReq()}
                  className={SECONDARY_BTN_CLS}
                >
                  Approve
                </button>
              </div>
            </form>
          )}

          {stage === "vacancy" && (
            <form onSubmit={onCreateVacancy} className="grid gap-2.5">
              <select
                required
                value={reqId}
                onChange={(e) => setReqId(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">Select approved requisition…</option>
                {requisitions
                  .filter((r) => r.status === "Approved")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.title} ({r.roleCode})
                    </option>
                  ))}
              </select>
              <input
                placeholder="Vacancy title (optional)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={INPUT_CLS}
              />
              <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
                Publish Vacancy
              </button>
            </form>
          )}

          {stage === "applicant" && (
            <form onSubmit={onAddApplicant} className="grid gap-2.5">
              <select
                required
                value={vacId}
                onChange={(e) => setVacId(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">Select open vacancy…</option>
                {vacancies.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} · {v.title} ({v.status})
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Applicant full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={INPUT_CLS}
              />
              <input
                required
                type="email"
                placeholder="Applicant email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLS}
              />
              <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
                Add Applicant
              </button>
            </form>
          )}

          {stage === "interview" && (
            <form onSubmit={onInterview} className="grid gap-2.5">
              <select
                required
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">Select applicant…</option>
                {applicants.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} · {a.fullName} ({a.stage})
                  </option>
                ))}
              </select>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  required
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className={INPUT_CLS}
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  placeholder="Score (1–10)"
                  value={score}
                  onChange={(e) => setScore(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
              <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
                Record Interview
              </button>
            </form>
          )}

          {stage === "offer" && (
            <form onSubmit={onCreateOffer} className="grid gap-2.5">
              <select
                required
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">Select applicant…</option>
                {applicants.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} · {a.fullName} ({a.stage})
                  </option>
                ))}
              </select>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  required
                  type="number"
                  min={0}
                  placeholder="Monthly Salary (INR)"
                  value={salaryInr}
                  onChange={(e) => setSalaryInr(e.target.value)}
                  className={INPUT_CLS}
                />
                <input
                  required
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
              <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
                Create Offer
              </button>
              <div className="mt-1 flex flex-col gap-2 border-t border-line/70 pt-2.5 sm:flex-row">
                <select
                  value={offerId}
                  onChange={(e) => setOfferId(e.target.value)}
                  className="min-h-10 w-full min-w-0 flex-1 rounded-lg border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-primary sm:min-h-9"
                >
                  <option value="">Select offer to approve…</option>
                  {offers.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.id} · {o.applicantName} ({o.status})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !offerId.trim()}
                  onClick={() => void onApproveOffer()}
                  className={SECONDARY_BTN_CLS}
                >
                  Approve &amp; Hire
                </button>
              </div>
            </form>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:col-span-7">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        {lastProvisioned && (
          <SectionCard
            title={`Platform Login Provisioned · ${lastProvisioned.fullName}`}
            subtitle={`Employee Code: ${lastProvisioned.employeeCode} · Welcome email queued/sent.`}
            actions={
              <button
                type="button"
                onClick={() => setLastProvisioned(null)}
                className={SECONDARY_BTN_CLS}
              >
                Dismiss
              </button>
            }
          >
            <div className="grid gap-1.5 rounded-lg border border-primary/25 bg-primary-soft/60 p-3 text-xs text-ink">
              <div>
                <span className="font-semibold">Login Email:</span> {lastProvisioned.login.email}
              </div>
              <div>
                <span className="font-semibold">Assigned Role:</span> {lastProvisioned.login.role}
              </div>
              {lastProvisioned.login.temporaryPassword ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    <span className="font-semibold">Temporary Password:</span>{" "}
                    <code className="rounded bg-white px-2 py-0.5 font-mono font-semibold text-primary">
                      {lastProvisioned.login.temporaryPassword}
                    </code>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard?.writeText(
                        `Email: ${lastProvisioned.login.email}\nPassword: ${lastProvisioned.login.temporaryPassword}`,
                      )
                    }
                    className={SECONDARY_BTN_CLS}
                  >
                    Copy Credentials
                  </button>
                </div>
              ) : (
                <div className="text-muted">Linked to existing account (password unchanged).</div>
              )}
            </div>
          </SectionCard>
        )}

        <SectionCard
          title="Employee Master"
          subtitle="All approved hires with unique EMP codes and role categories."
          actions={
            <button type="button" onClick={() => void refreshAll()} className={SECONDARY_BTN_CLS}>
              Refresh
            </button>
          }
        >
          {employees.length === 0 ? (
            <EmptyState
              title="No employees hired yet"
              description="Approve an offer in the Hiring Pipeline to atomically create an employee record and onboarding checklist."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 pr-3 font-semibold">Code</th>
                    <th className="py-2 pr-3 font-semibold">Name</th>
                    <th className="py-2 pr-3 font-semibold">Role</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 text-right font-semibold">Checklist</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((emp) => (
                    <tr key={emp.id} className="border-b border-line/60 last:border-0">
                      <td className="py-2 pr-3 font-semibold text-primary">{emp.employeeCode}</td>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-ink">{emp.fullName}</div>
                        <div className="text-[11px] text-muted">{emp.email}</div>
                      </td>
                      <td className="py-2 pr-3 text-ink">
                        {emp.roleCode} · <span className="text-muted">{emp.staffCategory}</span>
                      </td>
                      <td className="py-2 pr-3">
                        <StatusBadge status={emp.status} />
                      </td>
                      <td className="py-2 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void inspectEmployee(emp)}
                            className={SECONDARY_BTN_CLS}
                          >
                            View
                          </button>
                          {emp.status !== "Separated" && (
                            <button
                              type="button"
                              onClick={() => {
                                setSeparatingEmp(emp);
                                setSeparationReason("");
                              }}
                              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-error/30 bg-[#f8e7e6] px-2.5 text-xs font-semibold text-error hover:bg-error hover:text-white sm:min-h-9"
                            >
                              Separate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {separatingEmp && (
          <SectionCard
            title={`Offboard / Separate · ${separatingEmp.fullName}`}
            subtitle={`${separatingEmp.employeeCode} — preserves audit history, locks platform login, and revokes active sessions.`}
            actions={
              <button
                type="button"
                onClick={() => {
                  setSeparatingEmp(null);
                  setSeparationReason("");
                }}
                className={SECONDARY_BTN_CLS}
              >
                Cancel
              </button>
            }
          >
            <form onSubmit={onConfirmSeparate} className="grid gap-2.5 sm:grid-cols-[1fr_auto]">
              <input
                required
                minLength={5}
                placeholder="Reason for separation (e.g. Resigned / Contract ended)"
                value={separationReason}
                onChange={(e) => setSeparationReason(e.target.value)}
                className={INPUT_CLS}
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-error px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 sm:min-h-9"
              >
                Confirm Separation
              </button>
            </form>
          </SectionCard>
        )}

        {selectedEmp && (
          <SectionCard
            title={`Onboarding Checklist · ${selectedEmp.fullName}`}
            subtitle={`${selectedEmp.employeeCode} (${selectedEmp.staffCategory}) — ${completedCount} / ${checklist.length} completed`}
            actions={
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedEmp.status} />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEmp(null);
                    setChecklist([]);
                  }}
                  className={SECONDARY_BTN_CLS}
                >
                  Close
                </button>
              </div>
            }
          >
            {checklist.length === 0 ? (
              <EmptyState title="No checklist items" description="No tasks generated for this employee." />
            ) : (
              <ul className="grid gap-2 text-xs">
                {checklist.map((item) => {
                  const draft = evidenceDrafts[item.id] ?? {
                    note: item.evidenceNote || "",
                    ref: item.evidenceRef || "",
                  };
                  return (
                    <li
                      key={item.id}
                      className="grid gap-2 rounded-lg border border-line bg-canvas/60 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-ink">
                          <input
                            type="checkbox"
                            checked={item.isCompleted}
                            disabled={busy}
                            onChange={() => void onToggleChecklist(item)}
                            className="size-4 shrink-0 accent-primary"
                          />
                          <span className={item.isCompleted ? "line-through text-muted" : "font-medium"}>
                            {item.itemLabel}
                          </span>
                        </label>
                        <StatusBadge
                          status={item.isCompleted ? "Done" : "Pending"}
                          tone={item.isCompleted ? "ok" : "warn"}
                        />
                      </div>
                      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <input
                          placeholder="Prerequisite note (e.g. License # / Verified)"
                          value={draft.note}
                          onChange={(e) =>
                            setEvidenceDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, note: e.target.value },
                            }))
                          }
                          className="min-h-9 rounded-md border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-primary"
                        />
                        <input
                          placeholder="Document ref / URL (optional)"
                          value={draft.ref}
                          onChange={(e) =>
                            setEvidenceDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, ref: e.target.value },
                            }))
                          }
                          className="min-h-9 rounded-md border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-primary"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onToggleChecklist(item, true)}
                          className={SECONDARY_BTN_CLS}
                        >
                          Save
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>
        )}

        <SectionCard
          title="Candidate Email Notifications"
          subtitle="Every application, interview, offer, and hire-credentials email is logged here."
        >
          {notifications.length === 0 ? (
            <EmptyState
              title="No emails logged yet"
              description="Candidate updates will appear here automatically at each hiring stage."
            />
          ) : (
            <div className="grid gap-2">
              {notifications.slice(0, 8).map((n) => (
                <div
                  key={n.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ink">{n.subject}</div>
                    <div className="text-[11px] text-muted">
                      To: {n.recipientEmail} · Stage: {n.stage} · {new Date(n.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <StatusBadge
                    status={n.deliveryStatus}
                    tone={n.deliveryStatus === "Sent" ? "ok" : n.deliveryStatus === "Queued" ? "warn" : "err"}
                  />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
