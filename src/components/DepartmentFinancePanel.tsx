import { useEffect, useState } from "react";
import { d503Api } from "../api/d5";

export function DepartmentFinancePanel({ department }: { department: string }) {
  const [data, setData] = useState<{
    department: string;
    totalChargesPaise: number;
    pendingPaise: number;
    paidPaise: number;
    charges: any[];
    tariffs: any[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    d503Api
      .getDepartmentFinance(department)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err?.message || "Failed to load department finance");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [department]);

  const filteredCharges = (data?.charges || []).filter(
    (c) =>
      !search ||
      String(c.id || "").toLowerCase().includes(search.toLowerCase()) ||
      String(c.patient_id || "").toLowerCase().includes(search.toLowerCase()) ||
      String(c.service_code || "").toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{department} — Finance & Billing</h3>
          <p className="text-xs text-slate-500">Department-scoped charges, tariffs, and payment status</p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by ID, patient, or service..."
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
        />
      </div>

      {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-500">Loading {department} finance data...</div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-emerald-50/70 p-3">
              <div className="text-[11px] text-slate-500">Total Charges</div>
              <div className="text-lg font-semibold text-slate-900">₹{((data?.totalChargesPaise || 0) / 100).toFixed(2)}</div>
            </div>
            <div className="rounded-xl bg-amber-50/70 p-3">
              <div className="text-[11px] text-slate-500">Pending Billing</div>
              <div className="text-lg font-semibold text-slate-900">₹{((data?.pendingPaise || 0) / 100).toFixed(2)}</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Paid / Settled</div>
              <div className="text-lg font-semibold text-slate-900">₹{((data?.paidPaise || 0) / 100).toFixed(2)}</div>
            </div>
          </div>

          {filteredCharges.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">No {department} charge events found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Charge ID</th>
                    <th className="py-2 pr-3">Patient</th>
                    <th className="py-2 pr-3">Service</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCharges.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 pr-3 font-mono text-[11px]">{c.id}</td>
                      <td className="py-2 pr-3">{c.patient_id}</td>
                      <td className="py-2 pr-3">{c.service_code || c.source_type}</td>
                      <td className="py-2 pr-3 font-mono">₹{((c.amount_paise || 0) / 100).toFixed(2)}</td>
                      <td className="py-2 pr-3">{c.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
