import { useState } from "react";
import { allDepartments, departmentCategories, type Department } from "./departments";
import type { Area } from "./hospital-demo";
import type { Role } from "./demo-auth";
import { Dialog, Icon } from "./ui";

export default function DepartmentsPanel({
  role,
  pausedIds,
  onToggleStatus,
  onOpenModule,
  onRequestApproval,
}: {
  role: Role;
  pausedIds: number[];
  onToggleStatus: (dept: Department) => void;
  onOpenModule: (module: Area | "Approvals" | "Files" | "Reports") => void;
  onRequestApproval: (dept: Department) => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<number>(0);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<Department | null>(null);

  const visible = allDepartments.filter((dept) => {
    const matchCat = selectedCategory === 0 || dept.categoryId === selectedCategory;
    const matchQuery =
      !query.trim() ||
      `${dept.id} ${dept.code} ${dept.name} ${dept.categoryName}`
        .toLowerCase()
        .includes(query.trim().toLowerCase());
    return matchCat && matchQuery;
  });

  const activeCount = allDepartments.length - pausedIds.length;

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9d8c8] bg-primary-soft p-4">
        <div className="grid gap-0.5">
          <p className="text-sm font-semibold text-primary">
            Complete hospital directory · {allDepartments.length} departments &amp; units
          </p>
          <p className="text-xs text-muted">
            {activeCount} active across {departmentCategories.length} categories · Tap any
            department to view workflow, toggle status, or send a request.
          </p>
        </div>
        <div className="flex h-11 w-full items-center gap-2 rounded-lg border border-line bg-white px-3 sm:w-64">
          <Icon name="search" size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 195 departments…"
            aria-label="Search departments"
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-muted"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedCategory(0)}
          className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
            selectedCategory === 0
              ? "bg-primary text-white"
              : "border border-line bg-white text-muted hover:bg-primary-soft hover:text-primary"
          }`}
        >
          All ({allDepartments.length})
        </button>
        {departmentCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSelectedCategory(cat.id)}
            className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              selectedCategory === cat.id
                ? "bg-primary text-white"
                : "border border-line bg-white text-muted hover:bg-primary-soft hover:text-primary"
            }`}
          >
            {cat.id}. {cat.name.split(" ")[0]} ({cat.items.length})
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((dept) => {
          const paused = pausedIds.includes(dept.id);
          return (
            <button
              key={dept.id}
              type="button"
              onClick={() => setActive(dept)}
              className="group flex flex-col justify-between gap-2 rounded-xl border border-line bg-white p-4 text-left transition-all hover:-translate-y-0.5 hover:border-primary hover:bg-primary-soft/45"
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted tabular-nums">
                  {dept.code}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    paused
                      ? "bg-[#f9efe3] text-[#a45d19]"
                      : "bg-primary-soft text-[#2f7651]"
                  }`}
                >
                  {paused ? "Paused" : "Active"}
                </span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink group-hover:text-primary">
                  {dept.name}
                </h3>
                <p className="mt-0.5 text-xs text-muted">{dept.categoryName}</p>
              </div>
            </button>
          );
        })}
      </div>

      {visible.length === 0 && (
        <p className="py-10 text-center text-sm text-muted">
          No departments match &ldquo;{query}&rdquo;.
        </p>
      )}

      {active && (
        <Dialog title={`${active.name}`} onClose={() => setActive(null)}>
          <div className="grid gap-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">
                {active.code}
              </span>
              <span className="text-xs text-muted">{active.categoryName}</span>
            </div>

            <div className="rounded-xl border border-line bg-canvas p-3.5">
              <p className="text-xs font-semibold text-ink">Standard workflow</p>
              <p className="mt-1 text-muted">{active.workflow}</p>
            </div>

            <div className="rounded-xl border border-line bg-canvas p-3.5">
              <p className="text-xs font-semibold text-ink">Key records</p>
              <p className="mt-1 text-muted">{active.records}</p>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {active.moduleLink && (
                <button
                  type="button"
                  className="btn action !min-h-11"
                  onClick={() => {
                    onOpenModule(active.moduleLink!);
                    setActive(null);
                  }}
                >
                  Open {active.moduleLink}
                </button>
              )}
              {role !== "Admin" && (
                <button
                  type="button"
                  className="btn !min-h-11"
                  onClick={() => {
                    onRequestApproval(active);
                    setActive(null);
                  }}
                >
                  Send request for approval
                </button>
              )}
              <button
                type="button"
                className="btn !min-h-11"
                onClick={() => onToggleStatus(active)}
              >
                {pausedIds.includes(active.id) ? "Mark Active" : "Pause unit"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
