import { useCallback, useEffect, useState } from "react";
import type { Role } from "../demo-auth";
import { Badge, Icon } from "../ui";
import TileArt from "../TileArt";
import { postD5Payment, getCsrfToken } from "../api/d5";
import {
  D5V1TariffsPanel,
  D5V1ChargesInvoicesPanel,
  D5V1PayersClearancePanel,
  D5V1PaymentsLedgerPanel,
  D5V1OpsExtraPanel,
} from "./D5V1Panels";
import { D503BillingExtensionsPanel } from "./D503Panels";

type AnyRecord = Record<string, unknown>;

const ROLE_ENDPOINT: Record<string, { get: string; post: string; patch?: string; listKey: string }> = {
  Finance: { get: "/api/d5/finance/summary", post: "/api/d5/finance/transactions", listKey: "transactions" },
  Insurance: { get: "/api/d5/insurance/claims", post: "/api/d5/insurance/claims", patch: "/api/d5/insurance/claims", listKey: "claims" },
  Dietitian: { get: "/api/d5/dietitian/plans", post: "/api/d5/dietitian/plans", listKey: "plans" },
  Kitchen: { get: "/api/d5/kitchen/inventory", post: "/api/d5/kitchen/inventory", patch: "/api/d5/kitchen/inventory", listKey: "items" },
  Housekeeping: { get: "/api/d5/housekeeping/tasks", post: "/api/d5/housekeeping/tasks", patch: "/api/d5/housekeeping/tasks", listKey: "items" },
  Laundry: { get: "/api/d5/laundry/requests", post: "/api/d5/laundry/requests", patch: "/api/d5/laundry/requests", listKey: "items" },
  Maintenance: { get: "/api/d5/maintenance/requests", post: "/api/d5/maintenance/requests", patch: "/api/d5/maintenance/requests", listKey: "items" },
  Security: { get: "/api/d5/security/logs", post: "/api/d5/security/logs", patch: "/api/d5/security/logs", listKey: "items" },
  Logistics: { get: "/api/d5/logistics/requests", post: "/api/d5/logistics/requests", patch: "/api/d5/logistics/requests", listKey: "items" },
};

function buildPayload(role: string, title: string, subtitle: string, location: string): AnyRecord {
  switch (role) {
    case "Finance":
      return { kind: "Expense", category: title, department: location, amountCents: 10000, description: subtitle };
    case "Insurance":
      return { patientId: subtitle || "PT-1042", providerName: title, policyNumber: `POL-${Date.now().toString().slice(-4)}`, claimAmountCents: 50000 };
    case "Dietitian":
      return { patientId: subtitle || "PT-1042", dietType: title, doctorInstructions: subtitle };
    case "Kitchen":
      return { itemName: title, quantity: 10, unit: "kg", expiryDate: "2027-02-01" };
    case "Housekeeping":
      return { location: subtitle || location, taskType: title, priority: "Normal" };
    case "Laundry":
      return { ward: subtitle || location, itemType: title, quantity: 10 };
    case "Maintenance":
      return { assetName: title, category: "Equipment", location, issue: subtitle || "Inspection required" };
    case "Security":
      return { logType: "Visitor", subjectName: title, ward: subtitle || location, passCode: `VP-${Date.now().toString().slice(-4)}` };
    case "Logistics":
      return { reqType: "Supply", department: subtitle || location, itemOrVehicle: title, quantity: 1 };
    default:
      return { title, subtitle };
  }
}

export function D5RoleWorkspace({ role, location }: { role: Role; location: string }) {
  const cfg = ROLE_ENDPOINT[role];
  type D5Tab = "tiles" | "primary" | "waste" | "assets" | "tariffs" | "charges" | "payers" | "ledger" | "ops-extra";
  const validTabs: D5Tab[] = ["primary", "waste", "assets", "tariffs", "charges", "payers", "ledger", "ops-extra"];
  const readHashTab = (): D5Tab => {
    if (typeof window === "undefined") return "tiles";
    const m = window.location.hash.match(/^#\/d5\/([a-z-]+)$/);
    return m && validTabs.includes(m[1] as D5Tab) ? (m[1] as D5Tab) : "tiles";
  };
  const [tab, setTabState] = useState<D5Tab>(readHashTab);

  const setTab = (next: D5Tab) => {
    setTabState(next);
    if (typeof window !== "undefined") {
      const targetHash = next === "tiles" ? "#/d5" : `#/d5/${next}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, "", targetHash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }
    }
  };

  useEffect(() => {
    const onHash = () => setTabState(readHashTab());
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onHash);
    };
  }, []);
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [query, setQuery] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");

  const activeEndpoint =
    tab === "waste"
      ? { get: "/api/d5/waste/logs", post: "/api/d5/waste/logs", patch: "/api/d5/waste/logs", listKey: "items" }
      : tab === "assets"
        ? { get: "/api/d5/assets", post: "/api/d5/assets", patch: "/api/d5/assets", listKey: "items" }
        : cfg;

  const getUrl = activeEndpoint?.get ?? "";
  const listKey = activeEndpoint?.listKey ?? "";

  const loadRecords = useCallback(async () => {
    if (!getUrl || !listKey) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(getUrl, { credentials: "include" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || `HTTP ${res.status}`);
        setItems([]);
      } else {
        setItems((data[listKey] as AnyRecord[]) || []);
      }
    } catch {
      setError("Failed to connect to backend API");
    } finally {
      setLoading(false);
    }
  }, [getUrl, listKey]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  if (!cfg) return null;

  async function addRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !activeEndpoint) return;
    setError("");
    setSuccess("");
    const payload =
      tab === "waste"
        ? { wasteType: "Biomedical", category: newTitle.trim(), quantityKg: 1.5, department: newSubtitle.trim() || location }
        : tab === "assets"
          ? { name: newTitle.trim(), category: "Equipment", department: newSubtitle.trim() || location, location }
          : buildPayload(role, newTitle.trim(), newSubtitle.trim(), location);

    try {
      const res = await fetch(activeEndpoint.post, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": getCsrfToken() },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || `Failed (${res.status})`);
        return;
      }
      setNewTitle("");
      setNewSubtitle("");
      setSuccess(`Saved record ${data.id || ""} to Neon database.`);
      await loadRecords();
    } catch {
      setError("Network error while saving record");
    }
  }

  async function markCompleted(id: string) {
    if (!activeEndpoint?.patch) return;
    const url = role === "Insurance" && tab === "primary" ? `${activeEndpoint.patch}/${id}/settle` : `${activeEndpoint.patch}/${id}`;
    const body = role === "Insurance" && tab === "primary" ? { status: "Settled", approvedAmountCents: 10000 } : { status: "Completed" };
    const res = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-csrf-token": getCsrfToken() },
      credentials: "include",
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setSuccess(`Updated ${id}`);
      await loadRecords();
    }
  }

  const filtered = items.filter((item) => !query.trim() || JSON.stringify(item).toLowerCase().includes(query.toLowerCase()));

  const tiles: { id: typeof tab; title: string; art: string }[] = [
    { id: "primary", title: `${role} Operations`, art: "Operations" },
    ...((role === "Housekeeping" || role === "Logistics" || role === "Admin")
      ? [{ id: "waste" as const, title: "Waste Management", art: "Files" }]
      : []),
    ...((role === "Maintenance" || role === "Finance" || role === "Admin")
      ? [{ id: "assets" as const, title: "Asset Register", art: "Departments" }]
      : []),
    ...((role === "Finance" || role === "Insurance" || role === "Admin")
      ? [
          { id: "tariffs" as const, title: "Tariffs", art: "Billing" },
          { id: "charges" as const, title: "Charges & Invoices", art: "Billing" },
          { id: "payers" as const, title: "Payers & Clearance", art: "Approvals" },
          { id: "ledger" as const, title: "Payments & Ledger", art: "Reports" },
        ]
      : []),
    ...((role === "Kitchen" || role === "Dietitian" || role === "Housekeeping" || role === "Laundry" || role === "Maintenance" || role === "Logistics")
      ? [{ id: "ops-extra" as const, title: role === "Kitchen" || role === "Dietitian" ? "Meal Contracts" : "Work Orders", art: "Operations" }]
      : []),
  ];

  const activeTile = tiles.find((t) => t.id === tab);

  if (tab === "tiles") {
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className="group flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-white px-3 py-3.5 text-center shadow-[0_2px_10px_rgba(37,42,38,0.04)] transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-[0_12px_24px_rgba(40,107,74,0.11)] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
          >
            <TileArt name={t.art} />
            <strong className="text-[13px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              {t.title}
            </strong>
          </button>
        ))}
      </div>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_6px_24px_rgba(37,42,38,0.05)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/55 px-5 py-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setTab("tiles")} className="btn">
            ← Back
          </button>
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <Icon name="building" size={18} />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight text-ink">{activeTile?.title || tab}</h2>
            <p className="text-xs text-muted">{location} · {role} workspace</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
          <Icon name="building" size={13} />
          {location}
        </span>
      </div>

      {tab === "tariffs" ? <D5V1TariffsPanel /> :
       tab === "charges" ? <div className="space-y-6"><D5V1ChargesInvoicesPanel /><D503BillingExtensionsPanel /></div> :
       tab === "payers" ? <D5V1PayersClearancePanel /> :
       tab === "ledger" ? <D5V1PaymentsLedgerPanel /> :
       tab === "ops-extra" ? <D5V1OpsExtraPanel role={role} /> : (

      <div className="grid gap-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
          <div className="grid gap-1">
            <p className="text-sm font-semibold text-primary">
              {tab === "waste" ? "Waste Management" : tab === "assets" ? "Asset Register" : `${role} Operations`}
            </p>
            <p className="text-sm text-muted">
              {filtered.length} record(s) in Neon d5-development · {location}
            </p>
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search records…"
            className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm"
          />
        </div>

        <form onSubmit={addRecord} className="workflow grid gap-3 rounded-xl border border-line bg-canvas/50 p-4 sm:grid-cols-[1fr_1fr_auto]">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={tab === "waste" ? "Waste category (e.g. Sharps)" : tab === "assets" ? "Asset name" : `New ${role} entry…`}
            className="w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm"
          />
          <input
            type="text"
            value={newSubtitle}
            onChange={(e) => setNewSubtitle(e.target.value)}
            placeholder="Department / Patient ID / Details…"
            className="w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm"
          />
          <button type="submit" className="btn action whitespace-nowrap">Save to DB</button>
        </form>

        <div className="min-h-5 text-xs">
          {error ? <p className="text-red-600">{error}</p> : success ? <p className="text-forest-deep">{success}</p> : null}
        </div>

        {loading ? (
          <p className="text-sm text-ink-soft">Loading records from Neon…</p>
        ) : error ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <span>{error}</span>
            <button type="button" onClick={() => void loadRecords()} className="btn text-xs">Retry</button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-ink-soft">No records found in database.</p>
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((item) => {
              const id = String(item.id || "");
              const label = String(item.title || item.name || item.asset_name || item.item_name || item.subject_name || item.provider_name || item.diet_type || item.task_type || item.item_type || item.category || id);
              const status = String(item.status || item.lifecycle_status || "Active");
              return (
                <div key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="text-sm font-medium text-ink">
                      <span className="mr-2 font-mono text-xs text-ink-soft">{id}</span>
                      {label}
                    </div>
                    <div className="text-xs text-ink-soft">{String(item.department || item.location || item.ward || item.patient_id || "")}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge value={status} />
                    {activeEndpoint?.patch && status !== "Completed" && status !== "Settled" && (
                      <button type="button" onClick={() => void markCompleted(id)} className="btn text-xs">
                        Complete
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </section>
  );
}

export function EnhancedCashierPanel({ role }: { role: Role }) {
  const [billId, setBillId] = useState("INV-108");
  const [amount, setAmount] = useState("500");
  const [method, setMethod] = useState<"Cash" | "UPI" | "Card" | "Online">("UPI");
  const [statusMsg, setStatusMsg] = useState("");

  async function handleCollect(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = Math.round(Number(amount) * 100);
    if (!billId.trim() || !amountCents || amountCents <= 0) return;
    const res = await postD5Payment(role, { billId: billId.trim(), amountCents, method });
    if (res.ok) {
      setStatusMsg(`Payment recorded (${res.txId}). Synced with Finance ledger.`);
    } else {
      setStatusMsg(res.error || "Payment failed (check bill ID or session).");
    }
  }

  return (
    <div className="mb-4 rounded-xl border border-line bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">D5 Enhanced Cashier · Payment Collection & Finance Sync</h3>
        <Badge value="Cash · UPI · Card · Online" />
      </div>
      <form onSubmit={handleCollect} className="flex flex-wrap items-center gap-2">
        <input type="text" value={billId} onChange={(e) => setBillId(e.target.value)} placeholder="Invoice / Bill ID" className="rounded-lg border border-line px-3 py-1.5 text-sm" />
        <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (₹)" className="w-32 rounded-lg border border-line px-3 py-1.5 text-sm" />
        <select value={method} onChange={(e) => setMethod(e.target.value as "Cash" | "UPI" | "Card" | "Online")} className="rounded-lg border border-line px-3 py-1.5 text-sm">
          <option value="Cash">Cash</option>
          <option value="UPI">UPI</option>
          <option value="Card">Card</option>
          <option value="Online">Online</option>
        </select>
        <button type="submit" className="btn action">Collect & Sync to Finance</button>
      </form>
      {statusMsg && <p className="mt-2 text-xs text-forest-deep">{statusMsg}</p>}
    </div>
  );
}
