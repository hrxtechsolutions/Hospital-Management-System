import { useState } from "react";
import { BreakGlassPanel } from "./platform/BreakGlassPanel";
import { CredentialsPanel } from "./platform/CredentialsPanel";
import { GovernancePanel } from "./platform/GovernancePanel";
import { HrRecruitmentPanel } from "./platform/HrRecruitmentPanel";
import { LeavePayrollPanel } from "./platform/LeavePayrollPanel";
import { RosterPanel } from "./platform/RosterPanel";

type SuiteTab = "hr" | "credentials" | "rosters" | "leave" | "governance" | "breakglass";

const ALL_TABS: { id: SuiteTab; label: string }[] = [
  { id: "hr", label: "HR & Hiring" },
  { id: "credentials", label: "Credentials & Privileges" },
  { id: "rosters", label: "Rosters & Attendance" },
  { id: "leave", label: "Leave & Payroll" },
  { id: "governance", label: "Governance" },
  { id: "breakglass", label: "Break-Glass" },
];

export function PlatformSuitePanel({
  role = "Admin",
  defaultOpen = false,
}: {
  role?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [tab, setTab] = useState<SuiteTab>("hr");

  const tabs =
    role === "HR"
      ? ALL_TABS.filter((t) => ["hr", "credentials", "rosters", "leave"].includes(t.id))
      : ALL_TABS;
  const activeTab = tabs.some((t) => t.id === tab) ? tab : "hr";

  return (
    <section className="mb-4 rounded-xl border border-line bg-canvas/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            {role === "HR" ? "HR & Hiring Workspace" : "Enterprise Platform Suite"}
          </h3>
          <p className="text-xs text-muted">
            {role === "HR"
              ? "Manage hiring, credentials, rosters, attendance, leave balances, and payroll inputs."
              : "HR lifecycle, credentials, rosters, leave & payroll inputs, governance, and emergency access."}
          </p>
        </div>
        {!defaultOpen && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="min-h-10 rounded-lg border border-primary/30 bg-primary-soft px-3.5 text-xs font-semibold text-primary hover:bg-primary hover:text-white sm:min-h-9"
          >
            {open ? "Hide Suite" : "Open Platform Suite"}
          </button>
        )}
      </div>

      {open && (
        <div className="mt-4">
          <div
            className="mb-4 flex flex-wrap gap-2 border-b border-line pb-3"
            role="tablist"
            aria-label="Platform suite modules"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex min-h-10 items-center rounded-lg px-3.5 text-xs font-semibold transition-colors sm:min-h-9 ${
                  activeTab === t.id
                    ? "bg-primary text-white"
                    : "border border-line bg-white text-ink hover:bg-primary-soft hover:text-primary"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === "hr" && <HrRecruitmentPanel />}
          {activeTab === "credentials" && <CredentialsPanel />}
          {activeTab === "rosters" && <RosterPanel />}
          {activeTab === "leave" && <LeavePayrollPanel />}
          {activeTab === "governance" && <GovernancePanel />}
          {activeTab === "breakglass" && <BreakGlassPanel />}
        </div>
      )}
    </section>
  );
}
