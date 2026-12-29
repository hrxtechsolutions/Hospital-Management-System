import { dateAt, due, type Action, type Area, type Entry, type Store } from "./hospital-demo";
import { workPatterns } from "./schedule";
import { demoEmail, demoRoles, type Role } from "./demo-auth";

type Option = { value: string; label: string };
type Field = {
  key: string;
  label: string;
  type?: string;
  options?: Option[];
  optional?: boolean;
  initial?: string;
  min?: string;
  max?: string;
  step?: string;
};
const options = (list: string[]) => list.map((value) => ({ value, label: value }));
const from = (list: Entry[]) =>
  list.map((row) => ({ value: row.id, label: `${row.name} · ${row.data.batch || row.id}` }));
const field = (key: string, label: string, type = "text", extra: Partial<Field> = {}): Field => ({
  key,
  label,
  type,
  ...extra,
});
export const actions: Record<Action, string> = {
  refund: "Issue refund",
  noShow: "Mark no-show",
  reviewLab: "Enter results",
  editUser: "Edit staff profile",
  editPatient: "Edit patient",
  editDoctor: "Edit doctor",
  reschedule: "Reschedule visit",
  complete: "Complete visit",
  user: "Add staff user",
  userStatus: "Change account status",
  patient: "Register patient",
  doctor: "Add doctor",
  schedule: "Edit schedule",
  appointment: "Book appointment",
  cancel: "Cancel appointment",
  consultation: "New consultation",
  vitals: "Record vitals",
  labOrder: "Create lab order",
  result: "Publish result",
  stock: "Add stock batch",
  restock: "Add units",
  dispense: "Dispense order",
  admit: "Admit patient",
  transfer: "Transfer bed",
  discharge: "Discharge patient",
  bill: "Create bill",
  payment: "Record payment",
};
export const mainAction: Partial<Record<Area, Action>> = {
  Users: "user",
  Patients: "patient",
  Doctors: "doctor",
  Appointments: "appointment",
  Consultations: "consultation",
  Nursing: "vitals",
  Lab: "labOrder",
  Pharmacy: "stock",
  Admissions: "admit",
  Billing: "bill",
};
export const success: Record<Action, string> = {
  refund: "Refund recorded. Balance adjusted.",
  noShow: "No-show recorded.",
  reviewLab: "Result sent for verification.",
  editUser: "Staff profile updated.",
  editPatient: "Patient updated.",
  editDoctor: "Doctor updated.",
  reschedule: "Visit rescheduled.",
  complete: "Visit completed.",
  user: "Staff user added to the demo directory.",
  userStatus: "Account status updated.",
  patient: "Patient registered.",
  doctor: "Doctor profile added.",
  schedule: "Schedule updated.",
  appointment: "Appointment booked.",
  cancel: "Appointment cancelled.",
  consultation: "Consultation saved. Any lab or dispensing orders are now in their queues.",
  vitals: "Vitals recorded.",
  labOrder: "Lab order added to the queue.",
  result: "Result published.",
  stock: "Stock batch added.",
  restock: "Stock quantity updated.",
  dispense: "Order dispensed and stock updated.",
  admit: "Patient admitted.",
  transfer: "Patient transferred.",
  discharge: "Patient discharged and bed released.",
  bill: "Bill created.",
  payment: "Payment recorded and receipt created.",
};
export function rowActions(area: Area, row: Entry): Action[] {
  switch (area) {
    case "Patients":
      return ["editPatient"];
    case "Users":
      return row.data.email === demoEmail("Admin")
        ? []
        : demoRoles.some((role) => demoEmail(role) === row.data.email)
          ? ["userStatus"]
          : ["editUser", "userStatus"];
    case "Doctors":
      return ["schedule", "editDoctor"];
    case "Appointments":
      return row.data.status === "Confirmed" ? ["reschedule", "complete", "noShow", "cancel"] : [];
    case "Lab":
      return row.data.status === "Pending"
        ? ["reviewLab"]
        : row.data.status === "In review"
          ? ["result"]
          : [];
    case "Pharmacy":
      return row.data.kind === "Stock"
        ? ["restock"]
        : row.data.status === "Pending"
          ? ["dispense"]
          : [];
    case "Admissions":
      return row.data.status === "Occupied" ? ["transfer", "discharge"] : [];
    case "Billing":
      return row.data.kind === "Bill" && due(row) > 0
        ? ["payment"]
        : row.data.kind === "Receipt" && +row.data.amount > Number(row.data.refunded || 0)
          ? ["refund"]
          : [];
    default:
      return [];
  }
}

export function fieldsFor(action: Action, db: Store, role: Role, row?: Entry): Field[] {
  const patient = field("patient", "Patient", "select", { options: from(db.Patients) });
  const bed = field("bed", "Available bed", "select", {
    options: from(db.Admissions.filter((item) => item.data.status === "Available")),
  });
  const name = field("name", "Full name");
  const email = field("email", "Email address", "email");
  const amount = field("amount", "Amount (₹)", "number", { min: "0.01", step: "0.01" });
  const schedule = [
    field("days", "Working days", "select", {
      options: options(workPatterns),
      initial: row?.data.days ?? "Monday–Friday",
    }),
    field("start", "Start time", "time", { initial: row?.data.start ?? "09:00" }),
    field("end", "End time", "time", { initial: row?.data.end ?? "17:00" }),
  ];
  const quantity = field("quantity", "Units", "number", { min: "1", step: "1" });
  switch (action) {
    case "editDoctor":
      return [
        { ...name, initial: row?.name },
        field("specialty", "Specialty", "text", { initial: row?.data.specialty }),
      ];
    case "editPatient":
    case "editUser":
      return fieldsFor(action === "editUser" ? "user" : "patient", db, role).map((f) => ({
        ...f,
        initial: f.key === "name" ? row?.name : row?.data[f.key],
      }));
    case "user":
      return [
        name,
        email,
        field("role", "Workspace role", "select", {
          options: options(demoRoles.filter((item) => item !== "Patient")),
        }),
      ];
    case "patient":
      return [
        name,
        field("dob", "Date of birth", "date", { max: dateAt() }),
        field("blood", "Blood group", "select", {
          options: options(["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"]),
          optional: true,
        }),
        { ...email, optional: true },
        field("phone", "Phone number", "tel", { optional: true }),
        field("address", "Home address", "text", { optional: true }),
        field("emergency", "Emergency contact", "text", { optional: true }),
        field("insurance", "Insurance provider", "text", { optional: true }),
        field("allergies", "Known allergies", "text", { optional: true }),
        field("conditions", "Existing conditions", "textarea", { optional: true }),
      ];
    case "doctor":
      return [name, field("specialty", "Specialty"), ...schedule];
    case "schedule":
      return schedule;
    case "appointment":
      return [field("reason", "Visit reason", "text", { optional: true })];
    case "consultation":
      return [
        patient,
        field("subjective", "Subjective · patient concerns", "textarea", { optional: true }),
        field("objective", "Objective · findings", "textarea", { optional: true }),
        field("diagnosis", "Assessment · diagnosis", "textarea"),
        field("plan", "Plan", "textarea", { optional: true }),
        field("followup", "Follow-up date", "date", { min: dateAt(), optional: true }),
        field("notes", "Visit notes", "textarea", { optional: true }),
        field("stock", "Prescription item", "select", {
          optional: true,
          options: from(
            db.Pharmacy.filter(
              (item) => item.data.kind === "Stock" && item.data.expiry >= dateAt(),
            ),
          ),
        }),
        { ...quantity, initial: "1", optional: true },
        field("lab", "Lab test to order", "text", { optional: true }),
      ];
    case "vitals":
      return [
        patient,
        field("pressure", "Blood pressure (e.g. 120/80)"),
        field("pulse", "Pulse (bpm)", "number", { min: "1", max: "350" }),
        field("temperature", "Temperature (°C)", "number", { min: "20", max: "50", step: "0.1" }),
        field("oxygen", "Oxygen saturation (%)", "number", { min: "1", max: "100" }),
      ];
    case "labOrder":
      return [patient, field("name", "Test name")];
    case "reviewLab":
      return [
        field("result", "Result notes", "textarea"),
        field("reference", "Reference range", "text", { optional: true }),
        field("flag", "Flag", "select", { options: options(["Not flagged", "Review required"]) }),
      ];
    case "result":
      return [
        field("result", "Verify report before publishing", "textarea", {
          initial: row?.data.result,
        }),
      ];
    case "discharge":
      return [field("summary", "Discharge summary", "textarea")];
    case "refund":
      return [
        {
          ...amount,
          max: row
            ? ((+row.data.amount - Number(row.data.refunded || 0)) / 100).toFixed(2)
            : undefined,
        },
        field("reason", "Refund reason", "textarea"),
      ];
    case "stock":
      return [
        field("name", "Item name"),
        field("batch", "Batch code"),
        { ...quantity, min: "0" },
        field("expiry", "Expiry date", "date"),
      ];
    case "restock":
      return [quantity];
    case "admit":
      return [
        {
          ...patient,
          options: from(
            db.Patients.filter(
              (p) =>
                !db.Admissions.some((r) => r.data.status === "Occupied" && r.data.patient === p.id),
            ),
          ),
        },
        bed,
      ];
    case "transfer":
      return [bed];
    case "bill":
      return [patient];
    case "payment":
      return [
        { ...amount, max: row ? (due(row) / 100).toFixed(2) : undefined },
        field("method", "Payment method", "select", { options: options(["Cash", "Card", "UPI"]) }),
      ];
    default:
      return [];
  }
}
