import { useState, type FormEvent } from "react";
import { createLiveDepartment, createLiveStaff } from "../api/platform";

const ROLE_GROUPS: { label: string; roles: string[] }[] = [
  { label: "Administration", roles: ["Admin", "Reception"] },
  { label: "Clinical", roles: ["Doctor", "Surgeon", "Anesthesiologist", "Nurse", "Dietitian"] },
  { label: "Diagnostics & Pharmacy", roles: ["Lab", "Pharmacy"] },
  { label: "Finance", roles: ["Cashier", "Finance", "Insurance"] },
  {
    label: "Operations",
    roles: ["Kitchen", "Housekeeping", "Laundry", "Maintenance", "Security", "Logistics"],
  },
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
  const [roleQuery, setRoleQuery] = useState("");
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [specialty, setSpecialty] = useState("General Medicine");

  // Department fields
  const [deptName, setDeptName] = useState("");
  const [categoryName, setCategoryName] = useState("Speciality");
  const [workflow, setWorkflow] = useState("Standard clinical workflow");

  const filteredGroups = ROLE_GROUPS.map((g) => ({
    label: g.label,
    roles: g.roles.filter((r) => r.toLowerCase().includes(roleQuery.trim().toLowerCase())),
  })).filter((g) => g.roles.length > 0);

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
      setRoleMenuOpen(false);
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
            setRoleMenuOpen(false);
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

          {/* Compact searchable, grouped role picker (replaces overflowing native select) */}
          <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-line bg-white p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-muted">
                <span className="font-semibold text-ink">Role:</span>
                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-primary">
                  {role}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setRoleMenuOpen((v) => !v)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                {roleMenuOpen ? "Hide role list" : "Change role"}
              </button>
            </div>

            {roleMenuOpen && (
              <div className="mt-2.5 grid gap-2 border-t border-line pt-2.5">
                <input
                  type="search"
                  placeholder="Search role…"
                  value={roleQuery}
                  onChange={(e) => setRoleQuery(e.target.value)}
                  aria-label="Search role"
                  className="h-9 w-full rounded-lg border border-line bg-canvas/50 px-3 text-xs text-ink outline-none focus:border-primary focus:bg-white"
                />
                <div className="grid max-h-48 gap-2 overflow-y-auto pr-1">
                  {filteredGroups.map((group) => (
                    <div key={group.label}>
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                        {group.label}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {group.roles.map((r) => {
                          const active = role === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => {
                                setRole(r);
                                setRoleMenuOpen(false);
                                setRoleQuery("");
                              }}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                active
                                  ? "border-primary bg-primary text-white"
                                  : "border-line bg-canvas/40 text-ink hover:border-primary/60 hover:bg-primary-soft/60"
                              }`}
                            >
                              {r}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {filteredGroups.length === 0 && (
                    <p className="py-2 text-center text-xs text-muted">No roles match &ldquo;{roleQuery}&rdquo;.</p>
                  )}
                </div>
              </div>
            )}
          </div>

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
            className="h-10 rounded-lg bg-forest-deep px-4 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60 sm:col-span-2 lg:col-span-1"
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
