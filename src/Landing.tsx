import { useState } from "react";
import { Brand, Icon, type IconName } from "./ui";

const stats = [
  { value: "24/7", label: "Connected care flow", tint: "bg-[#f5ebd9]" },
  { value: "100%", label: "Approval tracked", tint: "bg-[#e8f0e7]" },
  { value: "180d", label: "Auto file retention", tint: "bg-[#f7ece7]" },
  { value: "1 Page", label: "Simple tile workspace", tint: "bg-[#eceee8]" },
];

const services: {
  id: string;
  title: string;
  description: string;
  highlights: string[];
  icon: IconName;
}[] = [
  {
    id: "scheduling",
    title: "Appointments & Queue",
    description:
      "Smooth arrival booking and live queue flow that prevents double booking and keeps visits moving on time.",
    highlights: ["Conflict-free time slots", "Day, week & month views", "Instant queue status"],
    icon: "calendar",
  },
  {
    id: "records",
    title: "Clinical Records & Vitals",
    description:
      "Clear health timelines with structured notes, diagnoses, allergies, and readable vital-sign trends.",
    highlights: ["Unified visit history", "Structured observations", "Fast search & print"],
    icon: "pulse",
  },
  {
    id: "approvals",
    title: "Approvals & Auto-Steps",
    description:
      "One-tap approvals that automatically trigger the next step — notifying teams, releasing reports, or updating bills.",
    highlights: ["Plain-language queue", "One-tap approve/send back", "Logged audit trail"],
    icon: "shield",
  },
  {
    id: "diagnostics",
    title: "Laboratory & Pharmacy",
    description:
      "Track tests, publish clear reports, monitor batch expiry dates, and dispense orders accurately from one view.",
    highlights: ["Expiry warnings ahead of time", "Stock quantity updates", "Downloadable reports"],
    icon: "flask",
  },
];

const featureColumns: {
  title: string;
  subtitle: string;
  items: string[];
  featured?: boolean;
  icon: IconName;
}[] = [
  {
    title: "Daily Operations",
    subtitle: "Everything needed to keep everyday visits calm and organized.",
    icon: "calendar",
    items: [
      "Appointment scheduling",
      "Live visit queue",
      "Unified records timeline",
      "Ward & bed occupancy board",
      "Printable summaries",
      "Instant CSV export",
    ],
  },
  {
    title: "Core Platform",
    subtitle: "Simple tile-based workspace designed so anyone can use it easily.",
    icon: "grid",
    featured: true,
    items: [
      "Single-page tile navigation",
      "Clear Back button everywhere",
      "One-tap approval workflow",
      "Automatic next-step actions",
      "6-month file auto-deletion",
      "Zero cluttered menus",
    ],
  },
  {
    title: "Care & Finance",
    subtitle: "Connected clinical records, diagnostics, stock, and clear billing.",
    icon: "wallet",
    items: [
      "Vitals & trend tracking",
      "Laboratory reports",
      "Pharmacy stock & expiry alerts",
      "Itemized invoices & receipts",
      "Operational summaries",
      "Complete activity history",
    ],
  },
];

const faqs = [
  {
    q: "How does automatic file deletion after 6 months work?",
    a: "Every uploaded document is stamped with an expiry date 180 days (6 months) after upload. Expired files are removed automatically, and upcoming expiries are clearly marked in advance.",
  },
  {
    q: "Is the workspace complicated to learn?",
    a: "No. Everything lives on one clean tile-based page. Tap any tile to open it, complete your task with large, clearly labeled buttons, and tap Back when you are done.",
  },
  {
    q: "How does the approval system work?",
    a: "Requests wait in one simple Approvals queue showing what needs review, who approves it, and what happens automatically next. Once approved, the next step runs right away.",
  },
  {
    q: "Can we print or export records and reports?",
    a: "Yes. Invoices, receipts, lab reports, and summaries are formatted for clean printing and one-click CSV export.",
  },
];

const specialists = [
  {
    name: "Dr. Rohan Deshmukh",
    specialty: "Cardiology",
    experience: "14 years experience",
    image: "doctor-1.jpg",
  },
  {
    name: "Dr. Meera Nair",
    specialty: "Neurology",
    experience: "11 years experience",
    image: "doctor-2.jpg",
  },
  {
    name: "Dr. Vikram Patel",
    specialty: "Pediatrics",
    experience: "9 years experience",
    image: "doctor-3.jpg",
  },
  {
    name: "Dr. Anjali Verma",
    specialty: "Orthopedics",
    experience: "12 years experience",
    image: "doctor-4.jpg",
  },
];

export default function Landing({ onSignIn }: { onSignIn: () => void }) {
  const [activeService, setActiveService] = useState(services[0].id);
  const [activeDoctor, setActiveDoctor] = useState(1);
  const [openFaq, setOpenFaq] = useState(0);

  const currentService = services.find((s) => s.id === activeService) ?? services[0];

  return (
    <div id="top" className="min-h-dvh bg-canvas text-ink">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-line/80 bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-[1160px] items-center justify-between gap-4 px-5 sm:px-6">
          <a href="#top" aria-label="CarePoint home">
            <Brand />
          </a>

          <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
            <a href="#about" className="text-sm font-medium text-muted hover:text-primary">
              About
            </a>
            <a href="#services" className="text-sm font-medium text-muted hover:text-primary">
              Services
            </a>
            <a href="#capabilities" className="text-sm font-medium text-muted hover:text-primary">
              Modules
            </a>
            <a href="#faq" className="text-sm font-medium text-muted hover:text-primary">
              FAQ
            </a>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary"
          >
            Sign in <Icon name="external" size={14} />
          </button>
        </div>
      </header>

      <main>
        {/* Centered Hero */}
        <section className="relative overflow-hidden bg-[radial-gradient(ellipse_at_top,#e8f0e7_0%,#f5ebd9_45%,#faf9f5_80%)] px-5 pt-14 pb-16 sm:px-6 lg:pt-20 lg:pb-24">
          <div className="mx-auto grid max-w-[1040px] justify-items-center text-center">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-white/85 px-4 py-1.5 text-xs font-semibold text-primary shadow-[0_2px_8px_rgba(37,42,38,0.04)]">
              <span className="size-2 rounded-full bg-secondary" />
              Calm, connected hospital management
            </p>

            <h1 className="max-w-[780px] text-[clamp(2.35rem,5vw,4rem)] leading-[1.06] font-bold tracking-[-0.045em] text-ink">
              Trustworthy Care for Every{" "}
              <span className="text-primary">Visit &amp; Record</span>
            </h1>

            <p className="mt-5 max-w-[560px] text-[15px] leading-[1.7] text-muted sm:text-base">
              One simple, tile-based workspace for scheduling, records, approvals, diagnostics,
              pharmacy stock, and automatic 6-month document retention.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(40,107,74,0.2)] transition-all hover:-translate-y-0.5 hover:bg-primary-hover"
              >
                Open CarePoint <Icon name="external" size={15} />
              </button>
              <a
                href="#services"
                className="inline-flex min-h-12 items-center gap-2 rounded-full border border-line bg-white px-6 py-3 text-sm font-semibold text-ink transition-colors hover:border-primary hover:text-primary"
              >
                Explore Services <Icon name="external" size={15} />
              </a>
            </div>

            <div className="mt-12 w-full max-w-[860px] overflow-hidden rounded-[26px] border border-line bg-white p-4 shadow-[0_24px_60px_rgba(31,83,58,0.12)] sm:p-6">
              <div className="flex items-center justify-between rounded-2xl bg-forest-deep px-5 py-3.5 text-white">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Icon name="pulse" size={18} />
                  CarePoint Workspace
                </span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-[#e8f0e7]">
                  OPD-1 · Ground floor
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                {[
                  { label: "QR Booking", icon: "calendar" as IconName, tint: "bg-[#f7ece7] text-[#a65536]" },
                  { label: "Approvals", icon: "shield" as IconName, tint: "bg-[#f5ebd9] text-[#8c5a18]" },
                  { label: "Departments", icon: "building" as IconName, tint: "bg-primary-soft text-primary" },
                  { label: "Consultations", icon: "pulse" as IconName, tint: "bg-primary-soft text-primary" },
                  { label: "Laboratory", icon: "flask" as IconName, tint: "bg-primary-soft text-primary" },
                  { label: "Files", icon: "file" as IconName, tint: "bg-[#f5ebd9] text-[#8c5a18]" },
                ].map((tile) => (
                  <div
                    key={tile.label}
                    className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-line bg-canvas/55 px-4 py-6 text-center"
                  >
                    <span className={`grid size-12 place-items-center rounded-2xl ${tile.tint}`}>
                      <Icon name={tile.icon} size={22} />
                    </span>
                    <span className="text-sm font-semibold text-ink">{tile.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* About + Pastel Stats */}
        <section id="about" className="mx-auto max-w-[1160px] px-5 py-18 sm:px-6 lg:py-22">
          <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
            <div>
              <span className="inline-block rounded-full border border-line bg-white px-3.5 py-1 text-xs font-semibold text-muted">
                About CarePoint
              </span>
              <h2 className="mt-4 text-[clamp(1.85rem,3.2vw,2.65rem)] leading-[1.12] font-bold tracking-[-0.035em] text-ink">
                Dedicated to Simplicity, Every Step of the Way
              </h2>
              <p className="mt-4 max-w-[50ch] text-base leading-[1.7] text-muted">
                Designed without heavy sidebars or confusing menus. Anyone can open a tile, approve
                a step, upload a file, or check a schedule in just a couple of taps.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
              >
                Get Started <Icon name="arrow" size={16} />
              </button>
            </div>

            <div className="overflow-hidden rounded-[24px] bg-primary-soft p-8 sm:p-10">
              <div className="grid gap-4">
                <span className="grid size-12 place-items-center rounded-2xl bg-primary text-white">
                  <Icon name="shield" size={24} />
                </span>
                <h3 className="text-xl font-bold tracking-[-0.02em] text-ink">
                  Built-in automation with human approval
                </h3>
                <p className="text-sm leading-relaxed text-muted">
                  Every important handoff pauses cleanly for a simple one-tap approval, then
                  automatically moves the next step forward — zero manual chasing.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className={`rounded-[22px] p-6 text-center ${stat.tint}`}
              >
                <p className="text-[clamp(1.65rem,2.6vw,2.2rem)] font-bold tracking-[-0.03em] text-ink tabular-nums">
                  {stat.value}
                </p>
                <p className="mt-1 text-xs font-medium text-muted sm:text-sm">{stat.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Services Accordion */}
        <section id="services" className="bg-primary-soft/65 py-18 lg:py-22">
          <div className="mx-auto max-w-[1160px] px-5 sm:px-6">
            <div className="mx-auto max-w-[580px] text-center">
              <span className="inline-block rounded-full border border-line bg-white px-3.5 py-1 text-xs font-semibold text-muted">
                Services
              </span>
              <h2 className="mt-3 text-[clamp(1.85rem,3vw,2.55rem)] leading-[1.12] font-bold tracking-[-0.035em] text-ink">
                Our Core Services for You
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
                Select a service below to see how everything connects cleanly inside one screen.
              </p>
            </div>

            <div className="mt-12 grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
              <div className="grid gap-3">
                {services.map((service) => {
                  const active = service.id === activeService;
                  return (
                    <button
                      key={service.id}
                      type="button"
                      onClick={() => setActiveService(service.id)}
                      className={`rounded-[20px] p-5 text-left transition-all ${
                        active
                          ? "bg-primary text-white shadow-[0_14px_30px_rgba(40,107,74,0.2)]"
                          : "border border-line bg-white text-ink hover:border-primary/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-base font-semibold">{service.title}</span>
                        <Icon name={service.icon} size={18} />
                      </div>
                      {active && (
                        <p className="mt-2.5 text-sm leading-relaxed text-[#e5efe8]">
                          {service.description}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-[26px] border border-line bg-white p-8 shadow-[0_12px_32px_rgba(37,42,38,0.05)] sm:p-10">
                <span className="grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary">
                  <Icon name={currentService.icon} size={28} />
                </span>
                <h3 className="mt-5 text-2xl font-bold tracking-[-0.025em] text-ink">
                  {currentService.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">
                  {currentService.description}
                </p>
                <ul className="mt-6 grid gap-2.5">
                  {currentService.highlights.map((h) => (
                    <li key={h} className="flex items-center gap-2.5 text-sm font-medium text-ink">
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                        <Icon name="shield" size={12} />
                      </span>
                      {h}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Column Feature Tiers */}
        <section id="capabilities" className="mx-auto max-w-[1160px] px-5 py-18 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-[580px] text-center">
            <span className="inline-block rounded-full border border-line bg-white px-3.5 py-1 text-xs font-semibold text-muted">
              Workspace Modules
            </span>
            <h2 className="mt-3 text-[clamp(1.85rem,3vw,2.55rem)] leading-[1.12] font-bold tracking-[-0.035em] text-ink">
              Complete Capabilities, Zero Clutter
            </h2>
          </div>

          <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-3">
            {featureColumns.map((col) => (
              <div
                key={col.title}
                className={`flex flex-col rounded-[26px] p-7 sm:p-8 ${
                  col.featured
                    ? "bg-primary text-white shadow-[0_18px_40px_rgba(40,107,74,0.22)] lg:-my-3 lg:py-11"
                    : "bg-primary-soft/80 text-ink"
                }`}
              >
                <span
                  className={`grid size-12 place-items-center rounded-2xl ${
                    col.featured ? "bg-white/15 text-white" : "bg-white text-primary"
                  }`}
                >
                  <Icon name={col.icon} size={22} />
                </span>
                <h3 className="mt-5 text-xl font-bold tracking-[-0.02em]">{col.title}</h3>
                <p
                  className={`mt-2 text-sm leading-relaxed ${
                    col.featured ? "text-[#e5efe8]" : "text-muted"
                  }`}
                >
                  {col.subtitle}
                </p>

                <ul className="mt-6 grid gap-3 text-sm">
                  {col.items.map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <span
                        className={`size-2 shrink-0 rounded-full ${
                          col.featured ? "bg-[#f5ebd9]" : "bg-primary"
                        }`}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                {col.featured && (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="mt-8 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#f5ebd9] px-5 py-3 text-sm font-semibold text-ink transition-colors hover:bg-white"
                  >
                    Open Workspace <Icon name="external" size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Specialists Showcase */}
        <section id="specialists" className="mx-auto max-w-[1160px] px-5 py-18 sm:px-6 lg:py-22">
          <div className="mx-auto max-w-[580px] text-center">
            <span className="inline-block rounded-full border border-line bg-white px-3.5 py-1 text-xs font-semibold text-muted">
              Specialists
            </span>
            <h2 className="mt-3 text-[clamp(1.85rem,3vw,2.55rem)] leading-[1.12] font-bold tracking-[-0.035em] text-ink">
              Experienced Specialists Ready to Help
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
              Compassionate care across key departments, supported by clear records and smooth
              scheduling.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-5">
            {specialists.map((doc, i) => {
              const selected = activeDoctor === i;
              return (
                <button
                  key={doc.name}
                  type="button"
                  onClick={() => setActiveDoctor(i)}
                  className={`group overflow-hidden rounded-[22px] border text-left transition-all duration-200 hover:-translate-y-0.5 ${
                    selected
                      ? "border-primary bg-primary text-white shadow-[0_16px_34px_rgba(40,107,74,0.22)]"
                      : "border-line bg-white text-ink shadow-[0_4px_16px_rgba(37,42,38,0.04)] hover:border-primary/50"
                  }`}
                >
                  <div className="aspect-[4/4.3] w-full overflow-hidden bg-[#f4f6f3]">
                    <img
                      src={`${import.meta.env.BASE_URL}${doc.image}`}
                      alt={`${doc.name}, ${doc.specialty}`}
                      className="size-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-4 sm:p-5">
                    <p
                      className={`text-xs font-semibold ${
                        selected ? "text-[#f5ebd9]" : "text-primary"
                      }`}
                    >
                      {doc.specialty}
                    </p>
                    <h3 className="mt-1 text-sm font-bold tracking-[-0.015em] sm:text-base">
                      {doc.name}
                    </h3>
                    <p
                      className={`mt-1 text-xs ${
                        selected ? "text-[#d9e6dc]" : "text-muted"
                      }`}
                    >
                      {doc.experience}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* FAQ Accordion */}
        <section id="faq" className="bg-white py-18 lg:py-22">
          <div className="mx-auto max-w-[760px] px-5 sm:px-6">
            <div className="text-center">
              <span className="inline-block rounded-full border border-line bg-canvas px-3.5 py-1 text-xs font-semibold text-muted">
                FAQ
              </span>
              <h2 className="mt-3 text-[clamp(1.85rem,3vw,2.45rem)] leading-[1.12] font-bold tracking-[-0.035em] text-ink">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="mt-10 grid gap-3">
              {faqs.map((faq, i) => {
                const open = openFaq === i;
                return (
                  <div
                    key={faq.q}
                    className={`rounded-[18px] border transition-colors ${
                      open
                        ? "border-primary/30 bg-primary-soft/60"
                        : "border-line bg-canvas/60"
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenFaq(open ? -1 : i)}
                      className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-ink sm:text-[15px]"
                    >
                      <span>{faq.q}</span>
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-full transition-colors ${
                          open ? "bg-primary text-white" : "bg-white text-muted"
                        }`}
                      >
                        <Icon name={open ? "close" : "plus"} size={15} />
                      </span>
                    </button>
                    {open && (
                      <p className="px-5 pb-5 text-sm leading-relaxed text-muted">{faq.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Dark Forest Closing Banner */}
        <section className="mx-auto max-w-[1060px] px-5 py-16 sm:px-6 lg:py-20">
          <div className="grid justify-items-center rounded-[28px] bg-forest-deep px-6 py-14 text-center text-white shadow-[0_20px_50px_rgba(31,83,58,0.2)] sm:px-12">
            <p className="text-xs font-semibold tracking-[0.1em] text-[#e5efe8] uppercase">
              Ready to begin?
            </p>
            <h2 className="mt-3 max-w-[540px] text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.15] font-bold tracking-[-0.03em]">
              Simple, Automated &amp; <span className="italic font-medium">Calm</span> Hospital Care
            </h2>
            <p className="mt-3 max-w-[46ch] text-sm leading-relaxed text-[#d9e6dc]">
              Sign in to explore the single-page tile workspace with approvals and 6-month
              automatic file retention.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#f5ebd9] px-7 py-3 text-sm font-semibold text-ink transition-colors hover:bg-white"
            >
              Sign in now <Icon name="external" size={15} />
            </button>
          </div>
        </section>
      </main>

      {/* Full Multi-Column Footer */}
      <footer className="border-t border-line bg-[linear-gradient(180deg,#e8f0e7_0%,#dbe8da_100%)] text-ink">
        <div className="mx-auto grid max-w-[1160px] gap-10 px-5 py-14 sm:px-6 md:grid-cols-3 md:items-start">
          {/* Left: Address & Hours */}
          <div className="grid gap-3 text-center md:text-left">
            <h3 className="text-xs font-semibold tracking-[0.1em] text-primary uppercase">
              Address
            </h3>
            <p className="text-sm leading-relaxed text-muted">
              CarePoint Health Center
              <br />
              24 Greenway Avenue, Central District
              <br />
              Hyderabad, TS 500034
            </p>
            <p className="text-xs font-medium text-muted">
              Open daily · 24/7 emergency support
            </p>
          </div>

          {/* Center: Brand + Helpline + CTAs */}
          <div className="grid justify-items-center gap-4 text-center">
            <Brand />
            <div className="grid gap-1">
              <span className="text-xs font-semibold tracking-[0.08em] text-muted uppercase">
                Contact Us
              </span>
              <a
                href="tel:+914041238900"
                className="text-xl font-bold tracking-[-0.02em] text-ink hover:text-primary"
              >
                +91 40 4123 8900
              </a>
              <span className="text-xs text-muted">hello@carepoint.example</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#f5ebd9] px-5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-white"
              >
                Book Visit
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
              >
                Sign in
              </button>
            </div>
          </div>

          {/* Right: Quick Links */}
          <div className="grid gap-3 text-center md:justify-items-end md:text-right">
            <h3 className="text-xs font-semibold tracking-[0.1em] text-primary uppercase">
              Quick Links
            </h3>
            <ul className="grid gap-2 text-sm text-muted">
              <li>
                <a href="#about" className="hover:text-primary">
                  About Us
                </a>
              </li>
              <li>
                <a href="#services" className="hover:text-primary">
                  Our Services
                </a>
              </li>
              <li>
                <a href="#capabilities" className="hover:text-primary">
                  Modules
                </a>
              </li>
              <li>
                <a href="#specialists" className="hover:text-primary">
                  Specialists
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:text-primary">
                  FAQ
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#c9d8c8]">
          <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs text-muted sm:px-6">
            <span>© {new Date().getFullYear()} CarePoint. All rights reserved.</span>
            <span>6-month automatic file retention policy</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
