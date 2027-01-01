import { useState, type FormEvent } from "react";
import { createLiveDepartment, createLiveStaff } from "../api/platform";

const STAFF_ROLES = [
  "Admin",
  "Reception",
  "Doctor",
  "Surgeon",
  "Anesthesiologist",
  "Nurse",
  "Lab",
  "Pharmacy",
  "Cashier",
  "Finance",
  "Insurance",
  "Dietitian",
  "Kitchen",
  "Housekeeping",
  "Laundry",
  "Maintenance",
  "Security",
  "Logistics",
];

export function LiveOnboardingPanel({
  mode,
  onCreated,
}: {
  mode: "staff" | "department";
  onCreated?: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Staff fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("Doctor");
  const [specialty, setSpecialty] = useState("General Medicine");

  // Department fields
  const [deptName, setDeptName] = useState("");
  const [categoryName, setCategoryName] = useState("Speciality");
  const [workflow, setWorkflow] = useState("Standard clinical workflow");

  async function submitStaff(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await createLiveStaff({
        name,
        email,
        password,
        role,
        branchId: "BRN-001",
        specialty: ["Doctor", "Surgeon", "Anesthesiologist"].includes(role) ? specialty : undefined,
      });
      const msg = `Created ${created.role} login ${created.email} (${created.userId})${
        created.doctorId ? ` · Doctor ID ${created.doctorId}` : ""
      }. Ready for live sign-in.`;
      setFeedback({ kind: "ok", text: msg });
      setName("");
      setEmail("");
      setPassword("");
      onCreated?.(msg);
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Failed to create staff." });
    } finally {
      setBusy(false);
    }
  }

  async function submitDepartment(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await createLiveDepartment({ name: deptName, categoryName, workflow });
      const msg = `Added department ${created.code} · ${created.name} to Neon Postgres.`;
      setFeedback({ kind: "ok", text: msg });
      setDeptName("");
      onCreated?.(msg);
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Failed to add department.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 rounded-xl border border-line bg-primary-soft/35 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            {mode === "staff"
              ? "Add Live Staff / Doctor Account (DB-Backed)"
              : "Add New Department (DB-Backed)"}
          </h3>
          <p className="text-xs text-muted">
            {mode === "staff"
              ? "Persists directly into Neon Postgres (scrypt password) so the new candidate can log in immediately."
              : "Saves a new department directly into the live 195+ department directory."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setFeedback(null);
          }}
          className="min-h-9 rounded-lg bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover"
        >
          {open ? "Close" : mode === "staff" ? "+ Add live staff / doctor" : "+ Add department"}
        </button>
      </div>

      {open && mode === "staff" && (
        <form onSubmit={submitStaff} className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <input
            required
            placeholder="Full name (e.g. Dr. Priya Nair)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
          />
          <input
            required
            type="email"
            placeholder="Work email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
          />
          <input
            required
            minLength={8}
            type="password"
            placeholder="Temp password (min 8 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
          >
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          {["Doctor", "Surgeon", "Anesthesiologist"].includes(role) && (
            <input
              placeholder="Specialty (e.g. Cardiology)"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-lg bg-forest-deep px-4 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60"
          >
            {busy ? "Saving…" : "Create live login"}
          </button>
        </form>
      )}

      {open && mode === "department" && (
        <form onSubmit={submitDepartment} className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <input
            required
            placeholder="Department name"
            value={deptName}
            onChange={(e) => setDeptName(e.target.value)}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
          />
          <input
            required
            placeholder="Category (e.g. Speciality)"
            value={categoryName}
            onChange={(e) => setCategoryName(e.target.value)}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
          />
          <input
            placeholder="Workflow summary"
            value={workflow}
            onChange={(e) => setWorkflow(e.target.value)}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-lg bg-forest-deep px-4 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60"
          >
            {busy ? "Saving…" : "Save department"}
          </button>
        </form>
      )}

      {feedback && (
        <p
          role="status"
          className={`mt-2.5 rounded-lg px-3 py-2 text-xs font-medium ${
            feedback.kind === "ok"
              ? "bg-primary-soft text-primary"
              : "bg-[#faeae9] text-[#b33d37]"
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
