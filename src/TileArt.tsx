import type { ReactNode } from "react";

type ArtKey =
  | "QR Booking"
  | "Approvals"
  | "Departments"
  | "Appointments"
  | "Patients"
  | "Doctors"
  | "Consultations"
  | "Nursing"
  | "Lab"
  | "Pharmacy"
  | "Admissions"
  | "Billing"
  | "Files"
  | "Reports"
  | "Operations"
  | "Users"
  | "Activity";

const art: Record<ArtKey, { bg: string; svg: ReactNode }> = {
  "QR Booking": {
    bg: "#f7ece7",
    svg: (
      <>
        <rect x="11" y="9" width="26" height="30" rx="5" fill="#fff" stroke="#b76e4e" strokeWidth="1.6" />
        <rect x="15" y="13" width="7" height="7" rx="1.2" fill="#286b4a" />
        <rect x="26" y="13" width="7" height="7" rx="1.2" fill="#b76e4e" />
        <rect x="15" y="24" width="7" height="7" rx="1.2" fill="#b76e4e" />
        <rect x="26" y="24" width="3" height="3" rx="0.6" fill="#286b4a" />
        <rect x="30" y="28" width="3" height="3" rx="0.6" fill="#252a26" />
        <circle cx="36" cy="36" r="6" fill="#286b4a" />
        <path d="M33.5 36l1.8 1.8 3.4-3.4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  Approvals: {
    bg: "#f5ebd9",
    svg: (
      <>
        <path d="M24 8l13 5v11c0 8.5-5.6 14.5-13 17-7.4-2.5-13-8.5-13-17V13l13-5z" fill="#fff" stroke="#a45d19" strokeWidth="1.6" />
        <path d="M24 12l9 3.5v8.2c0 5.9-3.8 10.3-9 12.1-5.2-1.8-9-6.2-9-12.1v-8.2L24 12z" fill="#286b4a" />
        <path d="M19.5 24l3.2 3.2 6-6.2" stroke="#f5ebd9" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  Departments: {
    bg: "#e8f0e7",
    svg: (
      <>
        <rect x="10" y="14" width="28" height="24" rx="4" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <rect x="18" y="8" width="12" height="8" rx="2" fill="#286b4a" />
        <path d="M24 10v4M22 12h4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="15" y="21" width="5" height="5" rx="1" fill="#e8f0e7" stroke="#286b4a" strokeWidth="1.2" />
        <rect x="28" y="21" width="5" height="5" rx="1" fill="#e8f0e7" stroke="#286b4a" strokeWidth="1.2" />
        <rect x="21" y="29" width="6" height="9" rx="1.5" fill="#b76e4e" />
      </>
    ),
  },
  Appointments: {
    bg: "#e8f0e7",
    svg: (
      <>
        <rect x="9" y="12" width="30" height="26" rx="5" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <path d="M9 19h30" stroke="#286b4a" strokeWidth="1.6" />
        <rect x="16" y="8" width="3" height="7" rx="1.5" fill="#286b4a" />
        <rect x="29" y="8" width="3" height="7" rx="1.5" fill="#286b4a" />
        <circle cx="17" cy="25" r="2" fill="#b76e4e" />
        <circle cx="24" cy="25" r="2" fill="#e8f0e7" />
        <circle cx="31" cy="25" r="2" fill="#e8f0e7" />
        <path d="M18 32l2.2 2.2 4.3-4.2" stroke="#286b4a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  Patients: {
    bg: "#f5ebd9",
    svg: (
      <>
        <circle cx="24" cy="17" r="7" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <circle cx="24" cy="16" r="4" fill="#b76e4e" opacity="0.22" />
        <path d="M11 36c0-6.8 5.8-11 13-11s13 4.2 13 11" fill="#286b4a" />
        <circle cx="35" cy="16" r="4.5" fill="#f7ece7" stroke="#b76e4e" strokeWidth="1.4" />
        <path d="M35 14v4M33 16h4" stroke="#b76e4e" strokeWidth="1.4" strokeLinecap="round" />
      </>
    ),
  },
  Doctors: {
    bg: "#e8f0e7",
    svg: (
      <>
        <circle cx="24" cy="15" r="6" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <path d="M12 37c0-6.5 5.4-11 12-11s12 4.5 12 11" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <path d="M19 26v5a5 5 0 0010 0v-5" stroke="#b76e4e" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <circle cx="29" cy="24" r="2.2" fill="#286b4a" />
      </>
    ),
  },
  Consultations: {
    bg: "#f5ebd9",
    svg: (
      <>
        <rect x="11" y="8" width="26" height="32" rx="4" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <rect x="18" y="6" width="12" height="5" rx="2" fill="#b76e4e" />
        <path d="M16 19h16M16 25h12M16 31h9" stroke="#286b4a" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="33" cy="31" r="4.5" fill="#286b4a" />
        <path d="M31.2 31l1.2 1.2 2.4-2.4" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
      </>
    ),
  },
  Nursing: {
    bg: "#e8f0e7",
    svg: (
      <>
        <path d="M24 37s-13-7.6-13-16.5C11 15 15 11 19.5 11c2.4 0 3.9 1.3 4.5 2.6.6-1.3 2.1-2.6 4.5-2.6C33 11 37 15 37 20.5 37 29.4 24 37 24 37z" fill="#fff" stroke="#b76e4e" strokeWidth="1.6" />
        <path d="M14 23h5l2.5-5 4 10 2.5-5H34" stroke="#286b4a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    ),
  },
  Lab: {
    bg: "#eceee8",
    svg: (
      <>
        <path d="M19 10h10M21 10v8l-7 13a4 4 0 003.5 6h13a4 4 0 003.5-6l-7-13v-8" fill="#fff" stroke="#286b4a" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M16.5 27h15l2.2 4a2.5 2.5 0 01-2.2 3.7H16.5A2.5 2.5 0 0114.3 31l2.2-4z" fill="#286b4a" opacity="0.88" />
        <circle cx="22" cy="30" r="1.4" fill="#f5ebd9" />
        <circle cx="27" cy="32" r="1.1" fill="#f5ebd9" />
      </>
    ),
  },
  Pharmacy: {
    bg: "#f7ece7",
    svg: (
      <>
        <rect x="13" y="15" width="16" height="22" rx="4" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <rect x="16" y="10" width="10" height="5" rx="1.5" fill="#b76e4e" />
        <path d="M21 22v8M17 26h8" stroke="#286b4a" strokeWidth="2" strokeLinecap="round" />
        <rect x="27" y="25" width="11" height="6" rx="3" transform="rotate(-32 32.5 28)" fill="#b76e4e" />
      </>
    ),
  },
  Admissions: {
    bg: "#e8f0e7",
    svg: (
      <>
        <path d="M9 35V16M39 35V24a4 4 0 00-4-4H20v9M9 29h30" stroke="#286b4a" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <rect x="12" y="21" width="7" height="5" rx="2" fill="#b76e4e" />
        <rect x="20" y="21" width="17" height="7" rx="2.5" fill="#fff" stroke="#286b4a" strokeWidth="1.4" />
      </>
    ),
  },
  Billing: {
    bg: "#f7ece7",
    svg: (
      <>
        <rect x="9" y="13" width="30" height="22" rx="4.5" fill="#fff" stroke="#b76e4e" strokeWidth="1.6" />
        <rect x="9" y="18" width="30" height="5" fill="#286b4a" />
        <rect x="14" y="27" width="9" height="4" rx="1" fill="#f5ebd9" stroke="#b76e4e" strokeWidth="1" />
        <circle cx="32" cy="29" r="3" fill="#b76e4e" opacity="0.7" />
      </>
    ),
  },
  Files: {
    bg: "#f5ebd9",
    svg: (
      <>
        <path d="M12 10h16l8 8v20a2 2 0 01-2 2H12a2 2 0 01-2-2V12a2 2 0 012-2z" fill="#fff" stroke="#8c5a18" strokeWidth="1.6" />
        <path d="M28 10v8h8" fill="#f5ebd9" stroke="#8c5a18" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M15 24h14M15 29h10" stroke="#286b4a" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="35" cy="34" r="5.5" fill="#286b4a" />
        <path d="M35 31v3l2 1.2" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
      </>
    ),
  },
  Reports: {
    bg: "#f7ece7",
    svg: (
      <>
        <rect x="10" y="10" width="28" height="28" rx="4" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <rect x="15" y="26" width="5" height="8" rx="1.2" fill="#e8f0e7" stroke="#286b4a" strokeWidth="1.2" />
        <rect x="22" y="20" width="5" height="14" rx="1.2" fill="#b76e4e" />
        <rect x="29" y="15" width="5" height="19" rx="1.2" fill="#286b4a" />
      </>
    ),
  },
  Operations: {
    bg: "#f7ece7",
    svg: (
      <>
        <rect x="9" y="13" width="30" height="24" rx="4.5" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <path d="M18 13V9a2 2 0 012-2h8a2 2 0 012 2v4" stroke="#b76e4e" strokeWidth="1.8" fill="none" />
        <path d="M24 19v12M18 25h12" stroke="#b76e4e" strokeWidth="2.4" strokeLinecap="round" />
      </>
    ),
  },
  Users: {
    bg: "#e8f0e7",
    svg: (
      <>
        <circle cx="19" cy="18" r="5" fill="#fff" stroke="#286b4a" strokeWidth="1.6" />
        <path d="M10 35c0-5 4-8.5 9-8.5s9 3.5 9 8.5" fill="#286b4a" />
        <circle cx="31" cy="19" r="4" fill="#f5ebd9" stroke="#b76e4e" strokeWidth="1.5" />
        <path d="M26 35c.5-4 3-6.5 7-6.5 3.3 0 5.5 2 6 6.5" fill="#b76e4e" opacity="0.88" />
      </>
    ),
  },
  Activity: {
    bg: "#f5ebd9",
    svg: (
      <>
        <circle cx="24" cy="24" r="14" fill="#fff" stroke="#a45d19" strokeWidth="1.6" />
        <path d="M24 15v9l6 3.5" stroke="#286b4a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="24" r="2.2" fill="#b76e4e" />
      </>
    ),
  },
};

export default function TileArt({ name }: { name: string }) {
  const entry = art[name as ArtKey] ?? art.Departments;
  return (
    <span
      className="grid size-13 place-items-center rounded-2xl transition-transform duration-150 group-hover:scale-105"
      style={{ backgroundColor: entry.bg }}
      aria-hidden="true"
    >
      <svg width="42" height="42" viewBox="0 0 48 48" fill="none">
        {entry.svg}
      </svg>
    </span>
  );
}
