import { useState, type FormEvent } from "react";
import { Brand, Icon } from "./ui";
import type { Role } from "./demo-auth";
import type { Entry } from "./hospital-demo";

import { LOCATIONS_BY_ROLE } from "./contracts/access";

export const locationsByRole: Record<Role, readonly string[]> = {
  SuperAdmin: ["Administration Office", "HR Office"],
  Admin: LOCATIONS_BY_ROLE.Admin ?? ["Administration Office"],
  Reception: LOCATIONS_BY_ROLE.Reception ?? ["Registration Desk"],
  Doctor: LOCATIONS_BY_ROLE.Doctor ?? ["OPD-1"],
  Nurse: LOCATIONS_BY_ROLE.Nurse ?? ["General Ward"],
  Lab: LOCATIONS_BY_ROLE.Lab ?? ["Central Laboratory"],
  Pharmacy: LOCATIONS_BY_ROLE.Pharmacy ?? ["OPD Pharmacy"],
  Cashier: LOCATIONS_BY_ROLE.Cashier ?? ["Billing Desk"],
  Patient: LOCATIONS_BY_ROLE.Patient ?? ["Patient Portal"],
  Finance: ["Finance Office", "Accounts & Audit Desk"],
  Insurance: ["Insurance Desk", "TPA & Claims Counter"],
  Dietitian: ["Clinical Nutrition Office", "Inpatient Dietetics Desk"],
  Kitchen: ["Hospital Canteen", "Central Kitchen"],
  Housekeeping: ["Housekeeping Control Room", "Ward Sanitation Desk"],
  Laundry: ["Central Laundry Unit", "Linen Distribution Desk"],
  Maintenance: ["Engineering & Maintenance", "Biomedical Workshop"],
  Security: ["Main Security Gate", "Security Control Room"],
  Logistics: ["Central Store", "Transport & Ambulance Desk"],
  HR: ["HR Office"],
};

export type LocationName = string;

export default function Login({
  onEnter,
  onBack,
  attempts,
  setAttempts,
  users,
}: {
  users: Entry[];
  onEnter: (role: Role, email: string, location: LocationName) => void;
  onBack?: () => void;
  attempts: Record<string, number>;
  setAttempts: (value: Record<string, number>) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");

  // Step 2 state (shown only after real-time server verification)
  const [verified, setVerified] = useState<{
    role: Role;
    email: string;
    availableRoles: Role[];
  } | null>(null);
  const [mfaChallenge, setMfaChallenge] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [location, setLocation] = useState<string>("Administration Office");
  const [locationQuery, setLocationQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const locked = (attempts[email.trim().toLowerCase()] ?? 0) >= 5;

  function extractErrorMessage(data: unknown, fallback: string): string {
    if (data && typeof data === "object") {
      const err = (data as { error?: unknown }).error;
      if (typeof err === "string" && err.trim()) return err;
      if (err && typeof err === "object") {
        const msg = (err as { message?: unknown }).message;
        if (typeof msg === "string" && msg.trim()) return msg;
      }
    }
    return fallback;
  }

  function finishLoginSuccess(serverRole: Role, cleanEmail: string, rolesList?: string[]) {
    setAttempts({ ...attempts, [cleanEmail]: 0 });
    setMfaChallenge(null);
    setMfaCode("");
    const availableRoles = (
      Array.isArray(rolesList) && rolesList.length > 0 ? rolesList : [serverRole]
    ) as Role[];
    const roleLocations = locationsByRole[serverRole] ?? ["Administration Office"];

    if (roleLocations.length === 1 && availableRoles.length <= 1) {
      return onEnter(serverRole, cleanEmail, roleLocations[0]);
    }

    setLocation(roleLocations[0]);
    setLocationQuery("");
    setVerified({ role: serverRole, email: cleanEmail, availableRoles });
    setError("");
  }

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError("Email and password are required.");
      return;
    }
    if (locked) {
      setError("Too many failed attempts. Account temporarily locked for this session.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data?.ok) {
        if (response.status === 401) {
          setAttempts({ ...attempts, [cleanEmail]: (attempts[cleanEmail] ?? 0) + 1 });
        }
        setError(extractErrorMessage(data, "Invalid email or password."));
        return;
      }

      if (data.mfaRequired && data.mfaChallenge) {
        setMfaChallenge(String(data.mfaChallenge));
        setMfaCode("");
        setError("");
        return;
      }

      finishLoginSuccess(data.role as Role, cleanEmail, data.availableRoles);
    } catch {
      setError("Cannot reach login server. Please make sure the API server is running.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mfaChallenge || !mfaCode.trim()) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ mfaChallenge, code: mfaCode.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok || !data?.role) {
        setError(extractErrorMessage(data, "Invalid MFA code."));
        return;
      }
      finishLoginSuccess(data.role as Role, email.trim().toLowerCase(), data.availableRoles);
    } catch {
      setError("Cannot reach verification server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleSwitch(nextRole: Role) {
    if (!verified || nextRole === verified.role) return;
    try {
      const response = await fetch("/api/auth/active-role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) {
        setError(extractErrorMessage(data, "Unable to switch role."));
        return;
      }
      const nextLocs = locationsByRole[nextRole] ?? ["Administration Office"];
      setLocation(nextLocs[0]);
      setLocationQuery("");
      setVerified({ ...verified, role: nextRole });
      setError("");
    } catch {
      setError("Cannot switch role right now.");
    }
  }

  function submitLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verified) return;
    onEnter(verified.role, verified.email, location);
  }

  const allowedLocations = verified ? locationsByRole[verified.role] : [];

  return (
    <main className="grid min-h-dvh grid-rows-[1fr_auto] bg-canvas px-4 py-8">
      <div className="grid place-items-center">
        <div className="w-full max-w-[440px]">
          <div className="mb-7 flex flex-col items-center gap-3">
            <Brand />
          </div>

          <section className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_6px_24px_rgba(37,42,38,0.08)]">
            {mfaChallenge ? (
              <>
                <div className="flex items-center justify-between bg-forest-deep px-5 py-3.5 text-white">
                  <h1 className="text-base font-semibold tracking-tight">Two-factor verification</h1>
                  <span className="text-xs text-[#e5efe8]">MFA</span>
                </div>

                <form onSubmit={submitMfa} className="grid gap-4 p-6 sm:p-7">
                  <p className="rounded-lg bg-primary-soft px-3.5 py-2.5 text-xs text-primary">
                    Enter the 6-digit code from your authenticator app (or a backup code) for{" "}
                    <strong>{email}</strong>.
                  </p>

                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    placeholder="123456"
                    value={mfaCode}
                    onChange={(e) => {
                      setMfaCode(e.target.value);
                      setError("");
                    }}
                    className="h-11 w-full rounded-lg border border-line bg-canvas/50 px-3 text-center font-mono text-lg tracking-widest text-ink outline-none focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20"
                  />

                  {error && (
                    <p role="alert" className="rounded-lg bg-[#faeae9] px-3 py-2 text-sm text-[#b33d37]">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-[#5e6e67]"
                  >
                    {submitting ? "Verifying…" : "Verify & Continue"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMfaChallenge(null);
                      setMfaCode("");
                      setError("");
                    }}
                    className="min-h-10 rounded-lg text-xs font-semibold text-muted hover:bg-canvas hover:text-ink"
                  >
                    ← Back to Login
                  </button>
                </form>
              </>
            ) : !verified ? (
              <>
                <div className="flex items-center justify-between bg-forest-deep px-5 py-3.5 text-white">
                  <h1 className="text-base font-semibold tracking-tight">niramio Login</h1>
                  <span className="text-xs text-[#e5efe8]">Step 1 of 2</span>
                </div>

                <form onSubmit={submitCredentials} className="grid gap-4 p-6 sm:p-7">
                  <div className="grid items-center gap-1.5 sm:grid-cols-[110px_1fr] sm:gap-3">
                    <label htmlFor="email" className="text-sm font-semibold text-ink sm:text-right">
                      Email <span className="text-[#b33d37]">*</span>
                    </label>
                    <input
                      id="email"
                      type="email"
                      autoComplete="username"
                      required
                      maxLength={254}
                      placeholder="you@carepoint.example"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError("");
                      }}
                      className="h-11 w-full rounded-lg border border-line bg-canvas/50 px-3 text-sm text-ink outline-none focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div className="grid items-center gap-1.5 sm:grid-cols-[110px_1fr] sm:gap-3">
                    <label
                      htmlFor="password"
                      className="text-sm font-semibold text-ink sm:text-right"
                    >
                      Password <span className="text-[#b33d37]">*</span>
                    </label>
                    <div className="flex h-11 w-full items-center overflow-hidden rounded-lg border border-line bg-canvas/50 pr-1 focus-within:border-primary focus-within:bg-white focus-within:ring-2 focus-within:ring-primary/20">
                      <input
                        id="password"
                        type={visible ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        maxLength={128}
                        placeholder="Enter password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setError("");
                        }}
                        className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-ink outline-none!"
                      />
                      <button
                        type="button"
                        onClick={() => setVisible(!visible)}
                        aria-label={visible ? "Hide password" : "Show password"}
                        className="grid size-9 place-items-center rounded text-muted hover:bg-primary-soft hover:text-primary"
                      >
                        <Icon name={visible ? "hidden" : "eye"} size={16} />
                      </button>
                    </div>
                  </div>

                  {(error || locked) && (
                    <p
                      role="alert"
                      className="rounded-lg bg-[#faeae9] px-3 py-2 text-sm text-[#b33d37]"
                    >
                      {error || "This account is locked for this page session."}
                    </p>
                  )}

                  <div className="grid sm:grid-cols-[110px_1fr] sm:gap-3">
                    <span className="hidden sm:block" />
                    <button
                      type="submit"
                      disabled={locked || submitting}
                      className="flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-[#5e6e67]"
                    >
                      {submitting ? "Signing in…" : "Login"}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between bg-forest-deep px-5 py-3.5 text-white">
                  <h1 className="text-base font-semibold tracking-tight">Select login location</h1>
                  <span className="text-xs text-[#e5efe8]">Step 2 of 2</span>
                </div>

                <form onSubmit={submitLocation} className="grid gap-4 p-6 sm:p-7">
                  <p className="rounded-lg bg-primary-soft px-3.5 py-2.5 text-xs text-primary">
                    Signed in as <strong>{verified.role}</strong> ({verified.email}). Choose your
                    assigned location to continue.
                  </p>

                  {verified.availableRoles.length > 1 && (
                    <div className="grid gap-1">
                      <label htmlFor="active-role" className="text-xs font-semibold text-ink">
                        Active role
                      </label>
                      <select
                        id="active-role"
                        value={verified.role}
                        onChange={(e) => void handleRoleSwitch(e.target.value as Role)}
                        className="h-10 w-full rounded-lg border border-line bg-canvas/50 px-3 text-sm text-ink outline-none focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20"
                      >
                        {verified.availableRoles.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {error && (
                    <p role="alert" className="rounded-lg bg-[#faeae9] px-3 py-2 text-sm text-[#b33d37]">
                      {error}
                    </p>
                  )}

                  {allowedLocations.length > 6 && (
                    <div className="flex h-10 items-center gap-2 rounded-lg border border-line bg-canvas/50 px-3 focus-within:border-primary focus-within:bg-white focus-within:ring-2 focus-within:ring-primary/20">
                      <Icon name="search" size={15} />
                      <input
                        type="search"
                        value={locationQuery}
                        onChange={(e) => setLocationQuery(e.target.value)}
                        placeholder="Search location…"
                        aria-label="Search location"
                        className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-muted"
                      />
                    </div>
                  )}

                  <div
                    role="radiogroup"
                    aria-label="Login location"
                    className="grid max-h-[210px] gap-1.5 overflow-y-auto pr-1"
                  >
                    {allowedLocations
                      .filter((loc) =>
                        loc.toLowerCase().includes(locationQuery.trim().toLowerCase()),
                      )
                      .map((loc) => {
                        const selected = location === loc;
                        return (
                          <button
                            key={loc}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setLocation(loc)}
                            className={`flex min-h-10 w-full items-center justify-between rounded-lg border px-3.5 py-2 text-left text-sm transition-colors ${
                              selected
                                ? "border-primary bg-primary text-white font-semibold"
                                : "border-line bg-white text-ink hover:border-primary/50 hover:bg-primary-soft/50"
                            }`}
                          >
                            <span>{loc}</span>
                            {selected && <Icon name="shield" size={14} />}
                          </button>
                        );
                      })}
                    {allowedLocations.filter((loc) =>
                      loc.toLowerCase().includes(locationQuery.trim().toLowerCase()),
                    ).length === 0 && (
                      <p className="py-4 text-center text-xs text-muted">
                        No locations match &ldquo;{locationQuery}&rdquo;.
                      </p>
                    )}
                  </div>

                  <div className="grid gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
                    >
                      Continue to {location}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVerified(null);
                        setPassword("");
                        setLocationQuery("");
                        setError("");
                      }}
                      className="min-h-10 rounded-lg text-xs font-semibold text-muted hover:bg-canvas hover:text-ink"
                    >
                      ← Use a different account
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      </div>

      <footer className="mt-6 flex items-center justify-center gap-4 text-xs text-muted">
        {onBack && !verified && (
          <button
            type="button"
            onClick={onBack}
            className="font-semibold text-primary hover:underline"
          >
            ← Back to Home
          </button>
        )}
        <span>niramio Help</span>
      </footer>
    </main>
  );
}
