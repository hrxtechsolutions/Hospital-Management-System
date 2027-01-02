export const demoRoles = [
  "SuperAdmin",
  "Admin",
  "Reception",
  "Doctor",
  "Nurse",
  "Lab",
  "Pharmacy",
  "Cashier",
  "Patient",
  "Finance",
  "Insurance",
  "Dietitian",
  "Kitchen",
  "Housekeeping",
  "Laundry",
  "Maintenance",
  "Security",
  "Logistics",
  "HR",
] as const;
export type Role = (typeof demoRoles)[number];
export const demoPassword = "CarePointDemo!";
export const demoEmail = (role: Role) => `${role.toLowerCase()}@carepoint.example`;

export function signIn(
  email: string,
  password: string,
  attempts: Record<string, number>,
  users?: { data: Record<string, string> }[],
) {
  const key = email.trim().toLowerCase();
  const count = Object.hasOwn(attempts, key) ? attempts[key] : 0;
  const lockedMessage = "Too many failed attempts. Reload the page to reset this demo lockout.";
  if (count >= 5) return { ok: false, attempts, message: lockedMessage } as const;
  const user = users?.find((item) => item.data.email === key);
  if (user?.data.status === "Locked")
    return {
      ok: false,
      attempts,
      message: "Account locked. Ask the demo administrator to unlock it in Users.",
    } as const;
  const role =
    demoRoles.find((item) => item === user?.data.role) ??
    demoRoles.find((candidate) => demoEmail(candidate) === key);
  if (role && password === demoPassword) return { ok: true, role } as const;
  return {
    ok: false,
    attempts: { ...attempts, [key]: count + 1 },
    message:
      count === 4
        ? lockedMessage
        : `Email or password doesn’t match a demo account. ${4 - count} ${count === 3 ? "attempt" : "attempts"} left.`,
  } as const;
}
