import { useState } from "react";
import { patientId, type Entry, type Store } from "./hospital-demo";
import { dateAt, nextDay, slots, worksOn } from "./schedule";

export default function Booking({
  db,
  visit,
  portal,
}: {
  db: Store;
  visit?: Entry;
  portal: boolean;
}) {
  const [doctorId, setDoctor] = useState(visit?.data.doctor ?? db.Doctors[0].id);
  const doctor = db.Doctors.find((d) => d.id === doctorId)!;
  const [date, setDate] = useState(visit?.data.date ?? nextDay(doctor.data.days));
  const [person, setPerson] = useState(portal ? patientId : (visit?.data.patient ?? ""));
  const [time, setTime] = useState("");
  const available = date ? slots(db, doctor, person, date, visit?.id) : [];
  return (
    <>
      {portal || visit ? (
        <div className="rounded-lg bg-canvas p-3 text-sm font-medium">
          {db.Patients.find((p) => p.id === person)?.name} · {person}
        </div>
      ) : (
        <label>
          Patient
          <select
            required
            name="patient"
            value={person}
            onChange={(e) => {
              setPerson(e.target.value);
              setTime("");
            }}
          >
            <option value="">Choose a patient</option>
            {db.Patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.id}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Doctor
        <select
          name="doctor"
          value={doctorId}
          onChange={(e) => {
            const id = e.target.value;
            setDoctor(id);
            setTime("");
            setDate(nextDay(db.Doctors.find((d) => d.id === id)!.data.days));
          }}
        >
          {db.Doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} · {d.data.specialty}
            </option>
          ))}
        </select>
        <span className="text-xs font-normal text-muted">
          {doctor.data.days} · {doctor.data.start}–{doctor.data.end}
        </span>
      </label>
      <label>
        Visit date
        <input
          type="date"
          name="date"
          required
          min={dateAt()}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setTime("");
          }}
        />
      </label>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Available times · 30 min</legend>
        {available.length ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {available.map((t) => (
              <label className="relative" key={t}>
                <input
                  type="radio"
                  required
                  name="time"
                  value={t}
                  checked={t === time}
                  onChange={() => setTime(t)}
                  className="peer absolute inset-0 cursor-pointer opacity-0"
                />
                <span className="rounded-lg border border-line py-2.5 text-center font-medium peer-checked:border-primary peer-checked:bg-primary peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-hover:border-primary">
                  {t}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p role="status" className="rounded-lg bg-[#fbf1e2] p-3 text-sm text-[#7a4b10]">
            {worksOn(doctor.data.days, date) ? "No openings left." : "This doctor is off duty."}{" "}
            Choose another day.
          </p>
        )}
      </fieldset>
    </>
  );
}
