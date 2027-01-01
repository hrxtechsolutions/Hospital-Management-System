import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  approveCatalogueItem,
  createGovernanceOverride,
  getGovernanceHierarchy,
  getGovernanceRoleMatrix,
  getSettingHistory,
  proposeCatalogueItem,
  upsertGovernanceSetting,
  type LocationHierarchy,
  type SettingVersion,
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

export function GovernancePanel() {
  const [hierarchy, setHierarchy] = useState<LocationHierarchy | null>(null);
  const [branchFilter, setBranchFilter] = useState("BRN-001");
  const [matrix, setMatrix] = useState<Record<string, Record<string, boolean>>>({});
  const [history, setHistory] = useState<SettingVersion[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Versioned setting form
  const [scopeType, setScopeType] = useState<"platform" | "hospital" | "branch" | "department">(
    "branch",
  );
  const [scopeId, setScopeId] = useState("BRN-001");
  const [settingKey, setSettingKey] = useState("opd.max_wait_minutes");
  const [settingValue, setSettingValue] = useState("25");
  const [changeReason, setChangeReason] = useState("");

  // Policy override form
  const [ovRole, setOvRole] = useState("Nurse");
  const [ovResource, setOvResource] = useState("patients");
  const [ovAction, setOvAction] = useState("read");
  const [ovEffect, setOvEffect] = useState<"allow" | "deny">("deny");
  const [ovReason, setOvReason] = useState("");

  // Catalogue form
  const [catCode, setCatCode] = useState("");
  const [catName, setCatName] = useState("");
  const [catPrice, setCatPrice] = useState("500");
  const [lastCatId, setLastCatId] = useState("");

  const loadOverview = useCallback(async (branchId?: string) => {
    try {
      const [h, m] = await Promise.all([
        getGovernanceHierarchy(branchId ? { branchId } : undefined),
        getGovernanceRoleMatrix(),
      ]);
      setHierarchy(h);
      setMatrix(m.tiers || {});
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Failed to load governance data.",
      });
    }
  }, []);

  useEffect(() => {
    void loadOverview(branchFilter.trim() || undefined);
  }, [loadOverview, branchFilter]);

  async function onSaveSetting(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      let parsed: unknown = settingValue;
      try {
        parsed = JSON.parse(settingValue);
      } catch {
        parsed = settingValue;
      }
      const res = await upsertGovernanceSetting({
        scopeType,
        scopeId: scopeId.trim(),
        settingKey: settingKey.trim(),
        settingValue: parsed,
        changeReason: changeReason.trim() || "Policy update",
      });
      setFeedback({
        kind: "ok",
        text: `Saved ${res.settingKey} v${res.version} (${res.scopeType}:${res.scopeId}).`,
      });
      setChangeReason("");
      const hist = await getSettingHistory(res.settingKey);
      setHistory(hist.versions);
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Save failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onLoadHistory() {
    if (!settingKey.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const hist = await getSettingHistory(settingKey.trim());
      setHistory(hist.versions);
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Load failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onSaveOverride(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await createGovernanceOverride({
        branchId: branchFilter.trim() || "BRN-001",
        roleCode: ovRole,
        resource: ovResource,
        action: ovAction,
        effect: ovEffect,
        reason: ovReason.trim(),
      });
      setFeedback({
        kind: "ok",
        text: `Override recorded: ${ovEffect.toUpperCase()} ${ovRole} → ${ovResource}:${ovAction}.`,
      });
      setOvReason("");
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Override failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onProposeCat(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await proposeCatalogueItem({
        branchId: branchFilter.trim() || "BRN-001",
        code: catCode.trim().toUpperCase(),
        name: catName.trim(),
        unitPriceCents: Math.max(0, Math.round((Number(catPrice) || 0) * 100)),
      });
      setLastCatId(created.id);
      setFeedback({
        kind: "ok",
        text: `Proposed catalogue item ${created.code} (${created.id}) — status: ${created.status}.`,
      });
      setCatCode("");
      setCatName("");
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Proposal failed." });
    } finally {
      setBusy(false);
    }
  }

  async function onApproveCat() {
    if (!lastCatId.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const approved = await approveCatalogueItem(lastCatId.trim());
      setFeedback({
        kind: "ok",
        text: `Catalogue item ${approved.id} approved (${approved.status}).`,
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Approval failed (self-approval blocked).",
      });
    } finally {
      setBusy(false);
    }
  }

  const tierEntries = Object.entries(matrix);
  const allRights = Array.from(
    new Set(tierEntries.flatMap(([, rights]) => Object.keys(rights || {}))),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="grid gap-4 lg:col-span-5">
        <SectionCard
          title="Versioned Settings"
          subtitle="Immutable version history. Hospital Admins cannot edit platform scope."
        >
          <form onSubmit={onSaveSetting} className="grid gap-2.5">
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={scopeType}
                onChange={(e) => setScopeType(e.target.value as typeof scopeType)}
                className={INPUT_CLS}
              >
                <option value="platform">platform</option>
                <option value="hospital">hospital</option>
                <option value="branch">branch</option>
                <option value="department">department</option>
              </select>
              <input
                required
                placeholder="Scope ID (e.g. BRN-001)"
                value={scopeId}
                onChange={(e) => setScopeId(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <input
              required
              placeholder="Setting key"
              value={settingKey}
              onChange={(e) => setSettingKey(e.target.value)}
              className={INPUT_CLS}
            />
            <input
              required
              placeholder="Value (text, number, or JSON)"
              value={settingValue}
              onChange={(e) => setSettingValue(e.target.value)}
              className={INPUT_CLS}
            />
            <input
              required
              placeholder="Change reason"
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
              className={INPUT_CLS}
            />
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
                Save New Version
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onLoadHistory()}
                className={SECONDARY_BTN_CLS}
              >
                View History
              </button>
            </div>
          </form>
        </SectionCard>

        <SectionCard
          title="Facility Policy Override"
          subtitle="Creates an auditable allow or deny policy override."
        >
          <form onSubmit={onSaveOverride} className="grid gap-2.5">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                placeholder="Role (e.g. Nurse)"
                value={ovRole}
                onChange={(e) => setOvRole(e.target.value)}
                className={INPUT_CLS}
              />
              <select
                value={ovEffect}
                onChange={(e) => setOvEffect(e.target.value as "allow" | "deny")}
                className={INPUT_CLS}
              >
                <option value="deny">deny</option>
                <option value="allow">allow</option>
              </select>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                placeholder="Resource"
                value={ovResource}
                onChange={(e) => setOvResource(e.target.value)}
                className={INPUT_CLS}
              />
              <input
                placeholder="Action"
                value={ovAction}
                onChange={(e) => setOvAction(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <input
              required
              placeholder="Justification reason"
              value={ovReason}
              onChange={(e) => setOvReason(e.target.value)}
              className={INPUT_CLS}
            />
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Record Override
            </button>
          </form>
        </SectionCard>

        <SectionCard
          title="Service Catalogue Governance"
          subtitle="Propose an item; a different approver must activate it."
        >
          <form onSubmit={onProposeCat} className="grid gap-2.5">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                required
                placeholder="Code (e.g. OPD-CONS)"
                value={catCode}
                onChange={(e) => setCatCode(e.target.value)}
                className={INPUT_CLS}
              />
              <input
                required
                type="number"
                min={0}
                placeholder="Price (INR)"
                value={catPrice}
                onChange={(e) => setCatPrice(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <input
              required
              placeholder="Service name"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className={INPUT_CLS}
            />
            <button type="submit" disabled={busy} className={PRIMARY_BTN_CLS}>
              Propose Catalogue Item
            </button>
          </form>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-line/70 pt-3">
            <input
              placeholder="Item ID to approve"
              value={lastCatId}
              onChange={(e) => setLastCatId(e.target.value)}
              className="min-h-10 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-primary sm:min-h-9 sm:w-auto sm:min-w-[160px] sm:flex-1"
            />
            <button
              type="button"
              disabled={busy || !lastCatId.trim()}
              onClick={() => void onApproveCat()}
              className={SECONDARY_BTN_CLS}
            >
              Approve Item
            </button>
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:col-span-7">
        <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <SectionCard
          title="Organization Hierarchy"
          subtitle="Organizations → Hospitals → Branches → Departments."
          actions={
            <div className="flex items-center gap-2">
              <input
                placeholder="Branch ID"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="h-8 w-28 rounded-lg border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => void loadOverview(branchFilter.trim() || undefined)}
                className={SECONDARY_BTN_CLS}
              >
                Filter
              </button>
            </div>
          }
        >
          {!hierarchy ? (
            <EmptyState title="Loading hierarchy..." description="Fetching live FK structure." />
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-line bg-canvas p-3">
                <p className="text-[11px] font-medium text-muted">Organizations</p>
                <p className="mt-1 text-xl font-bold text-ink">{hierarchy.organizations.length}</p>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-3">
                <p className="text-[11px] font-medium text-muted">Hospitals</p>
                <p className="mt-1 text-xl font-bold text-ink">{hierarchy.hospitals.length}</p>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-3">
                <p className="text-[11px] font-medium text-muted">Branches</p>
                <p className="mt-1 text-xl font-bold text-ink">{hierarchy.branches.length}</p>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-3">
                <p className="text-[11px] font-medium text-muted">Departments</p>
                <p className="mt-1 text-xl font-bold text-ink">{hierarchy.departments.length}</p>
              </div>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Admin Tier Role Matrix"
          subtitle="Explicit separation between SuperAdmin, Admin, and DepartmentHead (HOD)."
        >
          {tierEntries.length === 0 ? (
            <EmptyState title="No matrix loaded" description="Role matrix will display here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 pr-3 font-semibold">Right</th>
                    {tierEntries.map(([tier]) => (
                      <th key={tier} className="py-2 px-2 font-semibold">
                        {tier}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {allRights.map((right) => (
                    <tr key={right} className="border-b border-line/60 last:border-0">
                      <td className="py-2 pr-3 font-medium text-ink">{right}</td>
                      {tierEntries.map(([tier, rights]) => (
                        <td key={`${tier}-${right}`} className="py-2 px-2">
                          <StatusBadge
                            status={rights[right] ? "Allowed" : "Denied"}
                            tone={rights[right] ? "ok" : "err"}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title={`Setting Version History${settingKey ? ` · ${settingKey}` : ""}`}
          subtitle="Immutable audit trail for policy changes."
        >
          {history.length === 0 ? (
            <EmptyState
              title="No version history loaded"
              description="Save a setting or click View History to inspect immutable versions."
            />
          ) : (
            <div className="grid gap-2">
              {history.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-ink">v{v.version}</span>
                    <span className="mx-1.5 text-muted">·</span>
                    <span className="font-medium text-ink">
                      {typeof v.settingValue === "string"
                        ? v.settingValue
                        : JSON.stringify(v.settingValue)}
                    </span>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {v.scopeType}:{v.scopeId} · {v.changeReason}
                    </p>
                  </div>
                  <StatusBadge status={v.isActive ? "Active" : "Superseded"} tone={v.isActive ? "ok" : "neutral"} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
