import { useState } from "react";
import { dateAt, dateLabel, nameOf, type Store, type Entry } from "./hospital-demo";
import { Icon, Badge } from "./ui";

export function Calendar({
  rows,
  db,
  open,
}: {
  rows: Entry[];
  db: Store;
  open: (id: string) => void;
}) {
  const [day, setDay] = useState(dateAt()),
    [mode, setMode] = useState("Week"),
    [doctor, setDoctor] = useState("");
  const focus = new Date(day + "T12:00"),
    start = new Date(focus);
  if (mode === "Month") start.setDate(1);
  if (mode !== "Day") start.setDate(start.getDate() - start.getDay());
  function offset(date: Date, n: number) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d.toLocaleDateString("sv-SE");
  }
  function move(n: number) {
    if (mode === "Month") {
      focus.setDate(1);
      focus.setMonth(focus.getMonth() + n);
      setDay(offset(focus, 0));
    } else setDay(offset(focus, n * (mode === "Week" ? 7 : 1)));
  }
  const scheduled = rows.filter((r) => !doctor || r.data.doctor === doctor);
  return (
    <div className="p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button aria-label="Previous" className="mini rotate-180" onClick={() => move(-1)}>
            <Icon name="chevron" size={16} />
          </button>
          <strong className="text-sm">
            {focus.toLocaleDateString("en", { month: "long", year: "numeric" })}
          </strong>
          <button aria-label="Next" className="mini" onClick={() => move(1)}>
            <Icon name="chevron" size={16} />
          </button>
          <button className="mini" onClick={() => setDay(dateAt())}>
            Today
          </button>
        </div>
        <select
          className="mini"
          aria-label="Doctor filter"
          value={doctor}
          onChange={(e) => setDoctor(e.target.value)}
        >
          <option value="">All doctors</option>
          {db.Doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <div>
          {["Day", "Week", "Month"].map((m) => (
            <button className="tab" aria-pressed={m === mode} key={m} onClick={() => setMode(m)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div
        className={`grid gap-1 ${mode === "Month" ? "grid-cols-7" : mode === "Week" ? "md:grid-cols-7" : ""}`}
      >
        {Array.from({ length: mode === "Month" ? 42 : mode === "Week" ? 7 : 1 }, (_, i) => {
          const d = offset(start, i);
          const list = scheduled
            .filter((r) => r.data.date === d)
            .sort((a, b) => a.data.time.localeCompare(b.data.time));
          return (
            <div
              key={d}
              className={`min-w-0 rounded-lg border p-1 ${d === dateAt() ? "border-primary bg-primary-soft" : "border-line"}`}
            >
              <button
                className="w-full rounded py-2 text-xs font-semibold hover:bg-canvas"
                aria-label={dateLabel(d)}
                onClick={() => {
                  setMode("Day");
                  setDay(d);
                }}
              >
                {new Date(d + "T12:00").toLocaleDateString("en", {
                  weekday: "short",
                  day: "numeric",
                })}
              </button>
              {mode === "Month" ? (
                <button
                  className="block w-full rounded bg-primary-soft py-1 text-xs text-primary"
                  onClick={() => {
                    setMode("Day");
                    setDay(d);
                  }}
                >
                  {list.length}
                </button>
              ) : (
                <>
                  {!list.length && <p className="p-2 text-xs text-muted">No visits</p>}
                  {list.slice(0, mode === "Day" ? list.length : 5).map((r) => (
                    <button
                      key={r.id}
                      className="my-1 block w-full rounded-md bg-primary-soft p-2 text-left text-xs text-[#123128] hover:bg-[#d7e6df]"
                      onClick={() => open(r.id)}
                    >
                      <strong>{r.data.time}</strong> {nameOf(db, "Patients", r.data.patient)} ·{" "}
                      {nameOf(db, "Doctors", r.data.doctor)} · {r.data.status}
                    </button>
                  ))}
                  {mode === "Week" && list.length > 5 && (
                    <button
                      className="link"
                      onClick={() => {
                        setMode("Day");
                        setDay(d);
                      }}
                    >
                      +{list.length - 5} more
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
export function WardBoard({
  rows,
  db,
  open,
}: {
  rows: Entry[];
  db: Store;
  open: (id: string) => void;
}) {
  return (
    <div className="grid gap-6 p-5">
      {[...new Set(rows.map((r) => r.data.ward))].map((ward) => (
        <section key={ward}>
          <h3 className="mb-3 font-semibold">{ward}</h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {rows
              .filter((r) => r.data.ward === ward)
              .map((r) => (
                <button
                  key={r.id}
                  className="rounded-xl border border-line p-4 text-left hover:border-primary"
                  onClick={() => open(r.id)}
                >
                  <span className="flex items-center justify-between">
                    <Icon name="bed" />
                    <Badge value={r.data.status} />
                  </span>
                  <strong className="mt-3 block text-sm">{r.name}</strong>
                  <span className="text-xs text-muted">
                    {r.data.patient
                      ? nameOf(db, "Patients", r.data.patient)
                      : "Ready for admission"}
                  </span>
                </button>
              ))}
          </div>
        </section>
      ))}
      {!rows.length && "No matching beds"}
    </div>
  );
}
