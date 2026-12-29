import { useState } from "react";
import { dateAt, dateLabel, type Store, type Entry } from "./hospital-demo";
import {
  desks,
  choices,
  directoryOptions,
  updateDesk,
  type DeskName,
  type Operations,
} from "./operations";
import type { Role } from "./demo-auth";
import { Badge, Icon, Dialog } from "./ui";

export default function Desk({
  name,
  role,
  db,
  ops,
  onSave,
  query,
  exportRows,
}: {
  name: DeskName;
  role: Role;
  db: Store;
  ops: Operations;
  onSave: (db: Store, ops: Operations, event: string) => void;
  query: string;
  exportRows: (file: string, rows: string[][]) => void;
}) {
  const [filter, setFilter] = useState(""),
    [modal, open] = useState<Entry | "create" | null>(null),
    [error, setError] = useState("");
  const { fields, create, states } = desks[name];
  const rows = ops[name];
  const format = (field: string, id: string) =>
    directoryOptions(field, db, ops)?.find(([key]) => key === id)?.[1] ?? id;
  const values = (r: Entry) => fields.map((f) => format(f, r.data[f]));
  const visible = rows.filter(
    (r) =>
      (!filter || r.data.status === filter) &&
      [r.id, ...values(r), r.data.status].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  const current = modal && modal !== "create" ? modal : null;
  const next = current ? states[states.indexOf(current.data.status) + 1] : null;
  function close() {
    open(null);
    setError("");
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>{name}</h1>
          <p className="mt-1 text-sm text-muted">
            {rows.length} records · {rows.filter((r) => r.data.status !== states.at(-1)).length}{" "}
            active
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn"
            onClick={() =>
              exportRows(`${name}.csv`, [
                ["ID", ...fields, "Status"],
                ...visible.map((r) => [r.id, ...values(r), r.data.status]),
              ])
            }
          >
            Export CSV
          </button>
          <button className="btn action" onClick={() => open("create")}>
            <Icon name="plus" size={17} />
            {create}
          </button>
        </div>
      </div>
      <section className="surface overflow-hidden">
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          {["", ...states].map((s) => (
            <button
              className="tab"
              aria-pressed={filter === s}
              key={s}
              onClick={() => setFilter(s)}
            >
              {s || "All"} · {rows.filter((r) => !s || r.data.status === s).length}
            </button>
          ))}
        </div>
        <div className="grid divide-y divide-line">
          {visible.map((row, i) => (
            <button
              className="grid items-center gap-3 p-5 text-left text-sm hover:bg-canvas sm:grid-cols-[1.3fr_1fr_1fr_auto]"
              key={row.id}
              onClick={() => open(row)}
            >
              {values(row)
                .slice(0, 3)
                .map((v, j) => (
                  <span className="min-w-0 wrap-anywhere" key={j}>
                    <span className="mb-1 block text-xs text-muted">
                      {j === 0 && name === "Visit queue"
                        ? `Token ${String(rows.indexOf(row) * -1 + rows.length).padStart(3, "0")}`
                        : fields[j]}
                    </span>
                    {v}
                  </span>
                ))}
              <span className="flex items-center gap-3">
                <Badge value={row.data.status} />
                <Icon name="chevron" size={16} />
              </span>
            </button>
          ))}
          {!visible.length && (
            <p className="p-8 text-sm text-muted">No matching {name.toLowerCase()} records.</p>
          )}
        </div>
      </section>
      {modal && (
        <Dialog title={current?.id ?? create} onClose={close}>
          <form
            className="workflow grid grid-cols-1 gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const result = updateDesk(
                name,
                role,
                db,
                ops,
                Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>,
                current?.id,
              );
              if (!result.ok) {
                setError(result.error);
                return;
              }
              onSave(result.db, result.ops, current ? `${current.id} · ${next}` : create);
              setFilter("");
              close();
            }}
          >
            {current ? (
              <>
                <div className="flex items-center justify-between text-sm text-muted">
                  {dateLabel(current.data.created)}
                  <Badge value={current.data.status} />
                </div>
                {fields.map((f) => (
                  <div key={f} className="border-b border-line pb-2 text-sm">
                    <p className="mb-1 text-xs text-muted">{f}</p>
                    {format(f, current.data[f])}
                  </div>
                ))}
                {current.data.Report && <p>{current.data.Report}</p>}
                {next === "Reported" && (
                  <label>
                    Report
                    <textarea required name="Report" />
                  </label>
                )}
                {next === "Received" && (
                  <p className="text-sm text-muted">
                    Receiving will add {current.data.Units} units to the selected stock batch.
                  </p>
                )}
              </>
            ) : (
              fields.map((f) => {
                const options = directoryOptions(f, db, ops) ?? choices[f]?.map((c) => [c, c]);
                const type = /date$/i.test(f)
                  ? "date"
                  : f === "Time"
                    ? "time"
                    : f === "Email"
                      ? "email"
                      : ["Units", "Unit price", "Claim amount"].includes(f)
                        ? "number"
                        : "text";
                return (
                  <label key={f}>
                    {f}
                    {options ? (
                      <select required name={f} defaultValue="">
                        <option value="">Choose {f.toLowerCase()}</option>
                        {options.map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        required
                        name={f}
                        type={type}
                        min={
                          type === "date"
                            ? dateAt()
                            : type === "number"
                              ? f === "Units"
                                ? 1
                                : 0.01
                              : undefined
                        }
                        step={type === "number" && f !== "Units" ? 0.01 : undefined}
                        maxLength={200}
                      />
                    )}
                  </label>
                );
              })
            )}
            {error && (
              <p className="text-sm text-[#8f2d14]" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn" type="button" onClick={close}>
                Close
              </button>
              {current && (
                <button className="btn" type="button" onClick={() => window.print()}>
                  Print
                </button>
              )}
              {(!current || next) && (
                <button type="submit" className="btn action">
                  {next ? `Mark ${next.toLowerCase()}` : create}
                </button>
              )}
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
