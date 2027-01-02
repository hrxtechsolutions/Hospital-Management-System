import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  approveHrSwap,
  createHrRoster,
  listHrAttendance,
  listHrEmployees,
  listHrRosters,
  listHrSwaps,
  publishHrRoster,
  recordHrAttendance,
  requestHrSwap,
  type HrAttendanceRow,
  type HrEmployee,
  type HrRosterRow,
  type HrSwapRow,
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

const SHIFT_TYPES = ["Morning", "Evening", "Night", "OnCall", "OT_Duty"];

export function RosterPanel() {
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [rosters, setRosters] = useState<HrRosterRow[]>([]);
  const [attendance, setAttendance] = useState<HrAttendanceRow[]>([]);
  const [swaps, setSwaps] = useState<HrSwapRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Roster form
  const [empId, setEmpId] = useState("");
  const [shiftType, setShiftType] = useState("Morning");
  const [locationName, setLocationName] = useState("OPD-1");
  const [startsAt, setStartsAt] = useState("2027-01-04T08:00");
  const [endsAt, setEndsAt] = useState("2027-01-04T16:00");
  const [managerOverride, setManagerOverride] = useState(false);

  // Attendance form
  const [attEmpId, setAttEmpId] = useState("");
  const [workDate, setWorkDate] = useState("2027-01-04");
  const [clockIn, setClockIn] = useState("2027-01-04T08:00");
  const [clockOut, setClockOut] = useState("2027-01-04T17:30");

  // Shift swap form
  const [swapRosterId, setSwapRosterId] = useState("");
  const [swapTargetEmpId, setSwapTargetEmpId] = useState("");
  const [swapReason, setSwapReason] = useState("");

  const refreshAll = useCallback(async () => {
    try {
      const [e, r, a, s] = await Promise.all([
        listHrEmployees(),
        listHrRosters(),
        listHrAttendance(),
        listHrSwaps(),
      ]);
      setEmployees(e.employees);
      setRosters(r.rosters);
      setAttendance(a.attendance);
      setSwaps(s.swaps);
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not load roster data.",
      });
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  async function onCreateRoster(e: FormEvent) {
    e.preventDefault();
    const emp = employees.find((x) => x.id === empId);
    if (!emp) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createHrRoster({
        employeeId: emp.id,
        roleCode: emp.roleCode,
        shiftType,
        locationName: locationName.trim() || undefined,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        managerOverride,
      });
      const warn = res.warnings.collisionWarning || res.warnings.restWarning;
      setFeedback({
        kind: "ok",
        text: `Shift ${res.roster.id} scheduled for ${emp.fullName}${
          warn ? " (with manager override recorded)." : "."
        }`,
      });
      setManagerOverride(false);
      await refreshAll();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Shift conflict detected.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onPublish(rosterId: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await publishHrRoster(rosterId);
      setFeedback({
        kind: "ok",
        text: res.alreadyPublished
          ? `Shift ${rosterId} was already published once (${res.eventKey}).`
          : `Shift ${rosterId} published to ${res.targetDomain} schedule (${res.eventKey}).`,
      });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Publish failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onRecordAttendance(e: FormEvent) {
    e.preventDefault();
    if (!attEmpId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await recordHrAttendance({
        employeeId: attEmpId,
        workDate,
        clockIn: new Date(clockIn).toISOString(),
        clockOut: clockOut ? new Date(clockOut).toISOString() : null,
      });
      setFeedback({
        kind: "ok",
        text: `Attendance recorded (${res.totalMinutes} min total · ${res.overtimeMinutes} min overtime).`,
      });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Attendance failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onRequestSwap(e: FormEvent) {
    e.preventDefault();
    const roster = rosters.find((r) => r.id === swapRosterId);
    if (!roster || !swapTargetEmpId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestHrSwap({
        rosterId: roster.id,
        requesterEmployeeId: roster.employeeId,
        targetEmployeeId: swapTargetEmpId,
        reason: swapReason.trim(),
      });
      setSwapReason("");
      setFeedback({ kind: "ok", text: `Shift swap ${res.id} submitted for manager approval.` });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Swap failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onApproveSwap(swapId: string, decision: "Approved" | "Rejected") {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await approveHrSwap(swapId, decision);
      setFeedback({ kind: "ok", text: `Swap ${res.id} marked ${res.status}.` });
      await refreshAll();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Swap approval failed (self-approval or collision).",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="grid gap-4 lg:col-span-5">
        <SectionCard
          title="Schedule Shift / On-Call"
          subtitle="Collision and 8-hour rest-rule warnings require manager override."
        >
          <form onSubmit={onCreateRoster} className="grid gap-2.5">
            <select required value={empId} onChange={(e) => setEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName} ({emp.roleCode})
                </option>
              ))}
            </select>
            <div className="grid gap-2 sm:grid-cols-2">
              <select value={shiftType} onChange={(e) => setShiftType(e.target.value)} className={INPUT_CLS}>
                {SHIFT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <input
                placeholder="Location (e.g. OPD-1)"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input required type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={INPUT_CLS} />
              <input required type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={INPUT_CLS} />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={managerOverride}
                onChange={(e) => setManagerOverride(e.target.checked)}
                className="size-4 accent-primary"
              />
              Manager override for rest-rule / collision warning
            </label>
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Schedule Shift
            </button>
          </form>
        </SectionCard>

        <SectionCard
          title="Record Attendance & Overtime"
          subtitle="Automatically calculates overtime beyond 8 hours (480 min)."
        >
          <form onSubmit={onRecordAttendance} className="grid gap-2.5">
            <select required value={attEmpId} onChange={(e) => setAttEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName}
                </option>
              ))}
            </select>
            <input required type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} className={INPUT_CLS} />
            <div className="grid gap-2 sm:grid-cols-2">
              <input required type="datetime-local" value={clockIn} onChange={(e) => setClockIn(e.target.value)} className={INPUT_CLS} />
              <input type="datetime-local" value={clockOut} onChange={(e) => setClockOut(e.target.value)} className={INPUT_CLS} />
            </div>
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Record Attendance
            </button>
          </form>
        </SectionCard>

        <SectionCard
          title="Request Shift Swap"
          subtitle="Target employee is checked for shift collisions upon approval."
        >
          <form onSubmit={onRequestSwap} className="grid gap-2.5">
            <select required value={swapRosterId} onChange={(e) => setSwapRosterId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select shift…</option>
              {rosters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.shiftType} ({r.employeeId})
                </option>
              ))}
            </select>
            <select required value={swapTargetEmpId} onChange={(e) => setSwapTargetEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Swap with employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName}
                </option>
              ))}
            </select>
            <input placeholder="Reason" value={swapReason} onChange={(e) => setSwapReason(e.target.value)} className={INPUT_CLS} />
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Request Swap
            </button>
          </form>
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:col-span-7">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <SectionCard
          title="Shift Rosters & Published Availability"
          subtitle="Publishing emits one idempotent availability update to OPD or Inpatient schedules."
          actions={
            <button type="button" onClick={() => void refreshAll()} className={SECONDARY_BTN_CLS}>
              Refresh
            </button>
          }
        >
          {rosters.length === 0 ? (
            <EmptyState title="No shifts scheduled yet" description="Schedule a shift on the left to build the roster." />
          ) : (
            <div className="grid gap-2">
              {rosters.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {r.shiftType} · {r.roleCode} ({r.locationName || r.branchId})
                    </div>
                    <div className="text-[11px] text-muted">
                      {r.id} · Emp {r.employeeId} · {new Date(r.startsAt).toLocaleString()}
                    </div>
                    {(r.collisionWarning || r.restWarning) && (
                      <div className="mt-0.5 text-[11px] font-medium text-warning">
                        Override: {r.warningDetails}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={r.status} />
                    {r.status !== "Published" && (
                      <button type="button" disabled={busy} onClick={() => void onPublish(r.id)} className={SECONDARY_BTN_CLS}>
                        Publish
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Attendance Logs" subtitle="Linked to unique employee record with overtime tracking.">
          {attendance.length === 0 ? (
            <EmptyState title="No attendance logged yet" description="Record clock-in/out on the left." />
          ) : (
            <div className="grid gap-2">
              {attendance.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-ink">{a.employeeId}</span>
                    <span className="mx-1.5 text-muted">·</span>
                    <span className="text-muted">{String(a.workDate).slice(0, 10)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-ink">{a.totalMinutes}m</span>
                    {a.overtimeMinutes > 0 && (
                      <StatusBadge status={`OT ${a.overtimeMinutes}m`} tone="warn" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Shift Swap Approvals" subtitle="Self-approval is blocked. Collision checks run on approval.">
          {swaps.length === 0 ? (
            <EmptyState title="No swap requests" description="Pending shift swap requests will appear here." />
          ) : (
            <div className="grid gap-2">
              {swaps.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-ink">{s.rosterId}</span>
                    <span className="mx-1.5 text-muted">·</span>
                    <span className="text-muted">
                      {s.requesterEmployeeId} → {s.targetEmployeeId}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={s.status} />
                    {s.status === "Pending" && (
                      <button type="button" disabled={busy} onClick={() => void onApproveSwap(s.id, "Approved")} className={SECONDARY_BTN_CLS}>
                        Approve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
