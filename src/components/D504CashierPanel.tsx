import { useEffect, useState } from "react";
import { d504Api } from "../api/d5";

export function D504CashierPanel() {
  const [tab, setTab] = useState<"deposits" | "credit-notes" | "receipts" | "shifts" | "reconciliation">("deposits");
  const [items, setItems] = useState<any[]>([]);
  const [recon, setRecon] = useState<{ ok: boolean; exceptionCount: number; exceptions: any[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const req =
      tab === "deposits"
        ? d504Api.getDeposits()
        : tab === "credit-notes"
          ? d504Api.getCreditNotes()
          : tab === "receipts"
            ? d504Api.getReceipts()
            : tab === "shifts"
              ? d504Api.getShifts()
              : d504Api.getReconciliation();
    req
      .then((res) => {
        if (!active) return;
        if (tab === "reconciliation") setRecon(res);
        else setItems(res.items || []);
      })
      .catch((err) => {
        if (active) setError(err?.message || "Failed to load Cashier data");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab]);

  return (
    <div className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">D5-04 Cashier &amp; Reconciliation</h3>
          <p className="text-xs text-slate-500">Deposits, Credit Notes, Receipts, Shifts &amp; Ledger Reconciliation</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["deposits", "credit-notes", "receipts", "shifts", "reconciliation"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                tab === t ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {t.replace("-", " ")}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-500">Loading {tab}...</div>
      ) : tab === "reconciliation" ? (
        <div className="rounded-xl bg-slate-50 p-4 text-xs">
          <div className="font-semibold text-slate-800">
            Status: {recon?.ok ? "Balanced (0 exceptions)" : `${recon?.exceptionCount || 0} exception(s) detected`}
          </div>
          {(recon?.exceptions || []).map((ex, i) => (
            <div key={i} className="mt-1 font-mono text-[11px] text-amber-700">
              {JSON.stringify(ex)}
            </div>
          ))}
        </div>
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
                  <td className="py-2 pr-3">{row.receipt_no || row.patient_id || row.cashier_id || "-"}</td>
                  <td className="py-2 pr-3 font-mono">{row.amount_paise ?? row.opening_cash_paise ?? 0}</td>
                  <td className="py-2 pr-3">{row.status || "Issued"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
