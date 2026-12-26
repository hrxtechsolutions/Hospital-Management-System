import Analytics from "./Analytics";
import { lazy, Suspense } from "react";
const Desk = lazy(() => import("./Desk"));
const Calendar = lazy(() => import("./Views").then((m) => ({ default: m.Calendar })));
const WardBoard = lazy(() => import("./Views").then((m) => ({ default: m.WardBoard })));
import {
  updateDesk,
  canOpen,
  isDesk,
  deskNames,
  desks,
  seedOperations,
  seedWorkspace,
  type DeskName,
  type Operations,
} from "./operations";

import { useEffect, useState } from "react";
import { demoEmail, demoRoles, type Role } from "./demo-auth";
import {
  canAct,
  dateLabel,
  due,
  money,
  nameOf,
  pharmacyStatus,
  roles,
  dateAt,
  summary,
  visibleRows,
  type Action,
  type Area,
  type Entry,
  type Store,
} from "./hospital-demo";
import { actions, mainAction, rowActions, success } from "./hospital-forms";

import { Icon, Dialog, Badge, type IconName } from "./ui";
const Login = lazy(() => import("./Login"));
const primary = "btn action";
type Activity = { role: Role; event: string; time: string };
type Page = DeskName | "Settings" | "Activity" | "Overview" | Area | "Reports";
const pages: Record<
  Exclude<Page, DeskName>,
  { icon: IconName; description: string; noun: string }
> = {
  Settings: {
    icon: "settings",
    description: "Display and role preferences for this session.",
    noun: "Settings",
  },
  Activity: {
    icon: "history",
    description: "Sign-ins and record changes in this tab. Reloading clears the log.",
    noun: "Activity log",
  },
  Overview: {
    icon: "grid",
    description: "A live view of your sample hospital workspace.",
    noun: "Overview",
  },
  Users: {
    icon: "shield",
    description: "Manage staff profiles, workspace roles, and demo account status.",
    noun: "Staff directory",
  },
  Patients: {
    icon: "people",
    description: "Register patients and review their visit history.",
    noun: "Patient directory",
  },
  Doctors: {
    icon: "doctor",
    description: "Browse clinician profiles and manage working hours.",
    noun: "Medical staff",
  },
  Appointments: {
    icon: "calendar",
    description: "Book, review, and cancel visits without double booking.",
    noun: "Appointment schedule",
  },
  Consultations: {
    icon: "file",
    description: "Record assessments and send prescriptions or lab orders to the right team.",
    noun: "Consultation log",
  },
  Nursing: {
    icon: "pulse",
    description: "Record and review patient vital signs.",
    noun: "Vitals log",
  },
  Lab: {
    icon: "flask",
    description: "Track test orders and publish results to the patient portal.",
    noun: "Lab orders and results",
  },
  Pharmacy: {
    icon: "capsule",
    description: "Review stock, monitor expiry, and dispense prescriptions.",
    noun: "Pharmacy records",
  },
  Admissions: {
    icon: "bed",
    description: "Manage bed availability, patient transfers, and discharges.",
    noun: "Ward and bed management",
  },
  Billing: {
    icon: "wallet",
    description: "Create bills, record full or partial payments, and review receipts.",
    noun: "Billing records",
  },
  Reports: {
    icon: "chart",
    description: "Review revenue and bed occupancy across the demo workspace.",
    noun: "Operational summary",
  },
};
const deskIcons: Record<DeskName, IconName> = {
  "Visit queue": "clock",
  Waitlist: "history",
  Emergency: "cross",
  "Operating rooms": "building",
  Radiology: "pulse",
  "Blood bank": "drop",
  "Care plans": "file",
  Handover: "history",
  "Nursing tasks": "file",
  Referrals: "external",
  "Lab samples": "flask",
  Insurance: "shield",
  Suppliers: "building",
  Procurement: "box",
  "Staff shifts": "calendar",
  "Leave requests": "clock",
  Ambulance: "vehicle",
  Housekeeping: "bed",
  Documents: "file",
};
const navGroups: { label: string; items: Page[] }[] = [
  {
    label: "Workspace",
    items: ["Overview", "Appointments", "Visit queue", "Patients", "Doctors", "Waitlist"],
  },
  {
    label: "Clinical care",
    items: [
      "Consultations",
      "Nursing",
      "Admissions",
      "Lab",
      "Pharmacy",
      "Emergency",
      "Operating rooms",
      "Radiology",
      "Blood bank",
      "Care plans",
      "Nursing tasks",
      "Handover",
      "Referrals",
      "Lab samples",
      "Documents",
    ],
  },
  { label: "Finance", items: ["Billing", "Insurance", "Reports"] },
  {
    label: "Operations",
    items: [
      "Procurement",
      "Suppliers",
      "Ambulance",
      "Housekeeping",
      "Staff shifts",
      "Leave requests",
    ],
  },
  { label: "Administration", items: ["Users", "Activity", "Settings"] },
];
const pageIcon = (item: Page) => (isDesk(item) ? deskIcons[item] : pages[item].icon);
const segments: Partial<Record<Area, string[]>> = {
  Pharmacy: ["Stock", "Order"],
  Admissions: ["Bed", "History"],
  Billing: ["Bill", "Receipt"],
};
const segmentLabels: Record<string, string> = {
  Stock: "Inventory",
  Order: "Dispensing",
  Bed: "Bed board",
  History: "Admission history",
  Bill: "Invoices",
  Receipt: "Receipts",
};
const patientLabels: Partial<Record<Page, string>> = {
  Overview: "Patient portal",
  Appointments: "My appointments",
  Lab: "My lab reports",
  Billing: "My bills",
};
const secondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold text-ink hover:bg-canvas";
const inputClass =
  "min-h-11 w-full rounded-lg border border-[#dce3eb] bg-white px-3 py-2 text-sm text-ink";
const panel = "rounded-xl border border-line bg-white shadow-[0_1px_2px_#14294108]";

function describe(db: Store, area: Area, row: Entry): [string, string][] {
  const d = row.data;
  const person = nameOf(db, "Patients", d.patient);
  const date = d.date ? dateLabel(d.date) : "";
  switch (area) {
    case "Users":
      return [
        ["Role", d.role],
        ["Email", d.email],
      ];
    case "Patients":
      return [
        ["Email", d.email],
        ["Phone", d.phone],
        ["Date of birth", dateLabel(d.dob)],
        ["Blood group", d.blood],
        ["Allergies", d.allergies],
        ["Conditions", d.conditions],
        ["Emergency contact", d.emergency],
        ["Insurance", d.insurance],
        ["Address", d.address],
      ];
    case "Doctors":
      return [
        ["Specialty", d.specialty],
        ["Working days", d.days],
        ["Hours", `${d.start}–${d.end}`],
      ];
    case "Appointments":
      return [
        ["Patient", person],
        ["Visit", `${date} · ${d.time}`],
        ["Doctor", nameOf(db, "Doctors", d.doctor)],
      ];
    case "Consultations":
      return [
        ["Patient", person],
        ["Diagnosis", d.diagnosis],
        ["Visit date", date],
        ["Subjective", d.subjective],
        ["Objective", d.objective],
        ["Plan", d.plan],
        ["Follow-up", d.followup],
        ["Notes", d.notes],
        ["Prescription", d.prescription],
        ["Lab order", d.lab],
      ];
    case "Nursing":
      return [
        ["Patient", person],
        ["Blood pressure", `${d.pressure} mmHg`],
        ["Recorded", date],
        ["Pulse", `${d.pulse} bpm`],
        ["Temperature", `${d.temperature} °C`],
        ["Oxygen saturation", `${d.oxygen}%`],
      ];
    case "Lab":
      return [
        ["Patient", person],
        ["Ordered", date],
        ["Result notes", d.result],
        ["Reference range", d.reference],
        ["Flag", d.flag],
        ["Consultation", d.consultation],
      ];
    case "Pharmacy":
      return d.kind === "Stock"
        ? [
            ["Quantity", `${d.quantity} units`],
            ["Expires", dateLabel(d.expiry)],
            ["Batch", d.batch],
          ]
        : [
            ["Patient", person],
            ["Item", nameOf(db, "Pharmacy", d.stock)],
            ["Quantity", `${d.quantity} units`],
            ["Dispensed on", date],
          ];
    case "Admissions":
      return d.kind === "Bed"
        ? [
            ["Ward", d.ward],
            ["Patient", d.patient ? person : "Unassigned"],
            ["Admitted", date],
          ]
        : [
            ["Patient", person],
            ["Date", date],
            ["From bed", d.from],
            ["To bed", d.to],
            ["Discharge summary", d.summary],
          ];
    case "Billing":
      return d.kind === "Bill"
        ? [
            ["Patient", person],
            ["Balance due", money(due(row))],
            ["Total", money(Number(d.total))],
            ["Paid", money(Number(d.paid))],
            ["Line items", d.items],
            ["Date", date],
          ]
        : [
            ["Patient", person],
            ["Amount", money(Number(d.amount))],
            ["Method", d.method],
            ["Invoice", d.bill],
            ["Refund reason", d.reason],
            ["Refunded", d.refunded ? money(+d.refunded) : ""],
            ["Date", date],
          ];
  }
}

function downloadCsv(filename: string, rows: string[][]) {
  const text = rows
    .map((row) =>
      row
        .map((cell) => `"${(/^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell).replaceAll('"', '""')}"`)
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RecordTable({
  db,
  area,
  rows,
  onOpen,
}: {
  db: Store;
  area: Area;
  rows: Entry[];
  onOpen: (id: string) => void;
}) {
  if (!rows.length)
    return (
      <div className="grid justify-items-center gap-2 px-5 py-12 text-center text-muted">
        <Icon name={pages[area].icon} size={28} />
        <p className="font-semibold text-ink">No matching records</p>
        <p className="text-sm">Check the selected view, search term, or status filter.</p>
      </div>
    );
  const columns = describe(db, area, rows[0]);
  const appointments = area === "Appointments";
  const identity = appointments || ["Users", "Patients", "Doctors"].includes(area);
  if (appointments) columns[0] = ["Visit type", ""];
  return (
    <table className="block w-full table-fixed text-left text-sm md:table">
      <thead className="hidden bg-canvas text-xs text-muted md:table-header-group">
        <tr>
          <th scope="col" className="w-[30%] p-4 font-medium">
            {appointments ? "Patient" : identity ? "Name" : "Record"}
          </th>
          {columns.slice(0, 3).map(([label]) => (
            <th key={label} scope="col" className="p-3 font-medium">
              {label}
            </th>
          ))}
          <th scope="col" className="w-[18%] p-3 font-medium">
            Status
          </th>
        </tr>
      </thead>
      <tbody className="block md:table-row-group">
        {rows.map((row, index) => {
          const info = describe(db, area, row);
          const display = appointments ? info[0][1] : row.name;
          if (appointments) info[0] = ["Visit type", row.name];
          const initials = display
            .replace(/^Dr\.\s*/, "")
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase();
          return (
            <tr
              key={row.id}
              className="group relative grid cursor-pointer grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-t border-line p-4 hover:bg-sky-50/45 md:table-row"
              onClick={() => onOpen(row.id)}
            >
              <td className="min-w-0 wrap-anywhere md:p-4">
                <button
                  type="button"
                  className="flex items-center gap-2.5 rounded text-left font-semibold text-primary group-hover:underline"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(row.id);
                  }}
                >
                  {identity && (
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${["bg-sky-100 text-sky-800", "bg-teal-100 text-teal-800", "bg-indigo-100 text-indigo-800"][index % 3]}`}
                    >
                      {initials}
                    </span>
                  )}
                  <span>
                    {display}
                    <span className="mt-1 block text-xs font-normal text-muted">
                      {appointments ? row.data.patient : row.id}
                    </span>
                  </span>
                </button>
              </td>
              {info.slice(0, 3).map(([label, value]) => (
                <td key={label} className="col-span-2 wrap-anywhere text-muted md:p-3">
                  <span className="mr-2 font-medium text-ink md:hidden">{label}:</span>
                  {value || "—"}
                </td>
              ))}
              <td className="col-start-2 row-start-1 md:p-3">
                <div className="flex items-center justify-between gap-1">
                  <Badge value={area === "Pharmacy" ? pharmacyStatus(row) : row.data.status} />
                  <span className="text-slate-400 group-hover:text-primary">
                    <Icon name="chevron" size={16} />
                  </span>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
function Dashboard({
  db,
  role,
  select,
  start,
}: {
  db: Store;
  role: Role;
  select: (page: Page) => void;
  start: (action: Action) => void;
}) {
  const stats = summary(db);
  const patient = role === "Patient";
  const visits = visibleRows(db, "Appointments", role).filter((r) => r.data.status === "Confirmed");
  const metrics: [Area, string, string | number][] = [];
  const add = (area: Area, label: string, value: string | number) => {
    if (role === "Admin" || roles[area].includes(role)) metrics.push([area, label, value]);
  };
  add("Patients", "Registered patients", db.Patients.length);
  add("Appointments", "Confirmed visits", visits.length);
  add("Admissions", "Beds occupied", `${stats.occupied} / ${stats.beds}`);
  if (patient) {
    add("Lab", "Published reports", visibleRows(db, "Lab", role).length);
    add(
      "Billing",
      "Balance due",
      money(
        visibleRows(db, "Billing", role)
          .filter((r) => r.data.kind === "Bill")
          .reduce((sum, r) => sum + due(r), 0),
      ),
    );
  } else {
    add("Billing", "Collected revenue", money(stats.revenue));
    add("Lab", "Pending lab tests", db.Lab.filter((r) => r.data.status === "Pending").length);
    add(
      "Pharmacy",
      "Pending orders",
      db.Pharmacy.filter((r) => r.data.status === "Pending").length,
    );
    add("Nursing", "Vitals recorded", db.Nursing.length);
    add("Doctors", "Doctors on roster", db.Doctors.length);
    if (role === "Pharmacy") {
      add(
        "Pharmacy",
        "Inventory batches",
        db.Pharmacy.filter((r) => r.data.kind === "Stock").length,
      );
      add(
        "Pharmacy",
        "Expiry alerts",
        db.Pharmacy.filter((r) => ["Expired", "Expiring"].includes(pharmacyStatus(r))).length,
      );
    }
    if (role === "Cashier") {
      add("Billing", "Outstanding", money(stats.outstanding));
      add("Billing", "Payments received", stats.payments.length);
    }
    if (role === "Lab")
      add("Lab", "Published results", db.Lab.filter((r) => r.data.status === "Published").length);
  }
  const shortcuts: Record<Role, Action[]> = {
    Admin: ["patient", "appointment", "bill"],
    Reception: ["patient", "appointment", "admit"],
    Doctor: ["consultation", "labOrder"],
    Nurse: ["vitals", "admit"],
    Pharmacy: ["stock"],
    Lab: ["labOrder"],
    Cashier: ["bill"],
    Patient: ["appointment"],
  };
  const shown = metrics.slice(0, 4);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>
            {patient
              ? `Welcome, ${db.Patients[0].name}`
              : role === "Admin"
                ? "Hospital overview"
                : role + " dashboard"}
          </h1>
          <p className="mt-1.5 flex items-center gap-2 text-sm text-muted">
            <Icon name="calendar" size={15} />
            {new Intl.DateTimeFormat("en-US", { dateStyle: "full" }).format(new Date())}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {shortcuts[role]
            .slice(0, 2)
            .reverse()
            .map((action) => (
              <button
                className={`btn ${action === shortcuts[role][0] ? "action" : ""}`}
                key={action}
                onClick={() => start(action)}
              >
                <Icon name={action === "appointment" ? "calendar" : "plus"} size={17} />
                {actions[action]}
              </button>
            ))}
        </div>
      </div>
      {role === "Admin" ? (
        <Analytics db={db} select={select} />
      ) : (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {shown.map(([area, label, value]) => (
            <button
              key={label}
              className="surface p-4 text-left hover:border-primary"
              onClick={() => select(area)}
            >
              <span className="mb-3 block text-primary">
                <Icon name={pageIcon(area)} />
              </span>
              <strong className="block text-2xl">{value}</strong>
              <span className="text-sm text-muted">{label}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Reports({ db, stats }: { db: Store; stats: ReturnType<typeof summary> }) {
  const occupancy = stats.beds ? Math.round((stats.occupied / stats.beds) * 100) : 0;
  const statsCards = [
    ["Collected revenue", money(stats.revenue)],
    ["Outstanding on period invoices", money(stats.outstanding)],
    ["Bed occupancy", `${occupancy}%`],
  ];
  const breakdown = ["Cash", "Card", "UPI"].map((method) => ({
    method,
    total: stats.payments
      .filter((row) => row.data.method === method)
      .reduce((sum, row) => sum + Number(row.data.amount), 0),
  }));
  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {statsCards.map(([label, value]) => (
          <div key={label} className={`${panel} p-5`}>
            <p className="text-sm font-medium text-muted">{label}</p>
            <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <article className={`${panel} p-5 sm:p-6`}>
          <h2 className="font-semibold">Revenue by payment method</h2>
          <p className="mt-1 text-sm text-muted">Receipts less refunds in the selected period.</p>
          <div className="mt-6 grid gap-4">
            {breakdown.map(({ method, total }) => (
              <div key={method}>
                <div className="mb-2 flex justify-between gap-3 text-sm">
                  <span>{method}</span>
                  <strong>{money(total)}</strong>
                </div>
                <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#edf2f7]">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${stats.revenue ? Math.max(0, Math.min(100, (100 * total) / stats.revenue)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>
        <article className={`${panel} p-5 sm:p-6`}>
          <h2 className="font-semibold">Bed occupancy by ward</h2>
          <p className="mt-1 text-sm text-muted">
            {stats.occupied} occupied · {stats.vacant} available
          </p>
          <div className="mt-6 grid gap-4">
            {[
              ...new Set(
                db.Admissions.filter((row) => row.data.kind === "Bed").map((row) => row.data.ward),
              ),
            ].map((ward) => {
              const beds = db.Admissions.filter((row) => row.data.ward === ward);
              const occupied = beds.filter((row) => row.data.status === "Occupied").length;
              return (
                <div key={ward}>
                  <div className="mb-2 flex justify-between gap-3 text-sm">
                    <span>{ward}</span>
                    <strong>
                      {occupied} of {beds.length}
                    </strong>
                  </div>
                  <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#edf2f7]">
                    <div
                      className="h-full rounded-full bg-secondary"
                      style={{ width: `${(100 * occupied) / beds.length}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </div>
    </div>
  );
}

const WorkflowForm = lazy(() => import("./WorkflowForm"));
function RecordDetails({
  checkIn,
  area,
  row,
  role,
  db,
  onClose,
  onAction,
  onDownload,
}: {
  area: Area;
  row: Entry;
  role: Role;
  db: Store;
  onClose: () => void;
  onAction: (action: Action) => void;
  checkIn?: () => void;
  onDownload: (filename: string, rows: string[][]) => void;
}) {
  const info = describe(db, area, row);
  const [historyTab, setTab] = useState("All");
  const [downloaded, setDownloaded] = useState(false);
  const historyAreas: Area[] = [
    "Appointments",
    "Consultations",
    "Nursing",
    "Lab",
    "Pharmacy",
    "Admissions",
    "Billing",
  ];
  const history =
    area === "Patients"
      ? historyAreas
          .flatMap((item) =>
            visibleRows(db, item, role)
              .filter((record) => record.data.patient === row.id)
              .map((record) => ({
                id: record.id,
                name: record.name,
                type: item,
                date: record.data.date,
                record,
              })),
          )
          .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
      : [];
  const receiptRows =
    area === "Billing" && row.data.kind === "Bill"
      ? visibleRows(db, "Billing", role).filter((item) => item.data.bill === row.id)
      : [];
  const receipt = (item: Entry) => {
    setDownloaded(true);
    onDownload(`${item.id}-receipt.csv`, [["Receipt", item.id], ...describe(db, "Billing", item)]);
  };
  return (
    <Dialog title={row.name} onClose={onClose}>
      <button className="link mb-4 print:hidden" onClick={() => window.print()}>
        <Icon name="print" size={17} />
        Print{" "}
        {area === "Billing"
          ? row.data.kind === "Bill"
            ? "invoice"
            : "receipt"
          : area === "Lab"
            ? "report"
            : "record"}
      </button>
      <div className="mb-5 flex items-center justify-between gap-3">
        <span className="text-sm text-muted">{row.id}</span>
        <Badge value={area === "Pharmacy" ? pharmacyStatus(row) : row.data.status} />
      </div>
      <dl className="grid gap-3 text-sm">
        {info
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="border-b border-line pb-2">
              <dt className="font-semibold">{label}</dt>
              <dd className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted">{value}</dd>
            </div>
          ))}
      </dl>
      {area === "Patients" && (
        <div className="mt-5">
          <h3 className="font-semibold">Patient history</h3>
          <div className="my-2 flex flex-wrap gap-1">
            {["All", ...new Set(history.map((item) => item.type))].map((tab) => (
              <button
                key={tab}
                className="tab"
                aria-pressed={tab === historyTab}
                onClick={() => setTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
          {historyTab === "Nursing" && (
            <div className="mb-4 rounded-lg bg-sky-50 p-3">
              <strong>Pulse trend · bpm</strong>
              <div className="mt-2 flex h-24 items-end gap-2">
                {history
                  .filter((h) => h.type === "Nursing")
                  .slice(0, 8)
                  .reverse()
                  .map((h) => (
                    <span
                      className="flex-1 rounded-t bg-sky-700 pt-1 text-center text-xs text-white"
                      style={{ height: Math.min(100, +h.record.data.pulse) + "%" }}
                      key={h.id}
                    >
                      {h.record.data.pulse}
                    </span>
                  ))}
              </div>
            </div>
          )}
          {history.length ? (
            <ul className="mt-2 grid gap-2">
              {history
                .filter((h) => historyTab === "All" || h.type === historyTab)
                .map((item) => (
                  <li key={item.id} className="rounded-lg bg-canvas p-3 text-sm">
                    <details>
                      <summary className="cursor-pointer">
                        <strong>{item.name}</strong>
                        <span className="mt-1 block text-muted">
                          {item.type}
                          {item.date ? ` · ${dateLabel(item.date)}` : ""}
                        </span>
                      </summary>
                      <div className="mt-3 grid gap-2">
                        <div>
                          <Badge value={item.record.data.status} />
                        </div>
                        {describe(db, item.type, item.record)
                          .filter(([key, val]) => key !== "Patient" && val)
                          .map(([key, val]) => (
                            <p key={key}>
                              <strong>{key}:</strong> {val}
                            </p>
                          ))}
                      </div>
                    </details>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">
              No history is visible for this patient in your role.
            </p>
          )}
        </div>
      )}
      {downloaded && (
        <p role="status" className="mt-4 text-sm text-secondary">
          CSV download started.
        </p>
      )}
      {receiptRows.length > 0 && (
        <div className="mt-5">
          <h3 className="font-semibold">Payment receipts</h3>
          <div className="mt-2 grid gap-2">
            {receiptRows.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`${secondary} justify-between`}
                onClick={() => receipt(item)}
              >
                <span>
                  Download {item.id} · {item.data.method}
                </span>
                <span>{money(Number(item.data.amount))}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        {checkIn && (
          <button className="btn action" onClick={checkIn}>
            Check in
          </button>
        )}
        {rowActions(area, row)
          .filter((action) => canAct(role, action))
          .map((action) => (
            <button
              type="button"
              key={action}
              className={secondary}
              onClick={() => onAction(action)}
            >
              {action === "userStatus"
                ? row.data.status === "Active"
                  ? "Lock account"
                  : "Unlock account"
                : actions[action]}
            </button>
          ))}
        {area === "Billing" && row.data.kind === "Receipt" && (
          <button type="button" className={secondary} onClick={() => receipt(row)}>
            Download receipt
          </button>
        )}
        {area === "Lab" && row.data.status === "Published" && (
          <button
            type="button"
            className={secondary}
            onClick={() => {
              setDownloaded(true);
              onDownload(`${row.id}-report.csv`, [["Test", row.name], ...info]);
            }}
          >
            Download report
          </button>
        )}
      </div>
    </Dialog>
  );
}

type Restrictions = Partial<Record<Role, DeskName[]>>;
function Workspace({
  account,
  ops,
  setOps,
  denied,
  setDenied,
  role,
  db,
  onChange,
  onExit,
  activity,
}: {
  denied: Restrictions;
  setDenied: (d: Restrictions) => void;
  account: string;
  ops: Operations;
  setOps: (next: Operations) => void;
  activity: Activity[];
  role: Role;
  db: Store;
  onChange: (db: Store, event: string) => void;
  onExit: () => void;
}) {
  const [page, setPage] = useState<Page>("Overview");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [segment, setSegment] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [form, setForm] = useState<{ action: Action; row?: Entry } | null>(null);
  const [toast, setToast] = useState("");
  const patient = role === "Patient";
  const permitted = (item: Page) =>
    item === "Overview" ||
    item === "Settings" ||
    (isDesk(item)
      ? canOpen(role, item) && !denied[role]?.includes(item) && !hidden.includes(item)
      : role === "Admin" || (item !== "Activity" && roles[item].includes(role)));
  const label = (item: Page) =>
    patient
      ? (patientLabels[item] ?? item)
      : item === "Overview"
        ? "Dashboard"
        : item === "Activity"
          ? "Activity log"
          : item === "Lab"
            ? "Laboratory"
            : item;
  const area: Area | undefined =
    page === "Overview"
      ? (
          {
            Admin: "Appointments",
            Doctor: "Appointments",
            Reception: "Appointments",
            Nurse: "Nursing",
            Lab: "Lab",
            Pharmacy: "Pharmacy",
            Cashier: "Billing",
            Patient: "Appointments",
          } as const
        )[role]
      : isDesk(page) || page === "Reports" || page === "Settings" || page === "Activity"
        ? undefined
        : page;
  const [hidden, setHidden] = useState<DeskName[]>([]);
  const kinds = area ? segments[area] : undefined;
  const currentKind = segment || kinds?.[0];
  const action = page !== "Overview" && area ? mainAction[area] : undefined;
  const rows = area
    ? visibleRows(db, area, role).filter((row) => !currentKind || row.data.kind === currentKind)
    : [];
  const statusFor = (row: Entry) => (area === "Pharmacy" ? pharmacyStatus(row) : row.data.status);
  const statuses = [...new Set(rows.map(statusFor))];
  const ordered = [...rows].reverse();
  if (area === "Appointments")
    ordered.sort(
      (a, b) =>
        Number(b.data.status === "Confirmed") - Number(a.data.status === "Confirmed") ||
        (a.data.date + a.data.time).localeCompare(b.data.date + b.data.time),
    );
  const filtered = ordered.filter(
    (row) =>
      (page !== "Overview" || area !== "Appointments" || row.data.status === "Confirmed") &&
      (!filter || statusFor(row) === filter) &&
      (!query.trim() ||
        [row.id, row.name, statusFor(row), ...describe(db, area!, row).map(([, value]) => value)]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  );
  const detailRow = rows.find((row) => row.id === detail);
  const [days, period] = useState(30);
  const since = dateAt(1 - days);
  const stats = summary({ ...db, Billing: db.Billing.filter((row) => row.data.date >= since) });
  const expiryAlerts =
    page === "Pharmacy"
      ? db.Pharmacy.filter(
          (row) =>
            row.data.kind === "Stock" && ["Expiring", "Expired"].includes(pharmacyStatus(row)),
        ).length
      : 0;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  function select(next: Page) {
    if (!permitted(next)) return;
    window.scrollTo(0, 0);
    if (navGroups[1].items.filter(permitted).slice(6).includes(next)) extend(true);
    fold(folded.filter((group) => !navGroups.find((g) => g.label === group)?.items.includes(next)));
    setView(next === "Admissions" ? "Board" : "List");
    setIndex(0);
    setSort("Default");
    setPage(next);
    setFilter("");
    setSegment("");
    setQuery("");
    setNavOpen(false);
    setDetail(null);
  }
  function download(filename: string, report: string[][]) {
    downloadCsv(filename, report);
    setToast("CSV downloaded.");
  }
  function exportReports() {
    const beds = db.Admissions.filter((row) => row.data.kind === "Bed");
    download("carepoint-operational-report.csv", [
      ["Metric", "Value"],
      ["Period starts", since],
      ["Period ends", dateAt()],
      ...["Cash", "Card", "UPI"].map((method) => [
        method,
        (
          stats.payments
            .filter((r) => r.data.method === method)
            .reduce((t, r) => t + Number(r.data.amount), 0) / 100
        ).toFixed(2),
      ]),
      ["Collected revenue (INR)", (stats.revenue / 100).toFixed(2)],
      ["Outstanding balance (INR)", (stats.outstanding / 100).toFixed(2)],
      ["Occupied beds", String(stats.occupied)],
      ["Available beds", String(stats.vacant)],
      [],
      ["Bed", "Ward", "Status"],
      ...beds.map((row) => [row.name, row.data.ward, row.data.status]),
    ]);
  }
  const [collapsed, collapse] = useState(false),
    [folded, fold] = useState<string[]>([]);
  const [overlay, show] = useState<"search" | "alerts" | "profile" | "card" | null>(null);
  const [term, search] = useState(""),
    [read, markRead] = useState<string[]>([]);
  const [view, setView] = useState("List"),
    [sort, setSort] = useState("Default"),
    [index, setIndex] = useState(0);
  const [compact, setCompact] = useState(false);
  const [extended, extend] = useState(false);

  const person = patient
    ? db.Patients[0].name
    : (db.Users.find((u) => u.data.email === account)?.name ?? role);
  const initials = person
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("");
  const navigation = navGroups.flatMap((g) => g.items).filter(permitted);
  const alerts: { to: Page; message: string }[] = [];
  function note(to: Page, count: number, message: string) {
    if (permitted(to) && count) alerts.push({ to, message: `${count} ${message}` });
  }
  note(
    "Appointments",
    visibleRows(db, "Appointments", role).filter(
      (r) => r.data.status === "Confirmed" && r.data.date >= dateAt(),
    ).length,
    "confirmed visits",
  );
  note(
    "Lab",
    visibleRows(db, "Lab", role).filter(
      (r) => r.data.status === (patient ? "Published" : "Pending"),
    ).length,
    patient ? "published lab reports" : "tests awaiting results",
  );
  note(
    "Pharmacy",
    db.Pharmacy.filter((r) =>
      ["Expired", "Expiring", "Low stock", "Out of stock"].includes(pharmacyStatus(r)),
    ).length,
    "inventory alerts",
  );
  note(
    "Billing",
    visibleRows(db, "Billing", role).filter((r) => r.data.kind === "Bill" && due(r) > 0).length,
    "open invoices",
  );
  for (const name of deskNames)
    note(
      name,
      ops[name].filter((row) => row.data.status !== desks[name].states.at(-1)).length,
      `active · ${name}`,
    );
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        show("search");
        search("");
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  const pageSize = compact ? 20 : 10;
  if (sort !== "Default")
    filtered.sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Status"
          ? statusFor(a).localeCompare(statusFor(b))
          : (b.data.date || "").localeCompare(a.data.date || ""),
    );
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1),
    offset = Math.min(index, lastPage) * pageSize;
  const go = (destination: Page) => {
    select(destination);
    show(null);
  };
  function navigationList(small: boolean) {
    const narrow = collapsed && !small;
    return navGroups.map((group) => {
      const all = group.items.filter(permitted);
      if (!all.length) return null;
      const more = group.label === "Clinical care" && all.length > 6;
      const items = more && !extended ? all.slice(0, 6) : all;
      const closed = !narrow && folded.includes(group.label);
      return (
        <div key={group.label} className="mb-4 grid gap-0.5">
          {!narrow && (
            <button
              className="flex items-center justify-between px-3 py-2 text-[10.5px] font-semibold tracking-[.11em] text-slate-500 uppercase"
              aria-expanded={!closed}
              onClick={() =>
                fold(closed ? folded.filter((g) => g !== group.label) : [...folded, group.label])
              }
            >
              {group.label}
              <Icon name={closed ? "chevron" : "down"} size={14} />
            </button>
          )}
          {!closed &&
            items.map((item) => (
              <button
                key={item}
                aria-label={label(item)}
                title={label(item)}
                aria-current={item === page ? "page" : undefined}
                className={`nav-item ${narrow ? "justify-center" : ""}`}
                onClick={() => select(item)}
              >
                <Icon name={pageIcon(item)} size={18} />
                {!narrow && label(item)}
                {!narrow && item === "Visit queue" && (
                  <span className="ml-auto rounded bg-blue-50 px-2 text-xs text-primary">
                    {ops[item].filter((r) => r.data.status === "Waiting").length}
                  </span>
                )}
              </button>
            ))}
          {!closed && more && (
            <button
              className="nav-item text-primary"
              title="More clinical pages"
              onClick={() => {
                extend(items.length < all.length);
              }}
            >
              <Icon name={items.length < all.length ? "down" : "menu"} size={18} />
              {!narrow && (items.length < all.length ? "More clinical pages" : "Show fewer")}
            </button>
          )}
        </div>
      );
    });
  }
  const matches = (str: string) => str.toLowerCase().includes(term.trim().toLowerCase());
  return (
    <main
      className={`workspace min-h-dvh bg-canvas text-ink lg:grid ${collapsed ? "lg:grid-cols-[76px_minmax(0,1fr)]" : "lg:grid-cols-[234px_minmax(0,1fr)]"}`}
    >
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-white lg:flex">
        <button
          className="flex h-[72px] shrink-0 items-center gap-2.5 border-b border-line px-5"
          aria-label="CarePoint home"
          onClick={() => select("Overview")}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-primary text-white">
            <Icon name="pulse" size={25} />
          </span>
          {!collapsed && (
            <b className="text-[22px] tracking-[-.05em]">
              CarePoint<span className="text-primary">.</span>
            </b>
          )}
        </button>
        <nav aria-label="Workspace" className="min-h-0 flex-1 overflow-y-auto px-3 pt-3">
          {navigationList(false)}
        </nav>
        <div className="border-t border-line p-3">
          <button
            className="nav-item w-full"
            aria-label="Settings"
            onClick={() => select("Settings")}
          >
            <Icon name="settings" />
            {!collapsed && "Settings"}
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex h-[72px] items-center gap-3 border-b border-line bg-white px-4 sm:gap-5 sm:px-7">
          <button
            aria-label="Open navigation"
            className="lg:hidden"
            onClick={() => setNavOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <button
            aria-label="Collapse or expand sidebar"
            className="hidden text-muted lg:block"
            onClick={() => collapse(!collapsed)}
          >
            <Icon name="panel" />
          </button>
          <button
            className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-line bg-[#f7f9fb] px-3 text-left text-[13px] text-slate-500 sm:max-w-[450px]"
            onClick={() => {
              show("search");
              search("");
            }}
          >
            <Icon name="search" size={18} />
            <span className="truncate">
              Search{" "}
              <span className="hidden sm:inline">
                {patient ? "my records" : "patients, doctors, records"}…
              </span>
            </span>
            <kbd className="ml-auto hidden rounded border border-line bg-white px-1.5 text-xs sm:block">
              Ctrl K
            </kbd>
          </button>
          <button
            className="relative ml-auto p-2 text-muted"
            aria-label="Notifications"
            onClick={() => show("alerts")}
          >
            <Icon name="bell" size={22} />
            {alerts.some((a) => !read.includes(a.message)) && (
              <span className="absolute top-2 right-2 size-2 rounded-full bg-red-500 ring-2 ring-white" />
            )}
          </button>
          <button
            className="flex items-center gap-2.5 border-l border-line pl-3 text-left sm:pl-5"
            aria-label="Account and sign out"
            onClick={() => show("profile")}
          >
            <span className="grid size-9 place-items-center rounded-full bg-[#dcecff] text-sm font-semibold text-primary">
              {initials}
            </span>
            <span className="hidden sm:grid">
              <strong className="max-w-36 truncate text-sm font-semibold">{person}</strong>
              <span className="text-xs text-muted">{role === "Admin" ? "Admin · Demo" : role}</span>
            </span>
            <Icon name="down" size={15} />
          </button>
        </header>
        {navOpen && (
          <Dialog title="CarePoint" onClose={() => setNavOpen(false)}>
            {navigationList(true)}
            <button className="nav-item" onClick={() => select("Settings")}>
              Settings
            </button>
          </Dialog>
        )}
        {overlay === "card" && (
          <Dialog title="CarePoint · Patient ID" onClose={() => show(null)}>
            <div className="rounded-xl bg-sky-50 p-6">
              <strong className="text-2xl">{person}</strong>
              <p className="mt-3">
                {db.Patients[0].id} · Born {dateLabel(db.Patients[0].data.dob)}
              </p>
              <p className="mt-2">
                Emergency contact: {db.Patients[0].data.emergency || "Not listed"}
              </p>
            </div>
            <button className="btn mt-4" onClick={() => window.print()}>
              Print ID card
            </button>
          </Dialog>
        )}
        {overlay === "profile" && (
          <Dialog title={person} onClose={() => show(null)}>
            <p className="text-sm text-muted">
              {role} · {account}
            </p>
            <div className="mt-5 grid gap-3">
              <button className="btn" onClick={() => go("Settings")}>
                <Icon name="settings" />
                Workspace settings
              </button>
              <button className="btn action" onClick={onExit}>
                <Icon name="exit" />
                Sign out / switch role
              </button>
            </div>
          </Dialog>
        )}
        {overlay === "alerts" && (
          <Dialog title="Notifications" onClose={() => show(null)}>
            <button className="link mb-3" onClick={() => markRead(alerts.map((a) => a.message))}>
              Mark all as read
            </button>
            {alerts.map((a) => (
              <button className="nav-item w-full" key={a.message} onClick={() => go(a.to)}>
                <Icon name={pageIcon(a.to)} />
                {a.message}
                {!read.includes(a.message) && (
                  <span className="ml-auto size-2 rounded-full bg-primary" />
                )}
              </button>
            ))}
            {!alerts.length && "No new alerts."}
          </Dialog>
        )}
        {overlay === "search" && (
          <Dialog title="Search workspace" onClose={() => show(null)}>
            <input
              autoFocus
              className={`${inputClass} mb-3`}
              aria-label="Search workspace"
              placeholder="Enter a name, module or ID"
              value={term}
              onChange={(e) => search(e.target.value)}
            />
            <div className="max-h-[54vh] overflow-auto">
              {navigation
                .filter((item) => matches(label(item)))
                .map((item) => (
                  <button className="nav-item w-full" key={item} onClick={() => go(item)}>
                    <Icon name={pageIcon(item)} />
                    {label(item)}
                  </button>
                ))}
              {term.trim() &&
                (Object.keys(db) as Area[]).flatMap((key) =>
                  visibleRows(db, key, role)
                    .filter((r) => matches(`${r.name} ${r.id}`))
                    .slice(0, 6)
                    .map((r) => (
                      <button
                        key={r.id}
                        className="nav-item w-full"
                        onClick={() => {
                          go(key);
                          setSegment(r.data.kind || "");
                          setDetail(r.id);
                        }}
                      >
                        <Icon name={pageIcon(key)} />
                        {r.name} · {r.id}
                      </button>
                    )),
                )}
              <p className="hidden p-3 text-sm text-muted only:block">No results found.</p>
            </div>
          </Dialog>
        )}
        <Suspense
          fallback={
            <div role="status" className="m-6 h-44 animate-pulse rounded-xl bg-slate-100 p-6">
              Loading workspace…
            </div>
          }
        >
          <section className="mx-auto max-w-[1500px] p-4 sm:p-7 xl:px-8">
            {patient && page === "Overview" && (
              <button className="link mb-3" onClick={() => show("card")}>
                <Icon name="people" size={17} />
                My patient ID
              </button>
            )}
            {page !== "Overview" && (
              <div className="mb-4 flex items-center gap-2 text-xs text-muted">
                <button onClick={() => select("Overview")}>Dashboard</button>
                <Icon name="chevron" size={13} />
                {label(page)}
              </div>
            )}
            {isDesk(page) ? (
              <>
                <input
                  className={`${inputClass} mb-4 max-w-xs`}
                  type="search"
                  placeholder={`Search ${page.toLowerCase()}…`}
                  aria-label="Search records"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Desk
                  key={page}
                  query={query}
                  exportRows={download}
                  role={role}
                  name={page}
                  db={db}
                  ops={ops}
                  onSave={(next, records, event) => {
                    setOps(records);
                    onChange(next, event);
                    setToast(event + " · Saved");
                    setQuery("");
                  }}
                />
              </>
            ) : page === "Overview" ? (
              <Dashboard
                db={db}
                role={role}
                select={select}
                start={(action) => setForm({ action })}
              />
            ) : (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div className="max-w-xl">
                  <h1 className="text-3xl font-bold tracking-tight">
                    {page === "Activity" ? "Activity log" : label(page)}
                  </h1>
                  <p className="mt-2 text-sm text-muted">
                    {patient && page !== "Settings"
                      ? page === "Lab"
                        ? "Open a published result to download your report."
                        : page === "Billing"
                          ? "View your charges and download payment receipts."
                          : "Manage upcoming visits and review your appointment history."
                      : pages[page].description}
                  </p>
                </div>
                {action && canAct(role, action) && (
                  <button
                    type="button"
                    className={`${primary} !w-auto`}
                    onClick={() => setForm({ action })}
                  >
                    <Icon name="plus" size={17} />
                    {actions[action]}
                  </button>
                )}
                {page === "Reports" && (
                  <button type="button" className={`${primary} !w-auto`} onClick={exportReports}>
                    Export CSV
                  </button>
                )}
              </div>
            )}
            {page === "Settings" && (
              <div className="grid gap-5">
                <section className="surface grid gap-4 p-5">
                  <h2>Workspace preferences</h2>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={compact}
                      onChange={(e) => setCompact(e.target.checked)}
                    />
                    Show 20 records per page instead of 10
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={collapsed}
                      onChange={(e) => collapse(e.target.checked)}
                    />
                    Use compact desktop sidebar
                  </label>
                </section>
                {role !== "Patient" && (
                  <section className="surface p-5">
                    <h2>Department shortcuts</h2>
                    <p className="mb-4 mt-1 text-sm text-muted">
                      Choose which departments appear in your navigation.
                    </p>
                    <div className="grid gap-3 text-sm sm:grid-cols-3">
                      {deskNames
                        .filter((n) => canOpen(role, n) && !denied[role]?.includes(n))
                        .map((n) => (
                          <label key={n}>
                            <input
                              type="checkbox"
                              checked={!hidden.includes(n)}
                              onChange={(e) =>
                                setHidden(
                                  e.target.checked ? hidden.filter((h) => h !== n) : [...hidden, n],
                                )
                              }
                            />{" "}
                            {n}
                          </label>
                        ))}
                    </div>
                  </section>
                )}
                {role === "Admin" && (
                  <section className="surface p-5">
                    <h2>Role access</h2>
                    <p className="mt-2 text-sm text-muted">
                      Core pages are fixed by role. Turn additional department access on or off for
                      this session.
                    </p>
                    {demoRoles.map((r) => (
                      <details key={r} className="border-b border-line py-3 text-sm">
                        <summary className="cursor-pointer font-semibold">{r}</summary>
                        <p className="mt-2 text-muted">
                          {navGroups
                            .flatMap((g) => g.items)
                            .filter(
                              (p) =>
                                !isDesk(p) &&
                                (r === "Admin" ||
                                  p === "Overview" ||
                                  (p !== "Activity" && p !== "Settings" && roles[p].includes(r))),
                            )
                            .join(" · ")}
                        </p>
                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                          {deskNames
                            .filter((n) => canOpen(r, n))
                            .map((n) => (
                              <label key={n}>
                                <input
                                  type="checkbox"
                                  disabled={r === "Admin"}
                                  checked={!denied[r]?.includes(n)}
                                  onChange={(e) => {
                                    const allowed = e.target.checked;
                                    const list = denied[r] ?? [];
                                    setDenied({
                                      ...denied,
                                      [r]: allowed ? list.filter((i) => i !== n) : [...list, n],
                                    });
                                    onChange(
                                      db,
                                      `${r} · ${n} access ${allowed ? "enabled" : "disabled"}`,
                                    );
                                  }}
                                />{" "}
                                {n}
                              </label>
                            ))}
                        </div>
                      </details>
                    ))}
                  </section>
                )}
              </div>
            )}
            {page === "Activity" && (
              <input
                className={`${inputClass} mb-4 max-w-xs`}
                type="search"
                aria-label="Filter log"
                placeholder="Filter activity…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}
            {page === "Activity" && (
              <ol className={`${panel} divide-y divide-line`}>
                {activity
                  .filter((a) =>
                    `${a.role} ${a.time} ${a.event}`.toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((a, i) => (
                    <li className="flex flex-wrap items-center gap-3 p-4 text-sm" key={i}>
                      <span className="rounded-lg bg-sky-50 p-2 text-primary">
                        <Icon name="history" size={18} />
                      </span>
                      <div>
                        <strong>{a.event}</strong>
                        <p className="text-xs text-muted">{a.role}</p>
                      </div>
                      <span className="ml-auto text-xs text-muted">{a.time}</span>
                    </li>
                  ))}
                <li className="hidden p-5 text-sm text-muted only:block">No matching activity.</li>
              </ol>
            )}
            {toast && (
              <div
                role="status"
                className="fixed right-4 bottom-4 z-10 flex w-[min(26rem,calc(100%-2rem))] items-center justify-between gap-2 rounded-xl border border-[#b8ddc7] bg-[#e8f5ed] px-4 py-1 text-sm font-medium text-[#166534] shadow-lg"
              >
                <span>{toast}</span>
                <button
                  type="button"
                  className="grid size-11 shrink-0 place-items-center rounded-lg"
                  aria-label="Dismiss notification"
                  onClick={() => setToast("")}
                >
                  <Icon name="close" size={17} />
                </button>
              </div>
            )}
            {page === "Reports" && (
              <>
                {role === "Admin" && <Analytics report db={db} select={select} />}
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2>Financial summary</h2>
                  <select
                    className="mini"
                    aria-label="Financial period"
                    value={days}
                    onChange={(e) => period(+e.target.value)}
                  >
                    <option value="1">Today</option>
                    <option value="7">Last 7 days</option>
                    <option value="30">Last 30 days</option>
                  </select>
                </div>
                <Reports db={db} stats={stats} />
              </>
            )}
            {expiryAlerts > 0 && (
              <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-[#92400e]">
                <strong>
                  {expiryAlerts} stock {expiryAlerts === 1 ? "batch needs" : "batches need"}{" "}
                  attention.
                </strong>{" "}
                Expired batches can’t be dispensed. Filter Inventory by status to review them.
              </p>
            )}
            {area && (
              <div className={panel}>
                {kinds && (
                  <div
                    className="flex flex-wrap gap-1 border-b border-line px-3 py-2"
                    aria-label="Record view"
                  >
                    {kinds.map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={currentKind === kind}
                        className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${currentKind === kind ? "bg-[#eaf4fc] text-primary" : "text-muted hover:bg-canvas"}`}
                        onClick={() => {
                          setIndex(0);
                          setView(kind === "Bed" ? "Board" : "List");
                          setSegment(kind);
                          setQuery("");
                          setFilter("");
                        }}
                      >
                        {segmentLabels[kind]}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
                  <div>
                    <h2 className="font-semibold">
                      {page === "Overview" && area === "Appointments"
                        ? "Upcoming appointments"
                        : pages[area].noun}
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {filtered.length} of {rows.length} records
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {page === "Overview" ? (
                      <button className="link" onClick={() => select(area)}>
                        View all <Icon name="arrow" size={16} />
                      </button>
                    ) : (
                      <>
                        <input
                          className="mini max-w-44"
                          type="search"
                          aria-label="Filter records"
                          placeholder="Filter records…"
                          value={query}
                          onChange={(e) => {
                            setQuery(e.target.value);
                            setIndex(0);
                          }}
                        />
                        <select
                          className="mini"
                          aria-label="Filter by status"
                          value={filter}
                          onChange={(e) => {
                            setFilter(e.target.value);
                            setIndex(0);
                          }}
                        >
                          <option value="">All statuses</option>
                          {statuses.map((status) => (
                            <option key={status}>{status}</option>
                          ))}
                        </select>
                        {view === "List" && (
                          <select
                            className="mini"
                            value={sort}
                            aria-label="Sort records"
                            onChange={(e) => {
                              setSort(e.target.value);
                              setIndex(0);
                            }}
                          >
                            {["Default", "Name", "Status", "Newest"].map((s) => (
                              <option key={s} value={s}>
                                {s === "Default" ? "Sort by" : s}
                              </option>
                            ))}
                          </select>
                        )}
                        {(area === "Appointments" || currentKind === "Bed") && (
                          <button
                            className="mini"
                            onClick={() =>
                              setView(
                                view === "List"
                                  ? area === "Appointments"
                                    ? "Calendar"
                                    : "Board"
                                  : "List",
                              )
                            }
                          >
                            {view === "List"
                              ? area === "Appointments"
                                ? "Calendar"
                                : "Bed board"
                              : "List view"}
                          </button>
                        )}
                        <button
                          className="mini"
                          onClick={() =>
                            download(`${area}.csv`, [
                              [
                                "ID",
                                "Name",
                                ...(rows.length ? describe(db, area, rows[0]).map(([k]) => k) : []),
                                "Status",
                              ],
                              ...filtered.map((row) => [
                                row.id,
                                row.name,
                                ...describe(db, area, row).map(([, v]) => v || ""),
                                statusFor(row),
                              ]),
                            ])
                          }
                        >
                          CSV
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {view === "Calendar" ? (
                  <Calendar db={db} rows={filtered} open={setDetail} />
                ) : view === "Board" && currentKind === "Bed" ? (
                  <WardBoard rows={filtered} db={db} open={setDetail} />
                ) : (
                  <>
                    <RecordTable
                      db={db}
                      area={area}
                      rows={filtered.slice(offset, offset + (page === "Overview" ? 5 : pageSize))}
                      onOpen={setDetail}
                    />
                    {lastPage > 0 && page !== "Overview" && (
                      <div className="flex items-center justify-end gap-3 border-t border-line p-4 text-sm">
                        <button
                          className="mini"
                          disabled={!offset}
                          onClick={() => setIndex(offset / pageSize - 1)}
                        >
                          Previous
                        </button>
                        {offset / pageSize + 1} of {lastPage + 1}
                        <button
                          className="mini"
                          disabled={index >= lastPage}
                          onClick={() => setIndex(index + 1)}
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            <p className="mt-5 text-sm text-muted">
              Demo workspace · Fictional data only. Changes reset when you reload.
            </p>
          </section>
        </Suspense>
      </div>
      {!form && area && detailRow && (
        <RecordDetails
          area={area}
          row={detailRow}
          role={role}
          db={db}
          onClose={() => setDetail(null)}
          onAction={(next) => setForm({ action: next, row: detailRow })}
          checkIn={
            area === "Appointments" &&
            detailRow.data.status === "Confirmed" &&
            permitted("Visit queue") &&
            detailRow.data.date === dateAt()
              ? () => {
                  const result = updateDesk("Visit queue", role, db, ops, {
                    Patient: detailRow.data.patient,
                    Doctor: detailRow.data.doctor,
                    "Visit reason": detailRow.name,
                    visit: detailRow.id,
                  });
                  setDetail(null);
                  if (!result.ok) {
                    setToast(result.error);
                    return;
                  }
                  setOps(result.ops);
                  onChange(db, `Checked in · ${detailRow.id}`);
                  select("Visit queue");
                  setToast("Visit added to the queue.");
                }
              : undefined
          }
          onDownload={download}
        />
      )}
      {form && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-20 grid place-items-center bg-white/70" role="status">
              Opening form…
            </div>
          }
        >
          <WorkflowForm
            action={form.action}
            row={form.row}
            db={db}
            role={role}
            onClose={() => setForm(null)}
            onSave={(next) => {
              onChange(next, actions[form.action] + (form.row ? ` · ${form.row.id}` : ""));
              setToast(success[form.action]);
              if (!form.row) {
                const destination = (Object.keys(mainAction) as Area[]).find(
                  (key) => mainAction[key] === form.action,
                );
                if (destination) select(destination);
              } else setDetail(null);
              setFilter("");
              setQuery("");
              setForm(null);
            }}
          />
        </Suspense>
      )}
    </main>
  );
}

export default function App() {
  const [activeRole, setActiveRole] = useState<Role | null>("Admin");
  const [account, setAccount] = useState(demoEmail("Admin"));
  const [ops, setOps] = useState(seedOperations);
  const [denied, setDenied] = useState<Restrictions>({});
  const [db, setDb] = useState(seedWorkspace);
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [activity, setActivity] = useState<Activity[]>(() => [
    { role: "Admin", event: "Opened admin demo", time: new Date().toLocaleString() },
  ]);
  function log(role: Role, event: string) {
    setActivity((items) => [{ role, event, time: new Date().toLocaleString() }, ...items]);
  }
  function changeRole(role: Role | null) {
    if (role) log(role, "Signed in");
    else if (activeRole) log(activeRole, "Signed out");
    setActiveRole(role);
    window.scrollTo(0, 0);
  }
  function recordAttempts(next: Record<string, number>) {
    setAttempts(next);
    const locked = db.Users.find(
      (user) =>
        next[user.data.email] === 5 &&
        user.data.status === "Active" &&
        user.data.email !== demoEmail("Admin"),
    );
    if (locked) {
      setDb({
        ...db,
        Users: db.Users.map((u) =>
          u === locked ? { ...u, data: { ...u.data, status: "Locked" } } : u,
        ),
      });
      log(locked.data.role as Role, `Locked after five failures · ${locked.id}`);
    }
  }
  return activeRole ? (
    <Workspace
      role={activeRole}
      account={account}
      ops={ops}
      setOps={setOps}
      denied={denied}
      setDenied={setDenied}
      db={db}
      activity={activity}
      onChange={(next, event) => {
        const unlocked = next.Users.find(
          (u) =>
            u.data.status === "Active" &&
            db.Users.some((old) => old.id === u.id && old.data.status === "Locked"),
        );
        if (unlocked) setAttempts({ ...attempts, [unlocked.data.email]: 0 });
        setDb(next);
        log(activeRole, event);
      }}
      onExit={() => changeRole(null)}
    />
  ) : (
    <Suspense fallback={<p role="status">Opening sign-in…</p>}>
      <Login
        users={db.Users}
        onEnter={(role, email) => {
          setAccount(email);
          changeRole(role);
        }}
        attempts={attempts}
        setAttempts={recordAttempts}
      />
    </Suspense>
  );
}
