import type { ReactNode } from "react";

export type BadgeTone = "ok" | "warn" | "err" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  ok: "bg-primary-soft text-primary border-primary/20",
  warn: "bg-secondary-soft text-secondary border-secondary/25",
  err: "bg-[#f8e7e6] text-error border-error/25",
  neutral: "bg-canvas text-muted border-line",
};

export function statusTone(status: string): BadgeTone {
  const s = String(status || "").toLowerCase();
  if (["approved", "active", "hired", "open", "completed"].includes(s)) return "ok";
  if (["pending", "pendingapproval", "pendingreview", "interview", "applied"].includes(s)) {
    return "warn";
  }
  if (["rejected", "flagged", "revoked", "denied", "expired", "locked"].includes(s)) {
    return "err";
  }
  return "neutral";
}

export function StatusBadge({ status, tone }: { status: string; tone?: BadgeTone }) {
  const cls = TONE_CLASSES[tone ?? statusTone(status)];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap ${cls}`}
    >
      {status}
    </span>
  );
}

export function FeedbackBanner({
  feedback,
  onDismiss,
}: {
  feedback: { kind: "ok" | "err"; text: string } | null;
  onDismiss?: () => void;
}) {
  if (!feedback) return null;
  const cls =
    feedback.kind === "ok"
      ? "border-primary/30 bg-primary-soft text-forest-deep"
      : "border-error/30 bg-[#f8e7e6] text-error";
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${cls}`}
    >
      <span className="leading-relaxed">{feedback.text}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 text-xs font-semibold underline opacity-80 hover:opacity-100"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-white p-4 shadow-[0_1px_2px_rgba(37,42,38,0.03)]">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-line/70 pb-2.5">
        <div>
          <h4 className="text-sm font-semibold text-ink">{title}</h4>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-lg border border-dashed border-line bg-canvas/70 px-4 py-6 text-center">
      <p className="text-xs font-semibold text-ink">{title}</p>
      <p className="mt-1 text-xs text-muted">{description}</p>
    </div>
  );
}

export const INPUT_CLS =
  "h-10 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none transition-colors focus:border-primary";

export const TEXTAREA_CLS =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none transition-colors focus:border-primary";

export const PRIMARY_BTN_CLS =
  "inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-9";

export const SECONDARY_BTN_CLS =
  "inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-9";
