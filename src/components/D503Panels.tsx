import { useEffect, useState } from "react";
import { d503Api } from "../api/d5";

export function D503BillingExtensionsPanel() {
  const [tab, setTab] = useState<"estimates" | "packages" | "discounts">("estimates");
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res =
        tab === "estimates"
          ? await d503Api.getEstimates()
          : tab === "packages"
            ? await d503Api.getPackages()
            : await d503Api.getDiscounts();
      setItems(res.items || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load D5-03 records");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [tab]);

  return (
    <div className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">D5-03 Billing Extensions</h3>
          <p className="text-xs text-slate-500">Estimates, Service Packages, and Discount Approvals</p>
        </div>
        <div className="flex gap-2">
          {(["estimates", "packages", "discounts"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setSuccess("");
                setTab(t);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                tab === t ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
      {success && <div className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{success}</div>}

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-500">Loading {tab}...</div>
      ) : items.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">No {tab} records found.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Details</th>
                <th className="py-2 pr-3">Amount (Paise)</th>
                <th className="py-2 pr-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-3 font-mono text-[11px]">{row.id}</td>
                  <td className="py-2 pr-3">{row.name || row.estimate_type || row.reason || "-"}</td>
                  <td className="py-2 pr-3 font-mono">{row.total_paise ?? row.price_paise ?? row.final_amount_paise ?? 0}</td>
                  <td className="py-2 pr-3">{row.status || (row.is_active ? "Active" : "Inactive")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
