import { useState, type FormEvent } from "react";
import { Brand, Icon } from "./ui";
import { demoEmail, demoPassword, demoRoles, signIn, type Role } from "./demo-auth";
import type { Entry } from "./hospital-demo";

export const locationsByRole: Record<Role, readonly string[]> = {
  Admin: [
    "OPD-1",
    "OPD-2",
    "Emergency",
    "General Ward",
    "Pediatric Ward",
    "Registration Desk",
  ],
  Reception: ["Registration Desk", "OPD-1", "OPD-2"],
  Doctor: ["OPD-1", "OPD-2", "Emergency", "General Ward", "Pediatric Ward"],
  Nurse: ["General Ward", "Pediatric Ward", "Emergency", "OPD-1"],
  Lab: ["Central Laboratory", "Diagnostic Sample Desk"],
  Pharmacy: ["OPD Pharmacy", "IPD Pharmacy", "Emergency Pharmacy"],
  Cashier: ["Billing Desk", "Registration Desk"],
  Patient: ["Patient Portal"],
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
  const [showDemo, setShowDemo] = useState(false);

  // Step 2 state (shown only after valid email + password confirmation)
  const [verified, setVerified] = useState<{ role: Role; email: string } | null>(null);
  const [location, setLocation] = useState<string>("OPD-1");

  const locked = (attempts[email.trim().toLowerCase()] ?? 0) >= 5;

  function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const result = signIn(cleanEmail, password, attempts, users);
    if (!result.ok) {
      setAttempts(result.attempts);
      setError(result.message);
      return;
    }

    setAttempts({ ...attempts, [cleanEmail]: 0 });
    const roleLocations = locationsByRole[result.role];

    // If only one location applies (e.g. Patient), proceed directly
    if (roleLocations.length === 1) {
      return onEnter(result.role, cleanEmail, roleLocations[0]);
    }

    setLocation(roleLocations[0]);
    setVerified({ role: result.role, email: cleanEmail });
    setError("");
  }

  function submitLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verified) return;
    onEnter(verified.role, verified.email, location);
  }

  function fillDemo(role: Role) {
    setEmail(demoEmail(role));
    setPassword(demoPassword);
    setVisible(false);
    setError("");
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
            {!verified ? (
              <>
                <div className="flex items-center justify-between bg-forest-deep px-5 py-3.5 text-white">
                  <h1 className="text-base font-semibold tracking-tight">CarePoint Login</h1>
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
                      {error || "This demo account is locked for this page session."}
                    </p>
                  )}

                  <div className="grid sm:grid-cols-[110px_1fr] sm:gap-3">
                    <span className="hidden sm:block" />
                    <button
                      type="submit"
                      disabled={locked}
                      className="flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-[#5e6e67]"
                    >
                      Login
                    </button>
                  </div>

                  <div className="border-t border-line pt-3">
                    <button
                      type="button"
                      onClick={() => setShowDemo((open) => !open)}
                      className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-primary-soft"
                    >
                      {showDemo ? "Hide demo accounts" : "Fill demo credentials"}
                      <Icon name="down" size={14} />
                    </button>

                    {showDemo && (
                      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                        {demoRoles.map((role) => (
                          <button
                            type="button"
                            key={role}
                            onClick={() => fillDemo(role)}
                            className="rounded-lg border border-line px-2.5 py-2 text-xs font-semibold text-ink hover:border-primary hover:bg-primary-soft hover:text-primary"
                          >
                            {role}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </form>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between bg-forest-deep px-5 py-3.5 text-white">
                  <h1 className="text-base font-semibold tracking-tight">Select login location</h1>
                  <span className="text-xs text-[#e5efe8]">Step 2 of 2</span>
                </div>

                <form onSubmit={submitLocation} className="grid gap-5 p-6 sm:p-7">
                  <p className="rounded-lg bg-primary-soft px-3.5 py-2.5 text-xs text-primary">
                    Signed in as <strong>{verified.role}</strong> ({verified.email}). Choose your
                    assigned location to continue.
                  </p>

                  <div className="grid items-center gap-1.5 sm:grid-cols-[110px_1fr] sm:gap-3">
                    <label
                      htmlFor="location"
                      className="text-sm font-semibold text-ink sm:text-right"
                    >
                      Location <span className="text-[#b33d37]">*</span>
                    </label>
                    <select
                      id="location"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="h-11 w-full rounded-lg border border-line bg-canvas/50 px-3 text-sm text-ink outline-none focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20"
                    >
                      {allowedLocations.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-[110px_1fr] sm:gap-3">
                    <span className="hidden sm:block" />
                    <div className="grid gap-2">
                      <button
                        type="submit"
                        className="flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
                      >
                        Continue
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVerified(null);
                          setPassword("");
                          setError("");
                        }}
                        className="min-h-10 rounded-lg text-xs font-semibold text-muted hover:bg-canvas hover:text-ink"
                      >
                        ← Use a different account
                      </button>
                    </div>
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
        <span>CarePoint Help</span>
      </footer>
    </main>
  );
}
