import { useState, type FormEvent } from "react";
import { Brand, Dialog, Icon } from "./ui";
import { demoEmail, demoRoles, demoPassword, signIn, type Role } from "./demo-auth";
import type { Entry } from "./hospital-demo";
const control =
  "flex h-[52px] w-full items-center gap-3 rounded-[9px] border border-[#dce3eb] bg-white px-3.5 text-muted shadow-[0_1px_2px_#14294107] focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20";
const primary =
  "flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[9px] bg-primary px-4 py-3 text-sm font-semibold text-white shadow-[0_2px_4px_#0f6cbd27] transition-colors hover:bg-[#0b589d] disabled:cursor-not-allowed disabled:bg-[#526b83]";

export default function Login({
  onEnter,
  attempts,
  setAttempts,
  users,
}: {
  users: Entry[];
  onEnter: (role: Role, email: string) => void;
  attempts: Record<string, number>;
  setAttempts: (value: Record<string, number>) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"demo" | "help" | "password" | null>(null);

  const [imageFailed, setImageFailed] = useState(false);
  const locked = (attempts[email.trim().toLowerCase()] ?? 0) >= 5;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = signIn(email, password, attempts, users);
    if (result.ok) {
      setAttempts({ ...attempts, [email.trim().toLowerCase()]: 0 });
      return onEnter(result.role, email.trim().toLowerCase());
    }
    setAttempts(result.attempts);
    setError(result.message);
  }

  function enterPreview(role: Role) {
    setEmail(demoEmail(role));
    setVisible(false);
    setPassword(demoPassword);
    setError("");
    setDialog(null);
  }

  return (
    <main className="grid min-h-dvh bg-white lg:grid-cols-[49%_51%]">
      <section className="flex min-h-dvh min-w-0 flex-col px-6 sm:px-10 lg:px-12 xl:px-[5vw]">
        <header className="flex items-center pt-7 sm:pt-9 lg:pt-[42px]">
          <Brand />
        </header>
        <div className="flex flex-1 items-center justify-center py-12 lg:py-8">
          <div className="w-full max-w-[412px]">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-[#eaf4fc] px-3 py-1.5 text-xs font-semibold tracking-[.075em] text-[#105e9e] uppercase">
              <span className="size-1.5 rounded-full bg-primary" /> Workspace sign-in
            </div>
            <h1 className="text-[36px] leading-[1.08] font-bold tracking-[-.055em] text-ink sm:text-[40px]">
              Welcome back
            </h1>
            <p className="mt-3 text-[15px] leading-6 text-muted">
              Sign in to your CarePoint workspace.
            </p>
            <form onSubmit={submit} className="mt-8">
              <label htmlFor="email" className="mb-2 block text-sm font-semibold text-ink">
                Email address
              </label>
              <div className={control}>
                <Icon name="mail" size={18} />
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  required
                  maxLength={254}
                  placeholder="you@hospital.org"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-muted"
                />
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <label htmlFor="password" className="text-sm font-semibold text-ink">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setDialog("password")}
                  className="min-h-11 rounded text-right text-sm font-semibold text-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className={`${control} pr-1`}>
                <Icon name="lock" size={18} />
                <input
                  id="password"
                  type={visible ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-muted"
                />
                <button
                  type="button"
                  onClick={() => setVisible(!visible)}
                  aria-label={visible ? "Hide password" : "Show password"}
                  className="grid size-11 place-items-center rounded-lg hover:bg-canvas"
                >
                  <Icon name={visible ? "hidden" : "eye"} size={18} />
                </button>
              </div>
              {(error || locked) && (
                <p
                  role="alert"
                  className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-[#B91C1C]"
                >
                  {error || "This demo account is locked for this page session."}
                </p>
              )}
              <button type="submit" disabled={locked} className={`${primary} mt-6`}>
                Sign in <Icon name="arrow" size={18} />
              </button>
            </form>
            <div className="my-[22px] flex items-center gap-3 text-sm text-muted">
              <span className="h-px flex-1 bg-line" /> Just exploring?{" "}
              <span className="h-px flex-1 bg-line" />
            </div>
            <button
              type="button"
              onClick={() => setDialog("demo")}
              className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[9px] border border-[#dce3eb] px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-canvas"
            >
              <Icon name="grid" size={16} /> Try a demo account <Icon name="external" size={15} />
            </button>
          </div>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line py-3 text-sm text-muted lg:mb-3">
          <span>© {new Date().getFullYear()} CarePoint</span>
          <button
            type="button"
            onClick={() => setDialog("help")}
            className="flex min-h-11 items-center gap-2 rounded font-medium text-[#43566d] hover:text-primary"
          >
            <Icon name="help" size={17} /> Need help?
          </button>
        </footer>
      </section>
      <aside
        aria-label="About CarePoint"
        className="relative isolate mx-4 mb-4 hidden lg:flex min-h-[510px] flex-col justify-between overflow-hidden rounded-[24px] bg-[#092541] p-8 text-white sm:p-11 lg:my-4 lg:ml-0 lg:mr-4 lg:min-h-[calc(100dvh-2rem)] xl:p-12"
      >
        {!imageFailed && (
          <img
            src={`${import.meta.env.BASE_URL}carepoint-corridor.png`}
            alt=""
            onError={() => setImageFailed(true)}
            className="absolute inset-0 -z-20 size-full object-cover object-[center_42%]"
          />
        )}
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(5,25,47,.30),transparent_29%,rgba(5,24,46,.14)_46%,rgba(6,26,48,.95)_88%,#081c34)]" />
        <div className="self-start rounded-full border border-white/35 bg-[#112c46]/60 backdrop-blur-md px-3.5 py-2 text-xs font-semibold tracking-[.1em] uppercase">
          <span className="mr-2 inline-block size-2 rounded-full bg-[#65e7ce]" /> Hospital
          operations
        </div>
        <div className="mt-40 max-w-[580px]">
          <div className="mb-5 h-1 w-10 rounded-full bg-[#60dac2]" />
          <h2 className="text-[clamp(2.35rem,3.15vw,3.55rem)] leading-[1.06] font-semibold tracking-[-.052em]">
            Better care starts
            <br />
            with a <span className="text-[#80e5d1]">connected team.</span>
          </h2>
          <p className="mt-4 max-w-[420px] text-[15px] leading-[1.7] text-[#e1ebf5]">
            One workspace for patients, clinicians, and hospital operations, from the first
            appointment to discharge.
          </p>
          <div className="mt-7 flex items-center gap-2.5 border-t border-white/25 pt-5 text-sm font-medium text-[#e1ebf5]">
            <Icon name="shield" size={19} /> 8 role-based workspaces
          </div>
        </div>
      </aside>
      {dialog === "demo" && (
        <Dialog title="Try a demo account" onClose={() => setDialog(null)}>
          <p className="text-sm leading-6 text-muted">
            Choose a role to fill the sign-in form with sample credentials. No data is saved.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            {demoRoles.map((role, i) => (
              <button
                type="button"
                key={role}
                onClick={() => enterPreview(role)}
                className="flex items-center gap-2 rounded-xl border border-line p-3 text-left text-sm font-semibold hover:border-primary hover:bg-sky-50"
              >
                <span className="text-primary">
                  <Icon
                    name={
                      (
                        [
                          "shield",
                          "calendar",
                          "doctor",
                          "pulse",
                          "flask",
                          "capsule",
                          "wallet",
                          "people",
                        ] as const
                      )[i]
                    }
                    size={18}
                  />
                </span>
                {role}
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs leading-5 text-muted">
            Admin includes all staff pages. Choose Patient to see the patient portal.
          </p>
        </Dialog>
      )}
      {dialog === "password" && (
        <Dialog title="Forgot your password?" onClose={() => setDialog(null)}>
          <p className="text-sm leading-6 text-muted">
            This prototype doesn’t send reset emails. Use a demo account to fill in sample
            credentials, or reload the page to clear a demo lockout.
          </p>
          <button type="button" className={`${primary} mt-5`} onClick={() => setDialog("demo")}>
            Choose a demo account
          </button>
        </Dialog>
      )}
      {dialog === "help" && (
        <Dialog title="Using the CarePoint demo" onClose={() => setDialog(null)}>
          <p className="text-sm leading-6 text-muted">
            Select a demo role, fill the sample credentials, and sign in to explore the workspace.
            Role access and the five-attempt lockout are simulated on this page. Don’t enter real
            credentials or patient information.
          </p>
          <button type="button" className={`${primary} mt-5`} onClick={() => setDialog("demo")}>
            Choose a demo account
          </button>
        </Dialog>
      )}
    </main>
  );
}
