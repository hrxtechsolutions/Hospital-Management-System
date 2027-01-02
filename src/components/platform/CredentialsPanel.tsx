import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  addHrCredential,
  checkHrPrivilege,
  grantHrPrivilege,
  issueHrAppointmentLetter,
  listHrCredentials,
  listHrEmployees,
  listHrReviewTasks,
  scanExpiredCredentials,
  verifyHrCredential,
  type HrCredentialRow,
  type HrEmployee,
  type HrReviewTaskRow,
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

const CRED_TYPES = [
  "MedicalLicense",
  "NursingLicense",
  "PharmacyLicense",
  "LabCertification",
  "GovernmentId",
  "DegreeCertificate",
  "BLS_ACLS",
  "Other",
];

const PRIV_CODES = [
  "prescribe",
  "verify_lab_result",
  "release_radiology_report",
  "admit_patient",
  "perform_surgery",
  "administer_anesthesia",
  "dispense_controlled_drug",
];

export function CredentialsPanel() {
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [credentials, setCredentials] = useState<HrCredentialRow[]>([]);
  const [tasks, setTasks] = useState<HrReviewTaskRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Add credential form
  const [empId, setEmpId] = useState("");
  const [credType, setCredType] = useState("MedicalLicense");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [authority, setAuthority] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [documentRef, setDocumentRef] = useState("");

  // Privilege form
  const [privEmpId, setPrivEmpId] = useState("");
  const [privCode, setPrivCode] = useState("prescribe");
  const [privCredId, setPrivCredId] = useState("");

  // Appointment letter form
  const [letterEmpId, setLetterEmpId] = useState("");
  const [salarySummary, setSalarySummary] = useState("");

  const refreshAll = useCallback(async () => {
    try {
      const [e, c, t] = await Promise.all([
        listHrEmployees(),
        listHrCredentials(),
        listHrReviewTasks(),
      ]);
      setEmployees(e.employees);
      setCredentials(c.credentials);
      setTasks(t.tasks);
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not load credentials data.",
      });
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  async function onAddCredential(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await addHrCredential({
        employeeId: empId,
        credentialType: credType,
        licenseNumber: licenseNumber.trim(),
        issuingAuthority: authority.trim() || undefined,
        expiryDate: expiryDate || undefined,
        documentRef: documentRef.trim() || undefined,
      });
      setLicenseNumber("");
      setAuthority("");
      setExpiryDate("");
      setDocumentRef("");
      setFeedback({
        kind: "ok",
        text: `Credential ${created.id} (${created.credentialType}) saved with status ${created.verificationStatus}.`,
      });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed to save credential." });
    } finally {
      setBusy(false);
    }
  }

  async function onVerify(credId: string, decision: "Verified" | "Rejected") {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await verifyHrCredential(credId, decision);
      setFeedback({ kind: "ok", text: `Credential ${res.id} marked ${res.verificationStatus}.` });
      await refreshAll();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Verification failed (self-verification blocked).",
      });
    } finally {
      setBusy(false);
    }
  }

  async function onGrantPrivilege(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await grantHrPrivilege({
        employeeId: privEmpId,
        privilegeCode: privCode,
        credentialId: privCredId,
      });
      setFeedback({
        kind: "ok",
        text: `Clinical privilege '${res.privilegeCode}' granted (${res.status}).`,
      });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Privilege grant blocked." });
    } finally {
      setBusy(false);
    }
  }

  async function onCheckPrivilege() {
    if (!privEmpId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await checkHrPrivilege(privEmpId, privCode);
      setFeedback({ kind: "ok", text: `ALLOWED: Employee holds active non-expired '${privCode}' privilege.` });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Action denied." });
    } finally {
      setBusy(false);
    }
  }

  async function onScanExpiry() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await scanExpiredCredentials();
      setFeedback({
        kind: "ok",
        text: `Expiry scan complete: ${res.expiredCount} expired, ${res.tasksCreated} new review task(s) created.`,
      });
      await refreshAll();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Scan failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onIssueLetter(e: FormEvent) {
    e.preventDefault();
    if (!letterEmpId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await issueHrAppointmentLetter({
        employeeId: letterEmpId,
        salarySummary: salarySummary.trim() || undefined,
      });
      setSalarySummary("");
      setFeedback({
        kind: "ok",
        text: `Appointment letter ${res.letter.letterRef} issued and logged for email delivery.`,
      });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed to issue letter." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="grid gap-4 lg:col-span-5">
        <SectionCard
          title="Submit Credential / License"
          subtitle="Record council license, ID proof, or certification with expiry tracking."
        >
          <form onSubmit={onAddCredential} className="grid gap-2.5">
            <select required value={empId} onChange={(e) => setEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName} ({emp.roleCode})
                </option>
              ))}
            </select>
            <div className="grid gap-2 sm:grid-cols-2">
              <select value={credType} onChange={(e) => setCredType(e.target.value)} className={INPUT_CLS}>
                {CRED_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <input
                required
                placeholder="License / doc number"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                placeholder="Issuing authority"
                value={authority}
                onChange={(e) => setAuthority(e.target.value)}
                className={INPUT_CLS}
              />
              <input
                type="date"
                title="Expiry date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <input
              placeholder="Document reference / URL (optional)"
              value={documentRef}
              onChange={(e) => setDocumentRef(e.target.value)}
              className={INPUT_CLS}
            />
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Add Credential
            </button>
          </form>
        </SectionCard>

        <SectionCard
          title="Clinical Privilege Gate"
          subtitle="Checked independently of employment status. Staff login alone grants no clinical rights."
        >
          <form onSubmit={onGrantPrivilege} className="grid gap-2.5">
            <select required value={privEmpId} onChange={(e) => setPrivEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName}
                </option>
              ))}
            </select>
            <select value={privCode} onChange={(e) => setPrivCode(e.target.value)} className={INPUT_CLS}>
              {PRIV_CODES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <select required value={privCredId} onChange={(e) => setPrivCredId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select verified credential…</option>
              {credentials
                .filter((c) => !privEmpId || c.employeeId === privEmpId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} · {c.credentialType} ({c.verificationStatus})
                  </option>
                ))}
            </select>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
                Grant Privilege
              </button>
              <button
                type="button"
                disabled={busy || !privEmpId}
                onClick={() => void onCheckPrivilege()}
                className={SECONDARY_BTN_CLS}
              >
                Test Access
              </button>
            </div>
          </form>
        </SectionCard>

        <SectionCard
          title="Issue Appointment Letter"
          subtitle="Generates a formal appointment letter reference and logs email delivery."
        >
          <form onSubmit={onIssueLetter} className="grid gap-2.5">
            <select required value={letterEmpId} onChange={(e) => setLetterEmpId(e.target.value)} className={INPUT_CLS}>
              <option value="">Select employee…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName}
                </option>
              ))}
            </select>
            <input
              placeholder="Compensation summary (optional)"
              value={salarySummary}
              onChange={(e) => setSalarySummary(e.target.value)}
              className={INPUT_CLS}
            />
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Issue Letter
            </button>
          </form>
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:col-span-7">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <SectionCard
          title="Employee Credentials"
          subtitle="Self-verification is blocked. Expired credentials cannot be verified or used for privileges."
          actions={
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void onScanExpiry()} className={SECONDARY_BTN_CLS}>
                Scan Expiry
              </button>
              <button type="button" onClick={() => void refreshAll()} className={SECONDARY_BTN_CLS}>
                Refresh
              </button>
            </div>
          }
        >
          {credentials.length === 0 ? (
            <EmptyState
              title="No credentials submitted yet"
              description="Submit an employee license or certification on the left to track verification and expiry."
            />
          ) : (
            <div className="grid gap-2">
              {credentials.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {c.credentialType} · {c.licenseNumber}
                    </div>
                    <div className="text-[11px] text-muted">
                      {c.id} · Emp: {c.employeeId}
                      {c.expiryDate ? ` · Expires: ${String(c.expiryDate).slice(0, 10)}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={c.verificationStatus} />
                    {c.verificationStatus === "Pending" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onVerify(c.id, "Verified")}
                        className={SECONDARY_BTN_CLS}
                      >
                        Verify
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Expired Credential Review Tasks"
          subtitle="Automatically generated when credentials expire; linked privileges suspend until reviewed."
        >
          {tasks.length === 0 ? (
            <EmptyState
              title="No review tasks open"
              description="Click Scan Expiry above to check all employee licenses and suspend expired privileges."
            />
          ) : (
            <div className="grid gap-2">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-ink">{t.taskType}</span>
                    <span className="mx-1.5 text-muted">·</span>
                    <span className="text-muted">
                      Emp {t.employeeId} · Cred {t.credentialId}
                    </span>
                  </div>
                  <StatusBadge status={t.status} tone={t.status === "Open" ? "err" : "ok"} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
