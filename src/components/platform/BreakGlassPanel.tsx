import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  grantEmergencyAccess,
  listEmergencyAccessQueue,
  reviewEmergencyAccess,
  type EmergencyGrant,
} from "../../api/platform";
import {
  EmptyState,
  FeedbackBanner,
  INPUT_CLS,
  PRIMARY_BTN_CLS,
  SECONDARY_BTN_CLS,
  SectionCard,
  StatusBadge,
  TEXTAREA_CLS,
} from "./PlatformPrimitives";

export function BreakGlassPanel() {
  const [grants, setGrants] = useState<EmergencyGrant[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [patientId, setPatientId] = useState("");
  const [branchId, setBranchId] = useState("BRN-001");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [reason, setReason] = useState("");

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const refreshQueue = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listEmergencyAccessQueue();
      setGrants(data.grants);
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not load break-glass review queue.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  async function onGrant(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await grantEmergencyAccess({
        patientId: patientId.trim(),
        branchId: branchId.trim() || "BRN-001",
        reason: reason.trim(),
        durationMinutes: Math.max(5, Math.min(240, Number(durationMinutes) || 30)),
      });
      setFeedback({
        kind: "ok",
        text: `Emergency grant ${created.id} issued until ${new Date(created.expiresAt).toLocaleTimeString()}. Logged for peer review.`,
      });
      setPatientId("");
      setReason("");
      await refreshQueue();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Grant failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onReview(grantId: string, reviewStatus: "Approved" | "Flagged" | "Rejected") {
    setBusy(true);
    setFeedback(null);
    try {
      await reviewEmergencyAccess(grantId, {
        reviewStatus,
        reviewNotes: reviewNotes[grantId] || "",
      });
      setFeedback({ kind: "ok", text: `Grant ${grantId} marked ${reviewStatus}.` });
      await refreshQueue();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Review failed (self-review is blocked).",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <SectionCard
          title="Request Break-Glass Access"
          subtitle="Time-limited, reason-mandated clinical override recorded in the audit trail."
        >
          <form onSubmit={onGrant} className="grid gap-3">
            <label className="grid gap-1 text-xs font-semibold text-ink">
              Patient ID
              <input
                required
                placeholder="e.g. PAT-1001"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className={INPUT_CLS}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-semibold text-ink">
                Branch ID
                <input
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className={INPUT_CLS}
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-ink">
                Duration (min)
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className={INPUT_CLS}
                />
              </label>
            </div>
            <label className="grid gap-1 text-xs font-semibold text-ink">
              Emergency Justification
              <textarea
                required
                minLength={8}
                rows={3}
                placeholder="Describe the immediate clinical need..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={TEXTAREA_CLS}
              />
            </label>
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              {busy ? "Issuing..." : "Issue Audited Emergency Grant"}
            </button>
          </form>
        </SectionCard>
      </div>

      <div className="grid gap-3 lg:col-span-7">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
        <SectionCard
          title="Peer Review Queue"
          subtitle="Self-review is blocked server-side. Review all emergency grants promptly."
          actions={
            <button
              type="button"
              onClick={() => void refreshQueue()}
              disabled={loading}
              className={SECONDARY_BTN_CLS}
            >
              {loading ? "Loading..." : "Refresh"}
            </button>
          }
        >
          {grants.length === 0 ? (
            <EmptyState
              title="No break-glass grants found"
              description="Emergency access grants issued at this branch will appear here for peer review."
            />
          ) : (
            <div className="grid gap-2.5">
              {grants.map((g) => (
                <article
                  key={g.id}
                  className="rounded-lg border border-line bg-canvas/50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{g.patientId}</span>
                      <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-muted border border-line">
                        {g.userRole} · {g.branchId}
                      </span>
                    </div>
                    <StatusBadge status={g.reviewStatus} />
                  </div>
                  <p className="mt-1.5 text-ink">{g.reason}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    Expires: {new Date(g.expiresAt).toLocaleString()} · Grant ID: {g.id}
                  </p>
                  {g.reviewStatus === "Pending" || g.reviewStatus === "PendingReview" ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <input
                        placeholder="Optional review notes"
                        value={reviewNotes[g.id] || ""}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [g.id]: e.target.value }))
                        }
                        className="min-h-10 w-full rounded-md border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-primary sm:min-h-9 sm:w-auto sm:min-w-[160px] sm:flex-1"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onReview(g.id, "Approved")}
                        className={PRIMARY_BTN_CLS}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onReview(g.id, "Flagged")}
                        className={SECONDARY_BTN_CLS}
                      >
                        Flag
                      </button>
                    </div>
                  ) : (
                    g.reviewedBy && (
                      <p className="mt-1.5 text-[11px] text-muted">
                        Reviewed by {g.reviewedBy}
                        {g.reviewNotes ? ` — "${g.reviewNotes}"` : ""}
                      </p>
                    )
                  )}
                </article>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
