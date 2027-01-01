import { useState } from "react";
import { BreakGlassPanel } from "./platform/BreakGlassPanel";
import { GovernancePanel } from "./platform/GovernancePanel";
import { HrRecruitmentPanel } from "./platform/HrRecruitmentPanel";

type SuiteTab = "hr" | "governance" | "breakglass";

const TABS: { id: SuiteTab; label: string }[] = [
  { id: "hr", label: "HR & Hiring" },
  { id: "governance", label: "Governance" },
  { id: "breakglass", label: "Break-Glass" },
];

export function PlatformSuitePanel() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SuiteTab>("hr");

  return (
    <section className="mb-4 rounded-xl border border-line bg-canvas/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Enterprise Platform Suite
          </h3>
          <p className="text-xs text-muted">
            HR recruitment &amp; employee master, organization governance &amp; versioned settings,
            and audited emergency access.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="min-h-9 rounded-lg border border-primary/30 bg-primary-soft px-3.5 text-xs font-semibold text-primary hover:bg-primary hover:text-white"
        >
          {open ? "Hide Suite" : "Open Platform Suite"}
        </button>
      </div>

      {open && (
        <div className="mt-4">
          <div
            className="mb-4 flex flex-wrap gap-2 border-b border-line pb-3"
            role="tablist"
            aria-label="Platform suite modules"
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex min-h-9 items-center rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? "bg-primary text-white"
                    : "border border-line bg-white text-ink hover:bg-primary-soft hover:text-primary"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "hr" && <HrRecruitmentPanel />}
          {tab === "governance" && <GovernancePanel />}
          {tab === "breakglass" && <BreakGlassPanel />}
        </div>
      )}
    </section>
  );
}
