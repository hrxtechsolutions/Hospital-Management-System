import { useState, type FormEvent } from "react";
import type { ApprovalItem, ApprovalStatus } from "./approvals";
import type { Role } from "./demo-auth";
import { Icon } from "./ui";

const approverOptions = [
  "Consult Doctor",
  "Lab Lead",
  "Pharmacy Lead",
  "Billing / Cashier",
  "Supervisor",
];

function badgeStyle(status: ApprovalStatus): string {
  if (status === "Approved") return "bg-primary-soft text-[#2f7651]";
  if (status === "Sent back") return "bg-[#faeae9] text-[#b33d37]";
  return "bg-[#f9efe3] text-[#a45d19]";
}

export default function ApprovalsPanel({
  items,
  role,
  onApprove,
  onSendBack,
  onCreate,
}: {
  items: ApprovalItem[];
  role: Role;
  onApprove: (id: string) => void;
  onSendBack: (id: string) => void;
  onCreate: (item: ApprovalItem) => void;
}) {
  const [filter, setFilter] = useState<"All" | ApprovalStatus>("All");
  const [adding, setAdding] = useState(false);

  const visible = items.filter((item) => filter === "All" || item.status === filter);
  const waitingCount = items.filter((item) => item.status === "Waiting").length;

  function submitNew(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    const details = String(data.get("details") ?? "").trim();
    const approver = String(data.get("approver") ?? "Consult Doctor");
    const autoNextStep = String(data.get("autoNextStep") ?? "").trim();
    if (!title) return;
    onCreate({
      id: `APR-${Math.floor(200 + Math.random() * 800)}`,
      title,
      details: details || "Sent for quick approval.",
      requestedBy: role,
      approver,
      autoNextStep: autoNextStep || "Continues automatically once approved.",
      status: "Waiting",
      updatedAt: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    });
    setAdding(false);
    setFilter("Waiting");
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-1">
          <p className="text-sm font-semibold text-primary">
            Simple approval &amp; auto-step queue
          </p>
          <p className="text-sm text-muted">
            {waitingCount > 0
              ? `${waitingCount} ${waitingCount === 1 ? "item is" : "items are"} waiting. Tap Approve and the next step runs automatically.`
              : "All caught up. Nothing is waiting for approval."}
          </p>
        </div>
        <button
          type="button"
          className="btn action !min-h-11"
          onClick={() => setAdding((open) => !open)}
        >
          <Icon name={adding ? "close" : "plus"} size={16} />
          {adding ? "Cancel" : "Send for approval"}
        </button>
      </div>

      {adding && (
        <form
          onSubmit={submitNew}
          className="workflow grid gap-4 rounded-xl border border-line bg-canvas/50 p-4 sm:grid-cols-2"
        >
          <label className="sm:col-span-2">
            What needs approval?
            <input name="title" required placeholder="e.g. X-ray referral for Rahul" />
          </label>
          <label>
            Who should approve?
            <select name="approver" defaultValue="Consult Doctor">
              {approverOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label>
            What happens automatically after approval?
            <input name="autoNextStep" placeholder="e.g. Books slot & notifies patient" />
          </label>
          <label className="sm:col-span-2">
            Short note (optional)
            <input name="details" placeholder="Add a simple one-line note" />
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn !min-h-11" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="submit" className="btn action !min-h-11">
              Submit request
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        {(["All", "Waiting", "Approved", "Sent back"] as const).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={filter === status}
            onClick={() => setFilter(status)}
            className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${
              filter === status
                ? "bg-primary text-white"
                : "border border-line bg-white text-muted hover:bg-primary-soft hover:text-primary"
            }`}
          >
            {status} ·{" "}
            {status === "All"
              ? items.length
              : items.filter((i) => i.status === status).length}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="grid justify-items-center gap-2 py-10 text-center text-muted">
          <Icon name="shield" size={28} />
          <p className="font-semibold text-ink">Nothing here right now</p>
          <p className="text-sm">Choose another filter or send a new request for approval.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {visible.map((item) => (
            <article
              key={item.id}
              className="grid gap-4 rounded-xl border border-line bg-white p-4 sm:p-5 lg:grid-cols-[1fr_auto] lg:items-center"
            >
              <div className="grid gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${badgeStyle(item.status)}`}
                  >
                    <Icon
                      name={item.status === "Approved" ? "shield" : "clock"}
                      size={13}
                    />
                    {item.status}
                  </span>
                  <span className="text-xs text-muted">
                    {item.id} · From {item.requestedBy} → Approver:{" "}
                    <strong className="text-ink">{item.approver}</strong>
                  </span>
                </div>
                <h3 className="text-base font-semibold text-ink">{item.title}</h3>
                <p className="text-sm text-muted">{item.details}</p>
                <p className="text-xs font-medium text-primary">
                  Auto next step: {item.autoNextStep}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {item.status === "Waiting" ? (
                  <>
                    <button
                      type="button"
                      className="btn action !min-h-11 !px-5"
                      onClick={() => onApprove(item.id)}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="btn !min-h-11 !px-4 text-[#b33d37] hover:bg-[#faeae9] hover:text-[#b33d37]"
                      onClick={() => onSendBack(item.id)}
                    >
                      Send back
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-muted">Updated {item.updatedAt}</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
