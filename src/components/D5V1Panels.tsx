import { useCallback, useEffect, useState } from "react";
import type { Role } from "../demo-auth";
import { Icon } from "../ui";
import { getCsrfToken } from "../api/d5";

type AnyRow = Record<string, unknown>;

async function apiCall(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json", "x-csrf-token": getCsrfToken() } : undefined,
    credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  return { ok: res.ok && data.ok !== false, status: res.status, data };
}

function statusBadgeClass(status: string): string {
  const s = status.toLowerCase();
  if (s.includes("paid") || s.includes("clear") || s.includes("active") || s.includes("complet")) return "bg-primary-soft text-[#2f7651]";
  if (s.includes("revers") || s.includes("reject") || s.includes("exception")) return "bg-[#faeae9] text-[#b33d37]";
  return "bg-[#f9efe3] text-[#a45d19]";
}

export function D5V1TariffsPanel() {
  const [items, setItems] = useState<AnyRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [paise, setPaise] = useState("50000");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await apiCall("/api/d5/v1/tariffs");
    if (r.ok) setItems((r.data.items as AnyRow[]) || []);
    else setMsg(r.data.error || "Failed to load tariffs");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await apiCall("/api/d5/v1/tariffs", "POST", { serviceCode: code, serviceName: name, amountPaise: Number(paise) });
    setMsg(r.ok ? `Created tariff ${r.data.id}` : r.data.error || "Error");
    if (r.ok) {
      setCode("");
      setName("");
      setAdding(false);
      await load();
    }
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-primary">Tariff Management (Integer Paise)</p>
          <p className="text-sm text-muted">{items.length} tariff(s) configured in Neon d5-development.</p>
        </div>
        <button type="button" className="btn action !min-h-11" onClick={() => setAdding((o) => !o)}>
          <Icon name={adding ? "close" : "plus"} size={16} />
          {adding ? "Cancel" : "Add tariff"}
        </button>
      </div>

      {adding && (
        <form onSubmit={submit} className="workflow grid gap-4 rounded-xl border border-line bg-canvas/50 p-4 sm:grid-cols-3">
          <label>Service Code<input value={code} onChange={(e) => setCode(e.target.value)} placeholder="LAB-CBC" required /></label>
          <label>Service Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Complete Blood Count" required /></label>
          <label>Amount (paise)<input type="number" min="0" value={paise} onChange={(e) => setPaise(e.target.value)} required /></label>
          <div className="sm:col-span-3 flex justify-end"><button type="submit" className="btn action">Save Tariff</button></div>
        </form>
      )}

      {msg && <p className="text-xs text-primary">{msg}</p>}

      <div className="divide-y divide-line rounded-xl border border-line bg-white">
        {items.length === 0 ? <p className="p-4 text-sm text-muted">No tariffs found.</p> : items.map((t) => (
          <div key={String(t.id)} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div>
              <span className="mr-2 font-mono text-xs text-muted">{String(t.service_code)}</span>
              <span className="font-medium text-ink">{String(t.service_name)}</span>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass("Active")}`}>
              ₹{(Number(t.amount_paise) / 100).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function D5V1ChargesInvoicesPanel() {
  const [adding, setAdding] = useState(false);
  const [encounterId, setEncounterId] = useState("ENC-1");
  const [patientId, setPatientId] = useState("PT-1");
  const [sourceId, setSourceId] = useState("");
  const [paise, setPaise] = useState("50000");
  const [chargeId, setChargeId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [invoiceDetail, setInvoiceDetail] = useState<AnyRow | null>(null);
  const [msg, setMsg] = useState("");

  async function createCharge(e: React.FormEvent) {
    e.preventDefault();
    const r = await apiCall("/api/d5/v1/charges", "POST", {
      encounterId,
      patientId,
      sourceId: sourceId || `SRC-${Date.now()}`,
      sourceType: "Service",
      amountPaise: Number(paise),
      eventApproved: true,
    });
    setMsg(r.ok ? `Charge posted: ${r.data.id}` : r.data.error);
    if (r.ok) {
      setChargeId(String(r.data.id));
      setAdding(false);
    }
  }

  async function reverseCharge() {
    if (!chargeId) return;
    const r = await apiCall(`/api/d5/v1/charges/${chargeId}/reverse`, "POST", {});
    setMsg(r.ok ? `Reversed charge ${chargeId}` : r.data.error);
  }

  async function createInvoice() {
    if (!chargeId) return;
    const r = await apiCall("/api/d5/v1/invoices", "POST", { patientId, encounterId, chargeEventIds: [chargeId] });
    setMsg(r.ok ? `Invoice created: ${r.data.id}` : r.data.error);
    if (r.ok) {
      setInvoiceId(String(r.data.id));
      const g = await apiCall(`/api/d5/v1/invoices/${r.data.id}`);
      if (g.ok) setInvoiceDetail(g.data.invoice as AnyRow);
    }
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-primary">Charge Events, Reversals &amp; Invoices</p>
          <p className="text-sm text-muted">Post approved billable events, generate invoices, or reverse charges.</p>
        </div>
        <button type="button" className="btn action !min-h-11" onClick={() => setAdding((o) => !o)}>
          <Icon name={adding ? "close" : "plus"} size={16} />
          {adding ? "Cancel" : "Post charge"}
        </button>
      </div>

      {adding && (
        <form onSubmit={createCharge} className="workflow grid gap-4 rounded-xl border border-line bg-canvas/50 p-4 sm:grid-cols-2">
          <label>Encounter ID<input value={encounterId} onChange={(e) => setEncounterId(e.target.value)} required /></label>
          <label>Patient ID<input value={patientId} onChange={(e) => setPatientId(e.target.value)} required /></label>
          <label>Source ID<input value={sourceId} onChange={(e) => setSourceId(e.target.value)} placeholder="Auto if blank" /></label>
          <label>Amount (paise)<input type="number" min="0" value={paise} onChange={(e) => setPaise(e.target.value)} required /></label>
          <div className="sm:col-span-2 flex justify-end"><button type="submit" className="btn action">Post Approved Charge</button></div>
        </form>
      )}

      {msg && <p className="text-xs text-primary">{msg}</p>}

      {chargeId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 text-sm">
          <span>Active Charge: <strong className="font-mono">{chargeId}</strong></span>
          <div className="flex gap-2">
            <button type="button" onClick={() => void createInvoice()} className="btn action">Generate Invoice</button>
            <button type="button" onClick={() => void reverseCharge()} className="btn">Reverse Charge</button>
          </div>
        </div>
      )}

      {invoiceDetail && (
        <div className="flex items-center justify-between rounded-xl border border-line bg-white p-4 text-sm">
          <span>Invoice <strong>{invoiceId}</strong> · Total: ₹{(Number(invoiceDetail.total_paise) / 100).toFixed(2)}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(String(invoiceDetail.status))}`}>{String(invoiceDetail.status)}</span>
        </div>
      )}
    </div>
  );
}

export function D5V1PayersClearancePanel() {
  const [payers, setPayers] = useState<AnyRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [payerType, setPayerType] = useState("Self-Pay");
  const [encId, setEncId] = useState("ENC-1");
  const [clrStatus, setClrStatus] = useState("Cleared");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await apiCall("/api/d5/v1/payers");
    if (r.ok) setPayers((r.data.items as AnyRow[]) || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function addPayer(e: React.FormEvent) {
    e.preventDefault();
    const r = await apiCall("/api/d5/v1/payers", "POST", { payerType, name });
    setMsg(r.ok ? `Created payer ${r.data.id}` : r.data.error);
    if (r.ok) {
      setName("");
      setAdding(false);
      await load();
    }
  }

  async function updateClearance(e: React.FormEvent) {
    e.preventDefault();
    const r = await apiCall("/api/d5/v1/clearances", "POST", { encounterId: encId, patientId: "PT-1", status: clrStatus });
    setMsg(r.ok ? `Clearance for ${encId}: ${r.data.status}` : r.data.error);
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-primary">Payer Management &amp; Financial Clearance</p>
          <p className="text-sm text-muted">{payers.length} payer(s) registered. Clearance is independent of bed status.</p>
        </div>
        <button type="button" className="btn action !min-h-11" onClick={() => setAdding((o) => !o)}>
          <Icon name={adding ? "close" : "plus"} size={16} />
          {adding ? "Cancel" : "Add payer"}
        </button>
      </div>

      {adding && (
        <form onSubmit={addPayer} className="workflow grid gap-4 rounded-xl border border-line bg-canvas/50 p-4 sm:grid-cols-2">
          <label>Payer Type
            <select value={payerType} onChange={(e) => setPayerType(e.target.value)}>
              <option value="Self-Pay">Self-Pay</option>
              <option value="Insurance">Insurance</option>
              <option value="Corporate">Corporate</option>
            </select>
          </label>
          <label>Payer Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
          <div className="sm:col-span-2 flex justify-end"><button type="submit" className="btn action">Save Payer</button></div>
        </form>
      )}

      <form onSubmit={updateClearance} className="workflow flex flex-wrap items-end gap-3 rounded-xl border border-line bg-white p-4">
        <label>Encounter ID<input value={encId} onChange={(e) => setEncId(e.target.value)} required /></label>
        <label>Clearance Status
          <select value={clrStatus} onChange={(e) => setClrStatus(e.target.value)}>
            <option value="Pending">Pending</option>
            <option value="Partially Cleared">Partially Cleared</option>
            <option value="Cleared">Cleared</option>
            <option value="Exception">Exception</option>
          </select>
        </label>
        <button type="submit" className="btn action">Update Clearance</button>
      </form>

      {msg && <p className="text-xs text-primary">{msg}</p>}

      <div className="divide-y divide-line rounded-xl border border-line bg-white">
        {payers.length === 0 ? <p className="p-4 text-sm text-muted">No payers registered.</p> : payers.map((p) => (
          <div key={String(p.id)} className="flex justify-between p-4 text-sm">
            <span className="font-medium text-ink">{String(p.name)}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass("Active")}`}>{String(p.payer_type)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function D5V1PaymentsLedgerPanel() {
  const [ledger, setLedger] = useState<AnyRow[]>([]);
  const [invoices, setInvoices] = useState<AnyRow[]>([]);
  const [totals, setTotals] = useState<{ total_debits_paise: number; total_credits_paise: number }>({ total_debits_paise: 0, total_credits_paise: 0 });
  const [adding, setAdding] = useState(false);
  const [invoiceId, setInvoiceId] = useState("");
  const [paise, setPaise] = useState("25000");
  const [method, setMethod] = useState("UPI");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const [r, invRes] = await Promise.all([apiCall("/api/d5/v1/ledger"), apiCall("/api/d5/v1/invoices")]);
    if (r.ok) {
      setLedger((r.data.entries as AnyRow[]) || []);
      if (r.data.totals) setTotals(r.data.totals);
    }
    if (invRes.ok) {
      const list = ((invRes.data.items as AnyRow[]) || []).filter(
        (inv) => Number(inv.total_paise) - Number(inv.paid_paise) > 0 && inv.status !== "Paid" && inv.status !== "Void",
      );
      setInvoices(list);
      if (list.length > 0 && !list.some((i) => String(i.id) === invoiceId)) {
        setInvoiceId(String(list[0].id));
      }
    }
  }, [invoiceId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !invoiceId.trim()) return;
    setSubmitting(true);
    setMsg("");
    try {
      const r = await apiCall("/api/d5/v1/payments", "POST", { invoiceId: invoiceId.trim(), amountPaise: Number(paise), method });
      setMsg(r.ok ? `Payment ${r.data.paymentId} (${r.data.status})` : r.data.error || "Payment failed");
      if (r.ok) {
        setAdding(false);
        await load();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-primary">Payments &amp; Double-Entry Ledger</p>
          <p className="text-sm text-muted">
            Debits: ₹{(totals.total_debits_paise / 100).toFixed(2)} · Credits: ₹{(totals.total_credits_paise / 100).toFixed(2)}
          </p>
        </div>
        <button type="button" className="btn action !min-h-11" onClick={() => setAdding((o) => !o)}>
          <Icon name={adding ? "close" : "plus"} size={16} />
          {adding ? "Cancel" : "Record payment"}
        </button>
      </div>

      {adding && (
        <form onSubmit={submitPayment} className="workflow grid gap-4 rounded-xl border border-line bg-canvas/50 p-4 sm:grid-cols-3">
          <label>Invoice
            <select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} required disabled={invoices.length === 0}>
              <option value="">{invoices.length === 0 ? "No unpaid or partially paid invoices available" : "Select invoice…"}</option>
              {invoices.map((inv) => (
                <option key={String(inv.id)} value={String(inv.id)}>
                  {String(inv.id)} (Due: ₹{((Number(inv.total_paise) - Number(inv.paid_paise)) / 100).toFixed(2)} · {String(inv.status)})
                </option>
              ))}
            </select>
          </label>
          <label>Amount (paise)<input type="number" min="1" value={paise} onChange={(e) => setPaise(e.target.value)} required /></label>
          <label>Method
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
            </select>
          </label>
          <div className="sm:col-span-3 flex justify-end">
            <button type="submit" disabled={submitting} className="btn action">{submitting ? "Processing…" : "Pay Invoice"}</button>
          </div>
        </form>
      )}

      {msg && <p className="text-xs text-primary">{msg}</p>}

      <div className="divide-y divide-line rounded-xl border border-line bg-white">
        {ledger.length === 0 ? <p className="p-4 text-sm text-muted">No ledger entries yet.</p> : ledger.slice(0, 15).map((e) => (
          <div key={String(e.id)} className="flex justify-between p-4 text-xs">
            <span><strong>{String(e.entry_type)}</strong> · {String(e.account_code)} · {String(e.description || e.reference_id)}</span>
            <span className="font-medium">₹{(Number(e.amount_paise) / 100).toFixed(2)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function D5V1OpsExtraPanel({ role }: { role: Role }) {
  const isFood = role === "Kitchen" || role === "Dietitian";
  const endpoint = isFood ? "/api/d5/v1/meal-contracts" : "/api/d5/v1/work-orders";
  const [items, setItems] = useState<AnyRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await apiCall(endpoint);
    if (r.ok) setItems((r.data.items as AnyRow[]) || []);
  }, [endpoint]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = isFood
      ? { vendorName: title, mealPlan: "Standard", unitPricePaise: 12000, validFrom: "2026-12-01", validTo: "2027-12-01" }
      : { department: role, sourceModule: role, title };
    const r = await apiCall(endpoint, "POST", body);
    setMsg(r.ok ? `Created ${r.data.id}` : r.data.error);
    if (r.ok) {
      setTitle("");
      setAdding(false);
      await load();
    }
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-primary">{isFood ? "Meal Contracts" : "Unified Facility Work Orders"}</p>
          <p className="text-sm text-muted">{items.length} record(s) in Neon d5-development.</p>
        </div>
        <button type="button" className="btn action !min-h-11" onClick={() => setAdding((o) => !o)}>
          <Icon name={adding ? "close" : "plus"} size={16} />
          {adding ? "Cancel" : isFood ? "Add contract" : "New work order"}
        </button>
      </div>

      {adding && (
        <form onSubmit={submit} className="workflow flex flex-wrap gap-3 rounded-xl border border-line bg-canvas/50 p-4">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isFood ? "Vendor Name" : "Work Order Title"} className="flex-1" required />
          <button type="submit" className="btn action">Save</button>
        </form>
      )}

      {msg && <p className="text-xs text-primary">{msg}</p>}

      <div className="divide-y divide-line rounded-xl border border-line bg-white">
        {items.length === 0 ? <p className="p-4 text-sm text-muted">No records found.</p> : items.map((it) => (
          <div key={String(it.id)} className="flex justify-between p-4 text-sm">
            <span className="font-medium text-ink">{String(it.vendor_name || it.title)}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(String(it.status))}`}>{String(it.status)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
