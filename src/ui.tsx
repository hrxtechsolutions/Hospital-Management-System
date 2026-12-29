import { useRef, useEffect, type ReactNode } from "react";
const paths = {
  bell: "M6 9a6 6 0 1 1 12 0c0 5 2 6 2 8H4c0-2 2-3 2-8m4 11q2 2 4 0",
  panel: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M9 4v16",
  down: "m6 9 6 6 6-6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2",
  settings:
    "M9 4l1-2h4l1 2 2 1 2-.3 2 3.5-1.5 2v3.6l1.5 2-2 3.5-2-.3-2 1-1 2h-4l-1-2-2-1-2 .3-2-3.5 1.5-2v-3.6L3 8.2l2-3.5L7 5ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0",
  box: "M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
  cross: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z",
  print: "M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6Zm11-2h1",
  drop: "M12 2C10 6 5 10 5 14a7 7 0 1 0 14 0c0-4-5-8-7-12Z",
  vehicle:
    "M3 17V6h12v11H9m6-8h4l3 4v4h-1m-14 2a2 2 0 1 1 0-4 2 2 0 1 1 0 4Zm12 0a2 2 0 1 1 0-4 2 2 0 1 1 0 4ZM9 8v4m-2-2h4",
  building: "M3 21h18M5 21V4h14v17M10 21v-5h4v5M9 8h1m4 0h1m-6 4h1m4 0h1",

  doctor:
    "M4 3v5a5 5 0 0 0 10 0V3M3 3h3m6 0h3M9 13v2a5 5 0 0 0 10 0v-3m2-2a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  flask: "M9 3h6m-5 0v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8",
  capsule: "M5 19a5 5 0 0 1 0-7l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0ZM8.5 8.5l7 7",
  wallet: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M2 10h20M6 15h4",
  chart: "M3 3v18h18M8 16v-4m5 4V5m5 11V9",
  history: "M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v5l3 2",
  plus: "M12 5v14M5 12h14",
  chevron: "m9 6 6 6-6 6",
  pulse: "M2 12h5l3-7 4 14 3-7h5",
  mail: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm-2 3 10 6L22 8",
  lock: "M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zm2 0V7a4 4 0 1 1 8 0v4m-4 4v2",
  eye: "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  hidden:
    "m3 3 18 18M10 6.2c.6-.1 1.3-.2 2-.2 6.4 0 10 6 10 6a16 16 0 0 1-2.7 3.1M6.3 7.6A17 17 0 0 0 2 12s3.6 6 10 6c1.4 0 2.7-.3 3.8-.7",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  external: "M6 18 18 6M8 6h10v10",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM9 9a3 3 0 1 1 4 2.8c-.7.4-1 1-1 2.2m0 3h.01",
  shield: "m12 22 5-3.5a8 8 0 0 0 3-6.5V6l-8-4-8 4v6a8 8 0 0 0 3 6.5zM9 12l2 2 4-4",
  grid: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  people:
    "M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-7-7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zm5-3a3.5 3.5 0 0 1 0 7",
  calendar: "M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2zm2-2v4m10-4v4M3 10h18",
  file: "M14 3H5v18h14V8zm0 0v5h5M8 12h8m-8 4h8",
  bed: "M3 6v14m18 0v-8a2 2 0 0 0-2-2h-6v6m-10 0h18M6 10h4v3H6z",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-2 4 6 6",
  close: "m6 6 12 12M18 6 6 18",
  exit: "M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4",
  menu: "M3 6h18M3 12h18M3 18h18",
} as const;

export type IconName = keyof typeof paths;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-11 place-items-center rounded-[13px] bg-primary text-white shadow-sm">
        <Icon name="pulse" size={27} />
      </span>
      <div>
        <div className="text-[21px] leading-6 font-bold tracking-[-.045em] text-ink">
          CarePoint<span className="text-primary">.</span>
        </div>
        <div className="mt-0.5 text-sm leading-4 text-muted">Hospital Management</div>
      </div>
    </div>
  );
}

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={onClose}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (
          e.target === e.currentTarget &&
          (e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom)
        )
          onClose();
      }}
      className="m-auto max-h-[90dvh] w-[min(94vw,500px)] overflow-y-auto rounded-2xl border border-line bg-white p-6 text-ink shadow-2xl backdrop:bg-[#12201b]/55 sm:p-7"
    >
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="dialog-title" className="text-xl font-semibold tracking-tight">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas"
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Badge({ value }: { value: string }) {
  const color = [
    "Pending",
    "Expiring",
    "Part paid",
    "Low stock",
    "Occupied",
    "Waiting",
    "In review",
    "Requested",
    "Assigned",
  ].includes(value)
    ? "bg-[#fbf1e2] text-[#7a4b10]"
    : ["Cancelled", "Locked", "Expired", "Out of stock", "No-show"].includes(value)
      ? "bg-[#fbeae6] text-[#8f2d14]"
      : "bg-[#e3efe8] text-[#174a38]";
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>
      {value}
    </span>
  );
}
