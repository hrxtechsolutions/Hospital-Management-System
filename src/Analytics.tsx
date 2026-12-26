import { useState } from "react";
import { dateAt, dateLabel, money, summary, type Store, type Area } from "./hospital-demo";
import { Icon, type IconName } from "./ui";

const colors = ["#0F6CBD", "#0f998a", "#8658d2", "#df842c"];
function curve(points: number[][]) {
  return points
    .map(([x, y], i) => {
      if (!i) return `M${x},${y}`;
      const [px, py] = points[i - 1],
        mid = (px + x) / 2;
      return `C${mid},${py} ${mid},${y} ${x},${y}`;
    })
    .join(" ");
}
function Trend({ values, color, id }: { values: number[]; color: string; id: string }) {
  const high = Math.max(...values),
    low = Math.min(...values);
  const line = curve(
    values.map((v, i) => [
      (i * 100) / (values.length - 1),
      30 - (25 * (v - low)) / (high - low || 1),
    ]),
  );
  return (
    <svg viewBox="0 0 100 38" aria-hidden className="w-22 max-w-full min-w-0">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".21" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d={line + " L100 38H0Z"} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" />
    </svg>
  );
}
export default function Analytics({
  db,
  select,
  report = false,
}: {
  db: Store;
  select: (area: Area) => void;
  report?: boolean;
}) {
  const [range, setRange] = useState(7),
    [hover, setHover] = useState<number | null>(null);
  const stats = summary(db);
  const dates = Array.from({ length: 30 }, (_, i) => dateAt(i - 29));
  const daily = dates.map((date) => {
    const visits = db.Appointments.filter(
      (r) => r.data.date === date && r.data.status !== "Cancelled",
    );
    const admissions = db.Admissions.filter((r) => r.data.date === date && r.name === "Admission");
    return {
      date,
      visits: visits.length,
      patients: new Set(visits.map((v) => v.data.patient)).size,
      admissions: admissions.length,
      revenue: stats.payments
        .filter((r) => r.data.date === date)
        .reduce((t, r) => t + Number(r.data.amount), 0),
    };
  });
  const data = daily.slice(-range),
    today = data.at(-1)!,
    yesterday = data.at(-2)!;
  const metrics: [Area, IconName, string, string, string, number[]][] = [
    [
      "Patients",
      "people",
      "Total patients",
      db.Patients.length.toLocaleString(),
      `${today.patients} visiting today`,
      daily.slice(-12).map((d) => d.patients),
    ],
    [
      "Appointments",
      "calendar",
      "Appointments",
      String(today.visits),
      "Scheduled today",
      daily.slice(-10).map((d) => d.visits),
    ],
    [
      "Admissions",
      "bed",
      "Inpatients",
      String(stats.occupied),
      `${stats.vacant} beds available`,
      daily.slice(-12).map((d) => d.admissions),
    ],
    [
      "Billing",
      "wallet",
      "Revenue today",
      money(today.revenue),
      yesterday.revenue
        ? `${today.revenue >= yesterday.revenue ? "+" : ""}${((today.revenue / yesterday.revenue - 1) * 100).toFixed(1)}% vs yesterday`
        : "Collected today",
      daily.slice(-10).map((d) => d.revenue),
    ],
  ];
  const max = Math.max(
    20,
    Math.ceil(Math.max(...data.map((d) => Math.max(d.visits, d.admissions))) / 20) * 20,
  );
  const points = (key: "visits" | "admissions") =>
    data.map((d, i) => [(i * 560) / (range - 1), 170 - (170 * d[key]) / max]);
  const percent = stats.beds ? Math.round((stats.occupied * 100) / stats.beds) : 0;
  return (
    <>
      {!report && (
        <div className="mb-5 grid grid-cols-2 gap-3 min-[960px]:grid-cols-4 xl:gap-4">
          {metrics.map(([area, icon, label, value, caption, trend], i) => (
            <button
              key={area}
              onClick={() => select(area)}
              className="surface min-w-0 p-4 text-left hover:border-primary xl:p-5"
            >
              <span className="flex items-center gap-2.5 text-[13px] font-medium text-muted sm:text-sm">
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-[10px]"
                  style={{ background: colors[i] + "14", color: colors[i] }}
                >
                  <Icon name={icon} size={19} />
                </span>
                {label}
              </span>
              <span className="mt-3 flex items-end justify-between gap-1">
                <strong className="text-2xl font-semibold tracking-tight tabular-nums sm:text-[26px] xl:text-[29px]">
                  {value}
                </strong>
                <span className="hidden w-[43%] min-w-0 justify-end sm:flex">
                  <Trend id={"trend" + i} color={colors[i]} values={trend} />
                </span>
              </span>
              <span className={`mt-1 block text-xs ${i === 3 ? "text-secondary" : "text-muted"}`}>
                {caption}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="mb-5 grid gap-5 min-[940px]:grid-cols-[1.85fr_minmax(290px,1fr)]">
        <article className="surface min-w-0 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Patient flow</h2>
            <select
              aria-label="Patient flow period"
              className="mini"
              value={range}
              onChange={(e) => {
                setRange(+e.target.value);
                setHover(null);
              }}
            >
              {[7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </select>
          </div>
          <div className="mb-5 mt-2 flex gap-5 text-xs text-muted">
            <span>
              <i className="dot bg-primary" />
              Outpatient visits
            </span>
            <span>
              <i className="dot bg-[#0f998a]" />
              Admissions
            </span>
          </div>
          <div className="relative ml-8 mr-2 h-44">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="absolute w-full border-t border-dashed border-slate-200"
                style={{ top: i * 25 + "%" }}
              >
                <span className="absolute -top-2 -left-8 text-xs text-muted">
                  {max - (i * max) / 4}
                </span>
              </div>
            ))}
            <svg
              aria-hidden
              className="absolute inset-0 size-full overflow-visible"
              viewBox="0 0 560 170"
              preserveAspectRatio="none"
            >
              {(["visits", "admissions"] as const).map((key, i) => {
                const line = curve(points(key));
                return (
                  <g key={key}>
                    <defs>
                      <linearGradient id={key} x2="0" y2="1">
                        <stop stopColor={colors[i]} stopOpacity=".17" />
                        <stop offset="1" stopColor={colors[i]} stopOpacity=".01" />
                      </linearGradient>
                    </defs>
                    <path d={line + "L560 170H0Z"} fill={`url(#${key})`} />
                    <path
                      d={line}
                      fill="none"
                      stroke={colors[i]}
                      strokeWidth="2.6"
                      vectorEffect="non-scaling-stroke"
                    />
                    {range === 7 &&
                      points(key).map(([x, y]) => (
                        <circle
                          key={x}
                          cx={x}
                          cy={y}
                          r={3.8}
                          stroke="white"
                          strokeWidth="2"
                          fill={colors[i]}
                        />
                      ))}
                  </g>
                );
              })}
            </svg>
            {data.map((d, i) => (
              <button
                key={d.date}
                className="absolute top-0 h-full -translate-x-1/2 hover:bg-primary/5"
                style={{
                  left: (i * 100) / (range - 1) + "%",
                  width: `${Math.min(8, 100 / range)}%`,
                }}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onBlur={() => setHover(null)}
                onClick={() => setHover(i)}
                aria-label={`${d.date}, ${d.visits} visits, ${d.admissions} admissions`}
              />
            ))}
            {hover !== null && (
              <div
                className="pointer-events-none absolute top-2 rounded-lg bg-slate-800 px-3 py-2 text-xs leading-5 text-white shadow"
                style={{ left: `clamp(0px,${(hover * 100) / (range - 1)}% - 65px,100% - 135px)` }}
              >
                {dateLabel(data[hover].date)}
                <br />
                {data[hover].visits} visits
                <br />
                {data[hover].admissions} admissions
              </div>
            )}
          </div>
          <div className="mt-3 ml-6 flex justify-between text-[11px] text-muted">
            {data
              .filter((_, i) => range === 7 || i % (range === 14 ? 3 : 6) === 0 || i === range - 1)
              .map((d) => (
                <span key={d.date}>
                  {new Date(d.date + "T12:00").toLocaleDateString(
                    "en",
                    range === 7 ? { weekday: "short" } : { day: "numeric", month: "short" },
                  )}
                </span>
              ))}
          </div>
        </article>
        <article className="surface flex flex-col p-5">
          <div className="flex items-center justify-between">
            <h2>Bed occupancy</h2>
            <button className="link" onClick={() => select("Admissions")}>
              View beds <Icon name="chevron" size={15} />
            </button>
          </div>
          <div
            className="relative mx-auto my-5 grid size-40 place-items-center rounded-full"
            style={{ background: `conic-gradient(#0f6cbd 0 ${percent}%,#64c8bd ${percent}% 100%)` }}
          >
            <div className="grid size-30 content-center rounded-full bg-white text-center">
              <strong className="text-3xl font-semibold tracking-tight">{percent}%</strong>
              <span className="text-xs text-muted">Occupied</span>
            </div>
          </div>
          <div className="mt-auto grid grid-cols-2 divide-x divide-line border-t border-line pt-3 text-center text-xs text-muted">
            <div>
              <i className="dot bg-primary" />
              Occupied <b className="ml-1 text-base text-ink">{stats.occupied}</b>
            </div>
            <div>
              <i className="dot bg-[#64c8bd]" />
              Available <b className="ml-1 text-base text-ink">{stats.vacant}</b>
            </div>
          </div>
        </article>
      </div>
    </>
  );
}
