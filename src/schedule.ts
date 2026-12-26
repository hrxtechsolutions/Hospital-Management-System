import type { Entry, Store } from "./hospital-demo.ts";

export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export const workPatterns = [
  "Monday–Friday",
  "Tuesday–Saturday",
  "Monday–Saturday",
  "Monday–Sunday",
  "Saturday–Sunday",
  ...weekdays,
];
export function worksOn(days: string, date: string) {
  const [first, last = first] = days.split("–").map((day) => weekdays.indexOf(day));
  const day = new Date(`${date}T12:00:00`).getDay();
  return first <= last ? day >= first && day <= last : day >= first || day <= last;
}
const minutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
export function slotIssue(
  db: Store,
  doctor: Entry,
  patient: string,
  date: string,
  time: string,
  ignore?: string,
) {
  const start = minutes(time);
  const now = new Date();
  if (!worksOn(doctor.data.days, date))
    return `Working days: ${doctor.data.days}. Choose another date.`;
  if (date < dateAt() || (date === dateAt() && start <= now.getHours() * 60 + now.getMinutes()))
    return "Choose a future visit time.";
  if (
    !Number.isFinite(start) ||
    start < minutes(doctor.data.start) ||
    start + 30 > minutes(doctor.data.end)
  )
    return `Choose a 30-minute slot within ${doctor.data.start}–${doctor.data.end}.`;
  if (
    db.Appointments.some(
      ({ id, data }) =>
        id !== ignore &&
        data.status === "Confirmed" &&
        data.date === date &&
        Math.abs(minutes(data.time) - start) < 30 &&
        (data.doctor === doctor.id || data.patient === patient),
    )
  )
    return "This doctor or patient is already booked for part of that 30-minute slot.";
  return "";
}
export function slots(db: Store, doctor: Entry, patient: string, date: string, ignore?: string) {
  const list: string[] = [];
  for (let i = minutes(doctor.data.start); i + 30 <= minutes(doctor.data.end); i += 30) {
    const time = `${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}`;
    if (!slotIssue(db, doctor, patient, date, time, ignore)) list.push(time);
  }
  return list;
}
export function nextDay(days: string, offset = 1) {
  for (let n = offset; n < offset + 7; n++) if (worksOn(days, dateAt(n))) return dateAt(n);
  return dateAt(offset);
}

export function dateAt(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
