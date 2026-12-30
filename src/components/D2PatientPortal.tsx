import { useEffect, useState, type FormEvent } from "react";
import { d2Api, type D2ActorHeaders } from "../api/d2";
import { Badge } from "../ui";

export function D2PatientPortal({ actor }: { actor: D2ActorHeaders }) {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  async function loadPortal() {
    setError("");
    const res = await d2Api.getPortalMe(actor);
    if (!res.ok) {
      setError(res.error || "Unable to load personalized patient portal.");
      return;
    }
    setData(res.data);
  }

  useEffect(() => {
    void loadPortal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor.patientId]);

  async function addCaregiver(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const res = await d2Api.grantConsent(actor, {
      caregiverName: String(fd.get("caregiverName") || ""),
      caregiverContact: String(fd.get("caregiverContact") || ""),
    });
    if (!res.ok) {
      setError(res.error || "Failed to grant caregiver consent.");
      return;
    }
    setMsg("Caregiver access granted for released records.");
    e.currentTarget.reset();
    await loadPortal();
  }

  if (error) {
    return (
      <div className="p-6">
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      </div>
    );
  }
  if (!data) return <p className="p-6 text-sm text-muted">Loading your patient portal…</p>;

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="rounded-xl border border-line bg-primary-soft/60 p-4">
        <h2 className="font-semibold">{data.patient?.name || "Patient Portal"}</h2>
        <p className="font-mono text-xs text-primary">
          {data.patient?.id} · {data.patient?.mrn || "MRN pending"} · {data.patient?.preferredLanguage || "English"}
        </p>
      </div>
      {msg && <div role="status" className="rounded-lg bg-primary-soft px-3 py-2 text-xs text-primary">{msg}</div>}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-line p-4">
          <h3 className="mb-2 font-semibold">Released Diagnostic Reports</h3>
          <p className="mb-3 text-xs text-muted">Only clinician-released reports appear here (unverified or held D4 results remain hidden).</p>
          {data.releasedReports?.length ? (
            data.releasedReports.map((r: any) => (
              <div key={r.id} className="mb-2 rounded-lg border border-line p-2.5 text-xs">
                <div className="flex justify-between font-medium"><span>{r.test_name}</span><Badge value="Released" /></div>
                <p className="mt-1 text-muted">{r.result_summary || "Report released by clinician."}</p>
              </div>
            ))
          ) : (
            <p className="text-xs text-muted">No released diagnostic reports yet.</p>
          )}
        </section>

        <section className="rounded-xl border border-line p-4">
          <h3 className="mb-2 font-semibold">Caregiver Consent Access</h3>
          <form onSubmit={(e) => void addCaregiver(e)} className="mb-3 grid gap-2 sm:grid-cols-3">
            <input name="caregiverName" required placeholder="Caregiver name" className="mini" />
            <input name="caregiverContact" required placeholder="Phone / Email" className="mini" />
            <button type="submit" className="btn action !min-h-8 !text-xs">Grant consent</button>
          </form>
          {data.consents?.map((c: any) => (
            <div key={c.id} className="flex justify-between border-t border-line py-2 text-xs">
              <span>{c.caregiver_name} ({c.caregiver_contact})</span>
              <Badge value={c.status} />
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
