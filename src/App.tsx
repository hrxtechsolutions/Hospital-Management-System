import Analytics from "./Analytics";
import FilesPanel from "./FilesPanel";
import ApprovalsPanel from "./ApprovalsPanel";
import DepartmentsPanel from "./DepartmentsPanel";
import QrBookingPanel from "./QrBookingPanel";
import TileArt from "./TileArt";
import { D2PatientWorkspace } from "./components/D2PatientWorkspace";
import { D2OpdWorkspace } from "./components/D2OpdWorkspace";
import { D2PatientPortal } from "./components/D2PatientPortal";
import { D5RoleWorkspace, EnhancedCashierPanel } from "./components/D5Workspaces";
import { DepartmentFinancePanel } from "./components/DepartmentFinancePanel";
import { D3ClinicalWorkspace } from "./components/D3ClinicalWorkspace";
import { LiveOnboardingPanel } from "./components/PlatformAdminPanel";
import { PlatformSuitePanel } from "./components/PlatformSuitePanel";
import type { D2ActorHeaders } from "./api/d2";
import {
  notificationPermission,
  requestNotificationPermission,
  sendWebNotification,
} from "./notifications";
import {
  cleanupFilesApi,
  createApprovalApi,
  createQrBookingApi,
  deleteFileApi,
  fetchBootstrap,
  logActivityApi,
  subscribeEvents,
  updateApprovalApi,
  uploadFileApi,
} from "./api";
import { seedApprovals, type ApprovalItem } from "./approvals";
import { pruneExpiredFiles, seedFiles, type StoredFile } from "./retention";
import {
  allowedTileSetForLocation,
  locationDescription,
  scopeApprovalsByLocation,
  scopeDesksByLocation,
  scopeFilesByLocation,
  scopeRowsByLocation,
} from "./location-scope";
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
import Login, { locationsByRole, type LocationName } from "./Login";
const Landing = lazy(() => import("./Landing"));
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
    description: "Review revenue and bed occupancy across the hospital.",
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
  "min-h-11 w-full rounded-lg border border-[#d5cfc4] bg-white px-3 py-2 text-sm text-ink";
const panel = "rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(24,28,26,0.04)]";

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
          const display = String(
            (appointments ? info[0]?.[1] : row.name) ?? row.name ?? row.id ?? "?",
          );
          if (appointments) info[0] = ["Visit type", String(row.name ?? "")];
          const initials = display
            .replace(/^Dr\.\s*/, "")
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase();
          return (
            <tr
              key={row.id}
              className="group relative grid cursor-pointer grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-t border-line p-4 hover:bg-primary-soft/55 md:table-row"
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
                      className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${["bg-[#dfeae5] text-[#1b4d3e]", "bg-[#f9ece6] text-[#8a3c20]", "bg-[#f5ebd9] text-[#7a4b10]"][index % 3]}`}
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
                  <span className="text-[#8a938e] group-hover:text-primary">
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
    Finance: ["bill"],
    Insurance: ["bill"],
    Dietitian: [],
    Kitchen: [],
    Housekeeping: [],
    Laundry: [],
    Maintenance: [],
    Security: [],
    Logistics: [],
    HR: [],
    SuperAdmin: [],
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
                <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#e9e4db]">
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
                  <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#e9e4db]">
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
            <div className="mb-4 rounded-lg bg-primary-soft p-3">
              <strong>Pulse trend · bpm</strong>
              <div className="mt-2 flex h-24 items-end gap-2">
                {history
                  .filter((h) => h.type === "Nursing")
                  .slice(0, 8)
                  .reverse()
                  .map((h) => (
                    <span
                      className="flex-1 rounded-t bg-primary pt-1 text-center text-xs text-white"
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
  location,
  setLocation,
  ops,
  setOps,
  role,
  db,
  onChange,
  onExit,
  activity,
}: {
  denied: Restrictions;
  setDenied: (d: Restrictions) => void;
  account: string;
  location: LocationName;
  setLocation: (next: LocationName) => void;
  ops: Operations;
  setOps: (next: Operations) => void;
  activity: Activity[];
  role: Role;
  db: Store;
  onChange: (db: Store, event: string) => void;
  onExit: () => void;
}) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [tileQuery, setTileQuery] = useState("");
  const patient = role === "Patient";
  const coreAreas: Area[] = [
    "Appointments",
    "Patients",
    "Doctors",
    "Consultations",
    "Nursing",
    "Lab",
    "Pharmacy",
    "Admissions",
    "Billing",
    "Users",
  ];
  const allowedAreas = coreAreas.filter((a) => role === "Admin" || roles[a].includes(role));
  const preferredAreas: Partial<Record<Role, Area>> = {
    Admin: "Appointments",
    Doctor: "Appointments",
    Reception: "Appointments",
    Nurse: "Nursing",
    Lab: "Lab",
    Pharmacy: "Pharmacy",
    Cashier: "Billing",
    Patient: "Appointments",
  };
  const preferred = preferredAreas[role];
  const defaultArea: Area =
    preferred && allowedAreas.includes(preferred) ? preferred : (allowedAreas[0] ?? "Appointments");

  const [section, setSection] = useState<
    Area | "Approvals" | "Departments" | "Operations" | "QR Booking" | "Files" | "Reports" | "Activity" | null
  >(null);
  const [deptFinanceOpen, setDeptFinanceOpen] = useState(false);
  const [activeDesk, setActiveDesk] = useState<DeskName | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">(
    notificationPermission,
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [segment, setSegment] = useState("");
  const [view, setView] = useState<"List" | "Calendar" | "Board">("List");
  const [detail, setDetail] = useState<string | null>(null);
  const [form, setForm] = useState<{ action: Action; row?: Entry } | null>(null);
  const [toast, setToast] = useState("");
  const [d5ActiveHash, setD5ActiveHash] = useState(() =>
    typeof window !== "undefined" && /^#\/d5\/[a-z-]+$/.test(window.location.hash) ? window.location.hash : "",
  );

  useEffect(() => {
    const syncD5Hash = () => {
      setD5ActiveHash(/^#\/d5\/[a-z-]+$/.test(window.location.hash) ? window.location.hash : "");
    };
    window.addEventListener("hashchange", syncD5Hash);
    window.addEventListener("popstate", syncD5Hash);
    return () => {
      window.removeEventListener("hashchange", syncD5Hash);
      window.removeEventListener("popstate", syncD5Hash);
    };
  }, []);
  const [days, setDays] = useState(30);
  const [files, setFiles] = useState<(StoredFile & { hasContent?: boolean })[]>(
    () => pruneExpiredFiles(seedFiles()).active,
  );
  const [autoDeletedCount, setAutoDeletedCount] = useState<number>(0);
  const [approvals, setApprovals] = useState<ApprovalItem[]>(seedApprovals);

  async function syncFromNeon() {
    const data = await fetchBootstrap();
    if (!data?.ok) return;
    setApprovals(data.approvals);
    setFiles(data.files);
    if (data.autoDeleted.length > 0) {
      setAutoDeletedCount((c) => c + data.autoDeleted.length);
      notify(
        "6-month auto-delete completed",
        `Removed ${data.autoDeleted.length} expired file(s).`,
      );
    }
  }

  useEffect(() => {
    void syncFromNeon();
    return subscribeEvents(() => {
      void syncFromNeon();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const area: Area | undefined =
    !section ||
    section === "Approvals" ||
    section === "Departments" ||
    section === "Operations" ||
    section === "QR Booking" ||
    section === "Files" ||
    section === "Reports" ||
    section === "Activity"
      ? undefined
      : section;
  const scopedApprovals = scopeApprovalsByLocation(approvals, location);
  const scopedFiles = scopeFilesByLocation(files, location);
  const kinds = area ? segments[area] : undefined;
  const currentKind = segment || kinds?.[0];
  const action = area ? mainAction[area] : undefined;
  const rows = area
    ? scopeRowsByLocation(
        area,
        visibleRows(db, area, role).filter((row) => !currentKind || row.data.kind === currentKind),
        location,
      )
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
  const specialties = [...new Set(db.Doctors.map((d) => d.data.specialty).filter(Boolean))];
  const doctorIdsInDept = (dept: string) =>
    new Set(
      db.Doctors.filter((d) =>
        (d.data.specialty ?? "").toLowerCase().includes(dept.toLowerCase()),
      ).map((d) => d.id),
    );
  const patientIdsInDept = (dept: string) => {
    const docs = doctorIdsInDept(dept);
    return new Set(
      db.Appointments.filter((a) => docs.has(a.data.doctor)).map((a) => a.data.patient),
    );
  };

  const filtered = ordered.filter((row) => {
    if (filter && statusFor(row) !== filter) return false;
    if (doctorFilter && area === "Appointments" && row.data.doctor !== doctorFilter) return false;
    if (deptFilter) {
      if (area === "Doctors" && !doctorIdsInDept(deptFilter).has(row.id)) return false;
      if (area === "Appointments" && !doctorIdsInDept(deptFilter).has(row.data.doctor))
        return false;
      if (area === "Patients" && !patientIdsInDept(deptFilter).has(row.id)) return false;
    }
    if (
      query.trim() &&
      ![row.id, row.name, statusFor(row), ...describe(db, area!, row).map(([, v]) => v)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });
  const detailRow = rows.find((row) => row.id === detail);
  const since = dateAt(1 - days);
  const stats = summary({ ...db, Billing: db.Billing.filter((row) => row.data.date >= since) });
  const person = patient
    ? db.Patients[0].name
    : (db.Users.find((u) => u.data.email === account)?.name ?? role);
  const authPatient = patient
    ? db.Patients.find((p) => p.data.email === account) ?? db.Patients[0]
    : undefined;
  const d2Actor: D2ActorHeaders = {
    role,
    userId: db.Users.find((u) => u.data.email === account)?.id ?? "USR-DEMO",
    hospitalId: "HOSP-001",
    branchId: location,
    patientId: authPatient?.id,
  };
  const initials = person
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("");

  const label = (
    item:
      | Area
      | "Approvals"
      | "Departments"
      | "Operations"
      | "QR Booking"
      | "Files"
      | "Reports"
      | "Activity",
  ) =>
    patient
      ? (patientLabels[item as Area] ?? item)
      : item === "Operations"
        ? "Operations & OT"
        : item === "Lab"
          ? "Laboratory"
          : item === "Users"
            ? "Staff & Logins"
            : item === "Activity"
              ? "History"
              : item;

  const canSeeReports = role === "Admin" || role === "Cashier";
  const canSeeActivity = role === "Admin";
  const canSeeFiles = !patient;
  const canSeeApprovals = !patient;
  const canSeeDepartments = !patient;
  const allowedDesks = scopeDesksByLocation(
    deskNames.filter((n) => canOpen(role, n)),
    location,
  );
  const canSeeOperations = !patient && allowedDesks.length > 0;
  const canSeeQrBooking = ["Patient", "Reception", "Doctor"].includes(role);
  const roleTiles: (
    | Area
    | "Approvals"
    | "Departments"
    | "Operations"
    | "QR Booking"
    | "Files"
    | "Reports"
    | "Activity"
  )[] = [
    ...(canSeeQrBooking ? (["QR Booking"] as const) : []),
    ...(canSeeApprovals ? (["Approvals"] as const) : []),
    ...(canSeeDepartments ? (["Departments"] as const) : []),
    ...(canSeeOperations ? (["Operations"] as const) : []),
    ...allowedAreas,
    ...(canSeeFiles ? (["Files"] as const) : []),
    ...(canSeeReports ? (["Reports"] as const) : []),
    ...(canSeeActivity ? (["Activity"] as const) : []),
  ];
  const locationTileAllow = allowedTileSetForLocation(location);
  const tabs = locationTileAllow
    ? roleTiles.filter((t) => locationTileAllow.has(t))
    : roleTiles;

  const shortcuts: Record<Role, Action[]> = {
    Admin: ["patient", "appointment", "bill"],
    Reception: ["patient", "appointment"],
    Doctor: ["consultation", "labOrder"],
    Nurse: ["vitals", "admit"],
    Pharmacy: ["stock"],
    Lab: ["labOrder"],
    Cashier: ["bill"],
    Patient: ["appointment"],
    Finance: ["bill"],
    Insurance: ["bill"],
    Dietitian: [],
    Kitchen: [],
    Housekeeping: [],
    Laundry: [],
    Maintenance: [],
    Security: [],
    Logistics: [],
    HR: [],
    SuperAdmin: [],
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Press Escape while inside a module to go straight back
  useEffect(() => {
    if (!section) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !detail && !form && !document.querySelector("dialog[open]")) {
        if (section === "Operations" && activeDesk) setActiveDesk(null);
        else selectSection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [section, activeDesk, detail, form]);

  function notify(title: string, body: string) {
    setToast(body);
    sendWebNotification(title, body);
  }

  function selectSection(
    next:
      | Area
      | "Approvals"
      | "Departments"
      | "Operations"
      | "QR Booking"
      | "Files"
      | "Reports"
      | "Activity"
      | null,
    keepDept?: string,
  ) {
    setSection(next);
    setActiveDesk(null);
    setView(next === "Admissions" ? "Board" : "List");
    setSegment("");
    setFilter("");
    setDoctorFilter("");
    setDeptFilter(keepDept ?? "");
    setQuery("");
    setDetail(null);
    window.scrollTo(0, 0);
  }

  function download(filename: string, report: string[][]) {
    downloadCsv(filename, report);
    setToast("CSV downloaded.");
  }

  const allStats = summary(db);
  const metricCards: [string, string | number][] = [];
  if (patient) {
    metricCards.push(
      ["Confirmed visits", visibleRows(db, "Appointments", role).filter((r) => r.data.status === "Confirmed").length],
      ["Published reports", visibleRows(db, "Lab", role).length],
      [
        "Balance due",
        money(
          visibleRows(db, "Billing", role)
            .filter((r) => r.data.kind === "Bill")
            .reduce((sum, r) => sum + due(r), 0),
        ),
      ],
    );
  } else {
    if (allowedAreas.includes("Patients")) metricCards.push(["Patients", db.Patients.length]);
    if (allowedAreas.includes("Appointments"))
      metricCards.push([
        "Confirmed visits",
        visibleRows(db, "Appointments", role).filter((r) => r.data.status === "Confirmed").length,
      ]);
    if (allowedAreas.includes("Admissions"))
      metricCards.push(["Beds occupied", `${allStats.occupied} / ${allStats.beds}`]);
    if (allowedAreas.includes("Billing"))
      metricCards.push(["Collected revenue", money(allStats.revenue)]);
    if (metricCards.length < 3 && allowedAreas.includes("Lab"))
      metricCards.push(["Pending labs", db.Lab.filter((r) => r.data.status === "Pending").length]);
    if (metricCards.length < 3 && allowedAreas.includes("Pharmacy"))
      metricCards.push([
        "Pending orders",
        db.Pharmacy.filter((r) => r.data.status === "Pending").length,
      ]);
    if (metricCards.length < 3 && allowedAreas.includes("Nursing"))
      metricCards.push(["Vitals recorded", db.Nursing.length]);
  }

  return (
    <main className="workspace min-h-dvh bg-[#fafafa] text-ink">
      {/* Slim Bahmni-style forest-green utility bar */}
      <header className="sticky top-0 z-20 flex h-13 items-center justify-between bg-forest-deep px-3 text-white shadow-sm sm:px-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => selectSection(null)}
            className="flex items-center gap-2 rounded px-2 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
            aria-label="niramio home"
          >
            <img
              src={`${import.meta.env.BASE_URL}niramio-logo.png`}
              alt="niramio"
              className="h-7 w-auto rounded bg-white px-1.5 py-0.5 object-contain"
            />
          </button>
          {section && (
            <button
              type="button"
              onClick={() => selectSection(null)}
              className="flex items-center gap-1.5 rounded bg-white/12 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <span className="inline-flex rotate-180">
                <Icon name="arrow" size={13} />
              </span>
              Back
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const result = await requestNotificationPermission();
              setNotifPerm(result);
              if (result === "granted") {
                sendWebNotification("niramio alerts enabled", "You will receive live updates here.");
                setToast("Web notifications enabled.");
              } else if (result === "denied") {
                setToast("Browser notifications are blocked in browser settings.");
              }
            }}
            aria-label={
              notifPerm === "granted" ? "Web notifications enabled" : "Enable web notifications"
            }
            title={notifPerm === "granted" ? "Notifications on" : "Enable notifications"}
            className={`relative grid size-9 place-items-center rounded border border-white/25 transition-colors hover:bg-white/15 ${
              notifPerm === "granted" ? "bg-white/20 text-white" : "bg-[#194430] text-white/85"
            }`}
          >
            <Icon name="bell" size={16} />
            {notifPerm === "granted" && (
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[#f5ebd9]" />
            )}
          </button>

          <select
            aria-label="Current location"
            value={location}
            onChange={(e) => {
              const nextLoc = e.target.value as LocationName;
              setLocation(nextLoc);
              setSection(null);
              setActiveDesk(null);
              setDetail(null);
              setFilter("");
              setQuery("");
              setToast(`Switched to ${nextLoc} — showing ${nextLoc} tiles & data.`);
            }}
            className="h-9 max-w-[145px] truncate rounded border border-white/25 bg-[#194430] px-2.5 text-xs font-medium text-white outline-none focus:border-white sm:max-w-none"
          >
            {locationsByRole[role].map((loc) => (
              <option key={loc} value={loc} className="bg-[#194430] text-white">
                {loc}
              </option>
            ))}
          </select>

          <div className="relative">
            <button
              type="button"
              onClick={() => setUserMenuOpen((open) => !open)}
              aria-expanded={userMenuOpen}
              aria-label="User menu"
              className="flex h-9 items-center gap-1.5 rounded bg-primary px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
            >
              <Icon name="people" size={16} />
              <Icon name="down" size={13} />
            </button>

            {userMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setUserMenuOpen(false)}
                />
                <div className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-lg bg-forest-deep text-sm text-white shadow-xl">
                  <div className="flex items-center gap-2.5 border-b border-white/15 px-4 py-3 font-semibold">
                    <Icon name="people" size={16} />
                    <span className="truncate">{person}</span>
                  </div>
                  <div className="flex items-center gap-2.5 border-b border-white/15 px-4 py-2.5 text-xs text-[#e5efe8]">
                    <Icon name="building" size={15} />
                    <span>{location}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onExit();
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-3 text-left font-medium text-white transition-colors hover:bg-white/10"
                  >
                    <Icon name="exit" size={16} />
                    Logout
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1140px] px-4 py-3.5 sm:px-6 sm:py-4">
        {d5ActiveHash && ["Finance", "Insurance", "Dietitian", "Kitchen", "Housekeeping", "Laundry", "Maintenance", "Security", "Logistics"].includes(role) ? (
          <D5RoleWorkspace role={role} location={location} />
        ) : deptFinanceOpen && ["Lab", "Doctor", "Nurse", "Pharmacy", "Radiology"].includes(role) ? (
          <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_6px_24px_rgba(37,42,38,0.05)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/55 px-5 py-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDeptFinanceOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas"
                >
                  <span className="inline-flex rotate-180">
                    <Icon name="arrow" size={14} />
                  </span>
                  Back
                </button>
                <div className="flex items-center gap-2.5">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
                    <Icon name="wallet" size={19} />
                  </span>
                  <div>
                    <h1 className="!text-lg font-bold leading-tight tracking-[-0.02em]">
                      Finance &amp; Billing
                    </h1>
                    <p className="text-xs text-muted">{locationDescription(location)}</p>
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
                <Icon name="building" size={13} />
                {location}
              </span>
            </div>
            <div className="p-5">
              <DepartmentFinancePanel department={role === "Doctor" ? "OPD" : role === "Nurse" ? "IPD" : role} />
            </div>
          </section>
        ) : section === null ? (
          <div className="mx-auto grid max-w-[1060px] gap-3">
            {/* Calm personalized header */}
            <div className="grid justify-items-center gap-1.5 text-center">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#c9d8c8] bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
                <Icon name="building" size={13} />
                {location}
                <span className="text-muted/70">·</span>
                <span className="font-medium text-muted">{locationDescription(location)}</span>
              </p>
              <h1 className="text-[clamp(1.35rem,2.2vw,1.7rem)] font-bold tracking-[-0.03em] text-ink">
                {patient ? `Welcome, ${db.Patients[0].name}` : `Welcome, ${person.split(" ")[0]}`}
              </h1>
            </div>

            {/* Quick attention pills (tap to jump straight in) */}
            {!patient && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {(() => {
                  const waiting = scopedApprovals.filter((a) => a.status === "Waiting").length;
                  return (
                    <button
                      type="button"
                      onClick={() => selectSection("Approvals")}
                      className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-all hover:-translate-y-0.5 ${
                        waiting > 0
                          ? "border-[#e5cfa9] bg-[#f9efe3] text-[#a45d19] hover:border-[#a45d19]"
                          : "border-line bg-white text-muted hover:border-primary hover:text-primary"
                      }`}
                    >
                      <Icon name="shield" size={14} />
                      {waiting > 0 ? `${waiting} approval${waiting === 1 ? "" : "s"} waiting` : "All approvals clear"}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => selectSection("Files")}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-white px-4 py-1.5 text-xs font-semibold text-muted transition-all hover:-translate-y-0.5 hover:border-primary hover:bg-primary-soft hover:text-primary"
                >
                  <Icon name="clock" size={14} />
                  {scopedFiles.length} {scopedFiles.length === 1 ? "file" : "files"} · 6-mo auto-delete
                </button>
              </div>
            )}

            {/* Quick tile search */}
            {tabs.length > 6 && (
              <div className="mx-auto w-full max-w-[340px]">
                <div className="flex h-10 items-center gap-2.5 rounded-full border border-line bg-white px-4 shadow-[0_2px_8px_rgba(37,42,38,0.04)] focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                  <Icon name="search" size={16} />
                  <input
                    type="search"
                    value={tileQuery}
                    onChange={(e) => setTileQuery(e.target.value)}
                    placeholder="Find a module…"
                    aria-label="Find a module"
                    className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-muted"
                  />
                  {tileQuery && (
                    <button
                      type="button"
                      onClick={() => setTileQuery("")}
                      aria-label="Clear search"
                      className="text-muted hover:text-ink"
                    >
                      <Icon name="close" size={14} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Clean centered 3-column square tile grid */}
            {(() => {
              const filteredTabs = tabs.filter((t) =>
                label(t).toLowerCase().includes(tileQuery.trim().toLowerCase()),
              );
              if (filteredTabs.length === 0) {
                return (
                  <div className="rounded-2xl border border-dashed border-line bg-white py-12 text-center text-sm text-muted">
                    No matching modules for &ldquo;{tileQuery}&rdquo;.
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {filteredTabs.map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => selectSection(tab)}
                      className="group flex min-h-[96px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-line bg-white px-2.5 py-2.5 text-center shadow-[0_2px_10px_rgba(37,42,38,0.04)] transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-[0_12px_24px_rgba(40,107,74,0.11)] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                    >
                      <TileArt name={tab} />
                      <strong className="text-[13px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                        {label(tab)}
                      </strong>
                    </button>
                  ))}
                  {["Lab", "Doctor", "Nurse", "Pharmacy", "Radiology"].includes(role) && (
                    <button
                      type="button"
                      onClick={() => setDeptFinanceOpen(true)}
                      className="group flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-white px-3 py-3.5 text-center shadow-[0_2px_10px_rgba(37,42,38,0.04)] transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-[0_12px_24px_rgba(40,107,74,0.11)] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                    >
                      <TileArt name="Billing" />
                      <strong className="text-[13px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                        Finance &amp; Billing
                      </strong>
                    </button>
                  )}
                </div>
              );
            })()}
            {patient && (
              <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_6px_24px_rgba(37,42,38,0.05)]">
                <D2PatientPortal actor={d2Actor} />
              </div>
            )}
            {["Finance", "Insurance", "Dietitian", "Kitchen", "Housekeeping", "Laundry", "Maintenance", "Security", "Logistics"].includes(role) && (
              <div className="mt-6">
                <D5RoleWorkspace role={role} location={location} />
              </div>
            )}
            {role === "Cashier" && (
              <div className="mt-6">
                <EnhancedCashierPanel role={role} />
              </div>
            )}
            {role === "HR" && (
              <div className="mt-4">
                <PlatformSuitePanel role="HR" defaultOpen />
              </div>
            )}
          </div>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_6px_24px_rgba(37,42,38,0.05)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/55 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
                    <Icon
                      name={
                        section === "Operations"
                          ? activeDesk
                            ? deskIcons[activeDesk]
                            : "building"
                          : section === "QR Booking"
                            ? "calendar"
                            : section === "Approvals"
                              ? "shield"
                              : section === "Departments"
                                ? "building"
                                : section === "Files"
                                  ? "file"
                                  : section === ("Finance & Billing" as any)
                                    ? "wallet"
                                    : pageIcon(section)
                      }
                      size={19}
                    />
                  </span>
                  <div>
                    <h1 className="!text-lg font-bold leading-tight tracking-[-0.02em]">
                      {section === "Operations" && activeDesk ? activeDesk : section === ("Finance & Billing" as any) ? "Finance & Billing" : label(section)}
                    </h1>
                    <p className="text-xs text-muted">{locationDescription(location)}</p>
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
                <Icon name="building" size={13} />
                {location}
              </span>
            </div>

            <Suspense
              fallback={
                <div role="status" className="p-8 text-sm text-muted">
                  Loading…
                </div>
              }
            >
            {section === "QR Booking" ? (
              <QrBookingPanel
                doctors={db.Doctors}
                location={location}
                defaultPatientName={patient ? db.Patients[0]?.name : undefined}
                approvals={approvals}
                onRequestConsultation={(pending) => {
                  const id = `APR-QR-${pending.bookingId.slice(-4)}`;
                  const today = new Date().toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  });
                  const newApproval: ApprovalItem = {
                    id,
                    title: `Consult request · ${pending.patientName} → ${pending.doctorName}`,
                    details: `${pending.reason} · ${pending.date} at ${pending.time} · Phone: ${pending.phone}${pending.notes ? ` · ${pending.notes}` : ""}`,
                    requestedBy: pending.patientName,
                    approver: pending.doctorName,
                    autoNextStep: "Unlocks payment for patient so they can confirm booking & receive login copy.",
                    status: "Waiting",
                    updatedAt: today,
                  };
                  setApprovals((prev) => [newApproval, ...prev]);
                  void createApprovalApi(newApproval);
                  onChange(db, `Consult approval requested · ${id} (${pending.patientName})`);
                  notify(
                    "New doctor consult request",
                    `${pending.patientName} requested ${pending.doctorName} on ${pending.date} at ${pending.time}. Review in Approvals.`,
                  );
                  return id;
                }}
                onConfirmed={(booking) => {
                  const patientIdNew = `PAT-QR-${booking.bookingId.slice(-4)}`;
                  const userIdNew = `USR-QR-${booking.bookingId.slice(-4)}`;
                  const billIdNew = `BIL-QR-${booking.bookingId.slice(-4)}`;
                  const nextDb: Store = {
                    ...db,
                    Patients: [
                      ...db.Patients,
                      {
                        id: patientIdNew,
                        name: booking.patientName,
                        data: {
                          email: booking.loginEmail,
                          phone: booking.phone,
                          dob: "1995-01-01",
                          blood: "Unknown",
                          allergies: booking.notes || "None reported",
                          conditions: "",
                          emergency: booking.phone,
                          insurance: "",
                          address: booking.location,
                          status: "Active",
                        },
                      },
                    ],
                    Users: [
                      ...db.Users,
                      {
                        id: userIdNew,
                        name: booking.patientName,
                        data: {
                          email: booking.loginEmail,
                          role: "Patient",
                          status: "Active",
                        },
                      },
                    ],
                    Appointments: [
                      ...db.Appointments,
                      {
                        id: booking.bookingId,
                        name: booking.reason,
                        data: {
                          patient: patientIdNew,
                          doctor: booking.doctorId,
                          date: booking.date,
                          time: booking.time,
                          status: "Confirmed",
                        },
                      },
                    ],
                    Billing: [
                      ...db.Billing,
                      {
                        id: billIdNew,
                        name: `QR Consultation · ${booking.doctorName}`,
                        data: {
                          kind: "Bill",
                          patient: patientIdNew,
                          total: String(booking.fee * 100),
                          paid: booking.paymentStatus === "Paid" ? String(booking.fee * 100) : "0",
                          items: `Consultation (${booking.reason}) — ${booking.fee}`,
                          date: booking.date,
                          status: booking.paymentStatus === "Paid" ? "Paid" : "Pending",
                        },
                      },
                    ],
                  };
                  onChange(
                    nextDb,
                    `QR Appointment booked · ${booking.bookingId} (${booking.patientName}) · Login created: ${booking.loginEmail}`,
                  );
                  void createQrBookingApi(booking);
                  notify(
                    "Appointment confirmed & login ready",
                    `${booking.bookingId} · Login: ${booking.loginEmail}`,
                  );
                }}
              />
            ) : section === ("Finance & Billing" as any) ? (
              <div className="p-5">
                <DepartmentFinancePanel department={role === "Doctor" ? "OPD" : role === "Nurse" ? "IPD" : role} />
              </div>
            ) : section === "Approvals" ? (
              <ApprovalsPanel
                items={scopedApprovals}
                role={role}
                onApprove={(id) => {
                  const item = approvals.find((a) => a.id === id);
                  const today = new Date().toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  });
                  setApprovals((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, status: "Approved", updatedAt: today } : a)),
                  );
                  if (item) {
                    onChange(db, `Approved ${item.id} · ${item.title}`);
                    void updateApprovalApi(id, "Approved", today, role, item.title);
                    notify("Approval completed", `Approved — ${item.autoNextStep}`);
                  }
                }}
                onSendBack={(id) => {
                  const item = approvals.find((a) => a.id === id);
                  const today = new Date().toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  });
                  setApprovals((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, status: "Sent back", updatedAt: today } : a)),
                  );
                  if (item) {
                    onChange(db, `Sent back ${item.id} · ${item.title}`);
                    void updateApprovalApi(id, "Sent back", today, role, item.title);
                    notify("Sent back", `Sent back ${item.id} for review.`);
                  }
                }}
                onCreate={(newItem) => {
                  setApprovals((prev) => [newItem, ...prev]);
                  onChange(db, `Requested approval · ${newItem.title}`);
                  void createApprovalApi(newItem);
                  notify("New approval request", `Sent to ${newItem.approver} for approval.`);
                }}
              />
            ) : section === "Departments" ? (
              <>
                {role === "Admin" && (
                  <LiveOnboardingPanel
                    mode="department"
                    onCreated={(msg) => setToast(msg)}
                  />
                )}
                <DepartmentsPanel
                role={role}
                location={location}
                onOpenModule={(mod, deptName) => {
                  const matched = deptName
                    ? specialties.find((s) =>
                        s.toLowerCase().includes(deptName.toLowerCase()) ||
                        deptName.toLowerCase().includes(s.toLowerCase()),
                      )
                    : undefined;
                  selectSection(mod, matched);
                  if (deptName && !matched) {
                    setToast(`Opened ${mod} for ${deptName}.`);
                  }
                }}
                onRequestApproval={(dept) => {
                  const today = new Date().toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  });
                  const newApproval: ApprovalItem = {
                    id: `APR-${Math.floor(200 + Math.random() * 800)}`,
                    title: `Service request · ${dept.name}`,
                    details: `Submitted from ${location} for ${dept.categoryName}.`,
                    requestedBy: role,
                    approver: "Supervisor",
                    autoNextStep: `Routes automatically to ${dept.name} queue once approved.`,
                    status: "Waiting",
                    updatedAt: today,
                  };
                  setApprovals((prev) => [newApproval, ...prev]);
                  void createApprovalApi(newApproval);
                  onChange(db, `Requested approval for ${dept.name}`);
                  selectSection("Approvals");
                  notify("Approval request sent", `Sent ${dept.name} request to Approvals.`);
                }}
              />
              </>
            ) : section === "Operations" ? (
              activeDesk === "Visit queue" ? (
                <D2OpdWorkspace actor={d2Actor} doctors={db.Doctors} />
              ) : activeDesk ? (
                <div className="p-4 sm:p-6">
                  <input
                    className={`${inputClass} mb-4 max-w-xs`}
                    type="search"
                    placeholder={`Search ${activeDesk.toLowerCase()}…`}
                    aria-label="Search records"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <Desk
                    key={activeDesk}
                    query={query}
                    exportRows={download}
                    role={role}
                    name={activeDesk}
                    db={db}
                    ops={ops}
                    onSave={(next, records, event) => {
                      setOps(records);
                      onChange(next, event);
                      notify("Updated", event);
                      setQuery("");
                    }}
                  />
                </div>
              ) : (
                <div className="grid gap-4 p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
                    <div>
                      <p className="text-sm font-semibold text-primary">
                        Operational desks &amp; specialty workflows
                      </p>
                      <p className="text-xs text-muted">
                        Open Operating rooms (OT), Emergency, Radiology, Blood bank, Visit queue,
                        Ambulance, Procurement, and more.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {(allowedDesks as DeskName[]).map((deskName) => (
                      <button
                        key={deskName}
                        type="button"
                        onClick={() => {
                          setActiveDesk(deskName);
                          setQuery("");
                        }}
                        className="group flex min-h-[104px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-line bg-white px-3 py-4 text-center shadow-[0_2px_8px_rgba(37,42,38,0.04)] transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary-soft/45 hover:shadow-[0_10px_20px_rgba(40,107,74,0.1)]"
                      >
                        <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-white">
                          <Icon name={deskIcons[deskName]} size={21} />
                        </span>
                        <strong className="text-[13px] font-semibold leading-tight text-ink">
                          {deskName === "Operating rooms" ? "Operating rooms (OT)" : deskName}
                        </strong>
                      </button>
                    ))}
                  </div>
                </div>
              )
            ) : section === "Files" ? (
              <FilesPanel
                files={scopedFiles}
                deletedCount={autoDeletedCount}
                role={role}
                onUpload={(newFile, contentBase64, mimeType) => {
                  const optimistic = { ...newFile, hasContent: Boolean(contentBase64) };
                  const { active, deleted } = pruneExpiredFiles([optimistic, ...files]);
                  setFiles(active);
                  if (deleted.length) {
                    setAutoDeletedCount((c) => c + deleted.length);
                  }
                  void uploadFileApi(newFile, location, contentBase64, mimeType);
                  onChange(db, `Uploaded file · ${newFile.name}`);
                  notify(
                    "File uploaded",
                    `${newFile.name} saved (auto-deletes on ${newFile.expiresAt}).`,
                  );
                }}
                onDelete={(id) => {
                  const removed = files.find((f) => f.id === id);
                  setFiles((prev) => prev.filter((f) => f.id !== id));
                  void deleteFileApi(id, role);
                  if (removed) {
                    onChange(db, `Deleted file · ${removed.name}`);
                    notify("File deleted", `Deleted ${removed.name}.`);
                  }
                }}
                onRunCleanup={() => {
                  void (async () => {
                    const serverDeleted = await cleanupFilesApi();
                    const { active, deleted } = pruneExpiredFiles(files);
                    const total = serverDeleted.length || deleted.length;
                    if (total > 0) {
                      setFiles(active);
                      setAutoDeletedCount((c) => c + total);
                      onChange(db, `Auto-deleted ${total} expired file(s) (> 6 months)`);
                      notify(
                        "6-month cleanup complete",
                        `Removed ${total} expired ${total === 1 ? "file" : "files"}.`,
                      );
                    } else {
                      setToast("All files are within the 6-month retention window.");
                    }
                  })();
                }}
              />
            ) : section === "Reports" ? (
              <div className="grid gap-5 p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2>Financial &amp; occupancy summary</h2>
                  <select
                    className="mini"
                    aria-label="Financial period"
                    value={days}
                    onChange={(e) => setDays(+e.target.value)}
                  >
                    <option value="1">Today</option>
                    <option value="7">Last 7 days</option>
                    <option value="30">Last 30 days</option>
                  </select>
                </div>
                <Reports db={db} stats={stats} />
              </div>
            ) : section === "Activity" ? (
              <div className="p-4 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2>Activity log</h2>
                  <input
                    className={`${inputClass} max-w-xs`}
                    type="search"
                    aria-label="Filter activity"
                    placeholder="Filter activity…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <ol className="divide-y divide-line rounded-xl border border-line">
                  {activity
                    .filter((a) =>
                      `${a.role} ${a.time} ${a.event}`.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((a, i) => (
                      <li className="flex flex-wrap items-center gap-3 p-3.5 text-sm" key={i}>
                        <span className="rounded-lg bg-primary-soft p-2 text-primary">
                          <Icon name="history" size={16} />
                        </span>
                        <div>
                          <strong>{a.event}</strong>
                          <p className="text-xs text-muted">{a.role}</p>
                        </div>
                        <span className="ml-auto text-xs text-muted">{a.time}</span>
                      </li>
                    ))}
                  <li className="hidden p-5 text-sm text-muted only:block">No activity yet.</li>
                </ol>
              </div>
            ) : area === "Patients" ? (
              <D2PatientWorkspace actor={d2Actor} />
            ) : (
              area && (
                <>
                  {area === "Users" && (role === "Admin" || role === "SuperAdmin" || role === "HR") && (
                    <div className="p-4 pb-0">
                      {(role === "Admin" || role === "SuperAdmin") && (
                        <LiveOnboardingPanel
                          mode="staff"
                          onCreated={(msg) => setToast(msg)}
                        />
                      )}
                      <PlatformSuitePanel role={role} />
                    </div>
                  )}
                  {area === "Admissions" && (
                    <div className="p-4 pb-0">
                      <D3ClinicalWorkspace actor={d2Actor} />
                    </div>
                  )}
                  {kinds && (
                    <div className="flex flex-wrap gap-1 border-b border-line bg-canvas/50 px-3 py-2">
                      {kinds.map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          aria-pressed={currentKind === kind}
                          className={`min-h-9 rounded-lg px-3 text-xs font-semibold ${
                            currentKind === kind
                              ? "bg-primary-soft text-primary"
                              : "text-muted hover:bg-white"
                          }`}
                          onClick={() => {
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
                      <h2 className="font-semibold">{pages[area].noun}</h2>
                      <p className="text-xs text-muted">
                        {filtered.length} of {rows.length} records
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="mini max-w-44"
                        type="search"
                        aria-label="Filter records"
                        placeholder="Search…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      {["Appointments", "Doctors", "Patients"].includes(area) && !patient && (
                        <select
                          className="mini"
                          aria-label="Filter by department"
                          value={deptFilter}
                          onChange={(e) => setDeptFilter(e.target.value)}
                        >
                          <option value="">All departments</option>
                          {specialties.map((spec) => (
                            <option key={spec} value={spec}>
                              {spec}
                            </option>
                          ))}
                        </select>
                      )}
                      {area === "Appointments" && !patient && (
                        <select
                          className="mini"
                          aria-label="Filter by doctor"
                          value={doctorFilter}
                          onChange={(e) => setDoctorFilter(e.target.value)}
                        >
                          <option value="">All doctors</option>
                          {db.Doctors.map((doc) => (
                            <option key={doc.id} value={doc.id}>
                              {doc.name}
                            </option>
                          ))}
                        </select>
                      )}
                      {statuses.length > 1 && (
                        <select
                          className="mini"
                          aria-label="Filter by status"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        >
                          <option value="">All statuses</option>
                          {statuses.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      )}
                      {(area === "Appointments" || currentKind === "Bed") && (
                        <button
                          type="button"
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
                            : "List"}
                        </button>
                      )}
                      {action && canAct(role, action) && (
                        <button
                          type="button"
                          className="btn action !min-h-9 !px-3 !py-1.5 !text-xs"
                          onClick={() => setForm({ action })}
                        >
                          <Icon name="plus" size={14} />
                          {actions[action]}
                        </button>
                      )}
                    </div>
                  </div>

                  {view === "Calendar" ? (
                    <Calendar db={db} rows={filtered} open={setDetail} />
                  ) : view === "Board" && currentKind === "Bed" ? (
                    <WardBoard rows={filtered} db={db} open={setDetail} />
                  ) : (
                    <RecordTable db={db} area={area} rows={filtered} onOpen={setDetail} />
                  )}
                </>
              )
            )}
            </Suspense>
          </section>
        )}

        <p className="hidden" />
      </div>

      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-4 z-10 flex w-[min(24rem,calc(100%-2rem))] items-center justify-between gap-2 rounded-xl border border-[#b9d4c7] bg-[#e3efe8] px-4 py-2 text-sm font-medium text-[#174a38] shadow-lg"
        >
          <span>{toast}</span>
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-lg"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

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
            canOpen(role, "Visit queue") &&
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
                  setToast("Patient checked in to visit queue.");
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
                if (destination && allowedAreas.includes(destination)) selectSection(destination);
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
  const [screen, setScreen] = useState<"landing" | "login" | "workspace">("landing");
  const [activeRole, setActiveRole] = useState<Role | null>(null);
  const [account, setAccount] = useState(demoEmail("Admin"));
  const [location, setLocation] = useState<LocationName>("OPD-1");
  const [ops, setOps] = useState(seedOperations);
  const [denied, setDenied] = useState<Restrictions>({});
  const [db, setDb] = useState(seedWorkspace);
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [activity, setActivity] = useState<Activity[]>([]);
  function log(role: Role, event: string) {
    setActivity((items) => [{ role, event, time: new Date().toLocaleString() }, ...items]);
    void logActivityApi(role, event);
  }
  function changeRole(role: Role | null) {
    if (role) {
      log(role, "Signed in");
      setScreen("workspace");
    } else if (activeRole) {
      log(activeRole, "Signed out");
      setScreen("login");
    }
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
  if (screen === "landing") {
    return (
      <Suspense fallback={<p role="status" className="p-8 text-sm text-muted">Loading…</p>}>
        <Landing
          onSignIn={() => {
            setScreen("login");
            window.scrollTo(0, 0);
          }}
        />
      </Suspense>
    );
  }
  return activeRole && screen === "workspace" ? (
    <Workspace
      role={activeRole}
      account={account}
      location={location}
      setLocation={setLocation}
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
    <Suspense fallback={<p role="status" className="p-8 text-sm text-muted">Opening sign-in…</p>}>
      <Login
        users={db.Users}
        onBack={() => {
          setScreen("landing");
          window.scrollTo(0, 0);
        }}
        onEnter={(role, email, selectedLocation) => {
          setAccount(email);
          setLocation(selectedLocation);
          changeRole(role);
        }}
        attempts={attempts}
        setAttempts={recordAttempts}
      />
    </Suspense>
  );
}
