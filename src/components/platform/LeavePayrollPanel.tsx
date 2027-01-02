import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  approveHrLeave,
  generateHrPayrollInput,
  getHrLeaveBalances,
  listHrEmployees,
  listHrLeaves,
  listHrPayrollInputs,
  submitHrLeave,
  upsertHrSalaryStructure,
  type HrEmployee,
  type HrLeaveBalanceRow,
  type HrLeaveRequestRow,
  type HrPayrollInputRow,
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

const LEAVE_TYPES = ["Annual", "Sick", "Casual", "Emergency"];

export function LeavePayrollPanel() {
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [leaves, setLeaves] = useState<HrLeaveRequestRow[]>([]);
  const [balances, setBalances] = useState<HrLeaveBalanceRow[]>([]);
  const [payrollInputs, setPayrollInputs] = useState<HrPayrollInputRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Leave form
  const [empId, setEmpId] = useState("");
  const [leaveType, setLeaveType] = useState("Annual");
  const [startDate, setStartDate] = useState("2027-01-11");
  const [endDate, setEndDate] = useState("2027-01-12");
  const [reason, setReason] = useState("");

  // Salary structure form
  const [salEmpId, setSalEmpId] = useState("");
  const [baseInr, setBaseInr] = useState("80000");
  const [allowInr, setAllowInr] = useState("10000");
  const [dedInr, setDedInr] = useState("5000");
  const [effectiveFrom, setEffectiveFrom] = useState("2027-01-01");

  // Payroll input form
  const [payPeriod, setPayPeriod] = useState("2027-01");
  const [unpaidDays, setUnpaidDays] = useState("0");

  const refreshAll = useCallback(async () => {
    try {
      const [e, l, p] = await Promise.all([
        listHrEmployees(),
        listHrLeaves(),
        listHrPayrollInputs(),
      ]);
      setEmployees(e.employees);
      setLeaves(l.leaves);
      setPayrollInputs(p.payrollInputs);
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not load leave & payroll data.",
      });
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!empId) {
      setBalances([]);
      return;
    }
    void getHrLeaveBalances(empId)
      .then((res) => setBalances(res.balances))
      .catch(() => setBalances([]));
  }, [empId]);

  async function onSubmitLeave(e: FormEvent) {
    e.preventDefault();
    if (!empId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await submitHrLeave({
        employeeId: empId,
        leaveType,
        startDate,
        endDate,
        reason: reason.trim(),
      });
      setReason("");
      setFeedback({
        kind: "ok",
        text: `Leave request ${res.id} submitted (${res.days} day(s), ${res.status}).`,
      });
      await refreshAll();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Leave request conflict or insufficient balance.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onApproveLeave(leaveId: string, decision: "Approved" | "Rejected") {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await approveHrLeave(leaveId, decision);
      setFeedback({
        kind: "ok",
        text: `Leave ${leaveId} ${res.request.status}${
          res.affectedRosters > 0 ? ` — ${res.affectedRosters} overlapping shift(s) cancelled.` : "."
        }`,
      });
      await refreshAll();
      if (empId) {
        const b = await getHrLeaveBalances(empId);
        setBalances(b.balances);
      }
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Leave approval failed (self-approval blocked).",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onSaveSalary(e: FormEvent) {
    e.preventDefault();
    if (!salEmpId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await upsertHrSalaryStructure({
        employeeId: salEmpId,
        baseSalaryCents: Math.max(0, Math.round((Number(baseInr) || 0) * 100)),
        allowancesCents: Math.max(0, Math.round((Number(allowInr) || 0) * 100)),
        deductionsCents: Math.max(0, Math.round((Number(dedInr) || 0) * 100)),
        effectiveFrom,
      });
      setFeedback({
        kind: "ok",
        text: `Salary structure saved as version v${res.version} (Active).`,
      });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Salary save failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onGeneratePayroll(e: FormEvent) {
    e.preventDefault();
    if (!salEmpId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await generateHrPayrollInput({
        employeeId: salEmpId,
        payPeriod,
        unpaidLeaveDays: Math.max(0, Number(unpaidDays) || 0),
      });
      setFeedback({
        kind: "ok",
        text: `Payroll input ${res.id} (v${res.version}) created for ${res.payPeriod} — Net ₹${(
          res.netPayCents / 100
        ).toLocaleString("en-IN")}.`,
      });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Payroll generation failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="grid gap-4 lg:col-span-5">
        <SectionCard
          title="Request Employee Leave"
          subtitle="Rejects overlapping dates and insufficient balance automatically."
        >
          <form onSubmit={onSubmitLeave} className="grid gap-2.5">
            <select required value={empId} onChange={(e) => setEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName}
                </option>
              ))}
            </select>
            {balances.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {balances.map((b) => (
                  <div key={b.id} className="rounded-md border border-line bg-canvas px-2.5 py-1.5">
                    <span className="font-semibold text-ink">{b.leaveType}:</span>{" "}
                    <span className="text-primary font-semibold">{b.remainingDays}</span>
                    <span className="text-muted"> / {b.allocatedDays} left</span>
                  </div>
                ))}
              </div>
            )}
            <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className={INPUT_CLS}>
              {LEAVE_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <div className="grid gap-2 sm:grid-cols-2">
              <input required type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={INPUT_CLS} />
              <input required type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={INPUT_CLS} />
            </div>
            <input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className={INPUT_CLS} />
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Submit Leave Request
            </button>
          </form>
        </SectionCard>

        <SectionCard
          title="Salary Structure & Payroll Input"
          subtitle="Immutable versioned salary structures and payroll snapshots."
        >
          <form onSubmit={onSaveSalary} className="grid gap-2.5">
            <select required value={salEmpId} onChange={(e) => setSalEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName}
                </option>
              ))}
            </select>
            <div className="grid gap-2 sm:grid-cols-3">
              <input required type="number" min={0} placeholder="Base INR" value={baseInr} onChange={(e) => setBaseInr(e.target.value)} className={INPUT_CLS} />
              <input type="number" min={0} placeholder="Allowances" value={allowInr} onChange={(e) => setAllowInr(e.target.value)} className={INPUT_CLS} />
              <input type="number" min={0} placeholder="Deductions" value={dedInr} onChange={(e) => setDedInr(e.target.value)} className={INPUT_CLS} />
            </div>
            <input required type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className={INPUT_CLS} />
            <button type="submit" disabled={busy} className={SECONDARY_BTN_CLS}>
              Save Salary Structure Version
            </button>
          </form>

          <form onSubmit={onGeneratePayroll} className="mt-3 grid gap-2.5 border-t border-line/70 pt-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <input required placeholder="Pay period (YYYY-MM)" value={payPeriod} onChange={(e) => setPayPeriod(e.target.value)} className={INPUT_CLS} />
              <input type="number" min={0} step={0.5} placeholder="Unpaid leave days" value={unpaidDays} onChange={(e) => setUnpaidDays(e.target.value)} className={INPUT_CLS} />
            </div>
            <button type="submit" disabled={busy || !salEmpId} className={PRIMARY_BTN_CLS}>
              Generate Versioned Payroll Input
            </button>
          </form>
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:col-span-7">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <SectionCard
          title="Leave Requests & Approvals"
          subtitle="Approval deducts balance and cancels overlapping scheduled shifts. Self-approval is blocked."
          actions={
            <button type="button" onClick={() => void refreshAll()} className={SECONDARY_BTN_CLS}>
              Refresh
            </button>
          }
        >
          {leaves.length === 0 ? (
            <EmptyState title="No leave requests yet" description="Submit a leave request on the left." />
          ) : (
            <div className="grid gap-2">
              {leaves.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {l.leaveType} · {l.days} day(s) ({l.employeeId})
                    </div>
                    <div className="text-[11px] text-muted">
                      {String(l.startDate).slice(0, 10)} → {String(l.endDate).slice(0, 10)}
                      {l.reason ? ` · ${l.reason}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={l.status} />
                    {l.status === "Pending" && (
                      <>
                        <button type="button" disabled={busy} onClick={() => void onApproveLeave(l.id, "Approved")} className={SECONDARY_BTN_CLS}>
                          Approve
                        </button>
                        <button type="button" disabled={busy} onClick={() => void onApproveLeave(l.id, "Rejected")} className={SECONDARY_BTN_CLS}>
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Versioned Payroll Inputs"
          subtitle="Combines active salary structure, attendance overtime, and unpaid leave."
        >
          {payrollInputs.length === 0 ? (
            <EmptyState title="No payroll inputs generated yet" description="Save a salary structure and generate a versioned payroll input." />
          ) : (
            <div className="grid gap-2">
              {payrollInputs.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {p.payPeriod} · v{p.version} ({p.employeeId})
                    </div>
                    <div className="text-[11px] text-muted">
                      Net: ₹{(p.netPayCents / 100).toLocaleString("en-IN")} · OT: {p.overtimeMinutes}m · Unpaid: {p.unpaidLeaveDays}d
                    </div>
                  </div>
                  <StatusBadge status={p.isActive ? "Active" : "Superseded"} tone={p.isActive ? "ok" : "neutral"} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
