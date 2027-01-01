import { useState, type FormEvent } from "react";
import type { Entry } from "./hospital-demo";
import { Icon } from "./ui";

const timeSlots = ["09:30", "10:00", "10:30", "11:00", "14:00", "14:30", "15:30", "16:00"];
const reasons = [
  "General check-up",
  "Fever or cold",
  "Follow-up visit",
  "Pain or injury",
  "Lab report review",
  "Other health question",
];

// Deterministic clean SVG QR matrix derived from a seed string
function QrMatrix({ seed, size = 188 }: { seed: string; size?: number }) {
  const cells = 21;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= cells - 7) || (r >= cells - 7 && c < 7);
  const finderFill = (r: number, c: number) => {
    const lr = r >= cells - 7 ? r - (cells - 7) : r;
    const lc = c >= cells - 7 ? c - (cells - 7) : c;
    return (
      lr === 0 ||
      lr === 6 ||
      lc === 0 ||
      lc === 6 ||
      (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)
    );
  };
  const rects: { x: number; y: number }[] = [];
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      if (isFinder(r, c)) {
        if (finderFill(r, c)) rects.push({ x: c, y: r });
      } else {
        const bit = ((hash ^ (r * 37 + c * 19)) >>> ((r + c) % 16)) & 1;
        if (bit === 1) rects.push({ x: c, y: r });
      }
    }
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${cells} ${cells}`}
      role="img"
      aria-label={`Centralized QR code for ${seed}`}
      className="rounded-xl border border-line bg-white p-2.5 shadow-sm"
    >
      {rects.map((cell, i) => (
        <rect key={i} x={cell.x} y={cell.y} width={1} height={1} fill="#1f533a" />
      ))}
    </svg>
  );
}

export type QrBookingConfirmation = {
  bookingId: string;
  token: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  location: string;
  patientName: string;
  phone: string;
  reason: string;
  date: string;
  time: string;
  notes: string;
  fee: number;
  method: "UPI" | "Card" | "Pay at desk";
  paymentStatus: "Paid" | "Due at desk";
  loginEmail: string;
  loginPassword: string;
};

function drawConfirmationPng(booking: QrBookingConfirmation): Promise<void> {
  return new Promise((resolve) => {
    const width = 840;
    const height = 1020;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return resolve();

    // Background
    ctx.fillStyle = "#faf9f5";
    ctx.fillRect(0, 0, width, height);

    // Outer card
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#d9ded6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(40, 40, width - 80, height - 80, 28);
    ctx.fill();
    ctx.stroke();

    // Forest green header banner
    ctx.fillStyle = "#1f533a";
    ctx.beginPath();
    ctx.roundRect(40, 40, width - 80, 150, [28, 28, 0, 0]);
    ctx.fill();

    ctx.fillStyle = "#e8f0e7";
    ctx.font = "600 18px Inter, system-ui, sans-serif";
    ctx.fillText("NIRAMIO · APPOINTMENT PASS", 88, 100);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 34px Inter, system-ui, sans-serif";
    ctx.fillText("Booking Confirmed", 88, 148);

    // Token pill
    ctx.fillStyle = "#f5ebd9";
    ctx.beginPath();
    ctx.roundRect(width - 230, 84, 142, 66, 16);
    ctx.fill();
    ctx.fillStyle = "#59635b";
    ctx.font = "600 13px Inter, system-ui, sans-serif";
    ctx.fillText("TOKEN", width - 205, 110);
    ctx.fillStyle = "#1f533a";
    ctx.font = "700 26px Inter, system-ui, sans-serif";
    ctx.fillText(booking.token, width - 205, 138);

    // Details rows
    const rows: [string, string][] = [
      ["Booking ID", booking.bookingId],
      ["Patient Name", booking.patientName],
      ["Phone", booking.phone],
      ["Doctor", `${booking.doctorName} (${booking.specialty})`],
      ["Location", booking.location],
      ["Date & Time", `${booking.date} at ${booking.time}`],
      ["Reason", booking.reason],
      ["Payment", `INR ${booking.fee} · ${booking.method} (${booking.paymentStatus})`],
      ["Portal Email", booking.loginEmail],
      ["Portal Password", booking.loginPassword],
    ];
    if (booking.notes) rows.push(["Notes", booking.notes]);

    let y = 240;
    for (const [label, value] of rows) {
      ctx.fillStyle = "#59635b";
      ctx.font = "600 15px Inter, system-ui, sans-serif";
      ctx.fillText(label, 88, y);

      ctx.fillStyle = "#252a26";
      ctx.font = "600 18px Inter, system-ui, sans-serif";
      ctx.fillText(value, 280, y, width - 368);

      ctx.strokeStyle = "#eceee8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(88, y + 18);
      ctx.lineTo(width - 88, y + 18);
      ctx.stroke();
      y += 58;
    }

    // Footer hint
    ctx.fillStyle = "#286b4a";
    ctx.font = "600 18px Inter, system-ui, sans-serif";
    ctx.fillText("Show this confirmation image at reception upon arrival.", 88, height - 96);

    const url = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = `${booking.bookingId}-appointment.png`;
    link.click();
    resolve();
  });
}

export default function QrBookingPanel({
  doctors,
  location,
  defaultPatientName,
  approvals,
  onRequestConsultation,
  onConfirmed,
}: {
  doctors: Entry[];
  location: string;
  defaultPatientName?: string;
  approvals: { id: string; status: string }[];
  onRequestConsultation: (booking: Omit<QrBookingConfirmation, "method" | "paymentStatus">) => string;
  onConfirmed: (booking: QrBookingConfirmation) => void;
}) {
  const [step, setStep] = useState<"scan" | "questions" | "approval" | "pay" | "done">("scan");
  const [doctorId, setDoctorId] = useState<string>(doctors[0]?.id ?? "");
  const [patientName, setPatientName] = useState(defaultPatientName ?? "");
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState(reasons[0]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState(timeSlots[0]);
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState<"UPI" | "Card" | "Pay at desk">("UPI");
  const [approvalId, setApprovalId] = useState<string | null>(null);
  const [pendingBooking, setPendingBooking] = useState<Omit<
    QrBookingConfirmation,
    "method" | "paymentStatus"
  > | null>(null);
  const [confirmation, setConfirmation] = useState<QrBookingConfirmation | null>(null);

  const selectedDoctor = doctors.find((d) => d.id === doctorId) ?? doctors[0];
  const fee = 500;
  const linkedApproval = approvalId ? approvals.find((a) => a.id === approvalId) : null;
  const approvalStatus = linkedApproval?.status ?? "Waiting";

  function submitQuestions(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanName = patientName.trim() || "Guest Patient";
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.+|\.+$/g, "")
        .slice(0, 20) || "patient";
    const num = Math.floor(1000 + Math.random() * 9000);
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const bytes = new Uint8Array(8);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    const generatedPassword = `Nrm-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")}`;
    const pending: Omit<QrBookingConfirmation, "method" | "paymentStatus"> = {
      bookingId: `APT-${num}`,
      token: `T-${String(Math.floor(10 + Math.random() * 89))}`,
      doctorId: selectedDoctor.id,
      doctorName: selectedDoctor.name,
      specialty: selectedDoctor.data.specialty || "General Medicine",
      location,
      patientName: cleanName,
      phone: phone.trim() || "Not provided",
      reason,
      date,
      time,
      notes: notes.trim(),
      fee,
      loginEmail: `${slug}.${num}@carepoint.example`,
      loginPassword: generatedPassword,
    };
    const newApprovalId = onRequestConsultation(pending);
    setPendingBooking(pending);
    setApprovalId(newApprovalId);
    setStep("approval");
  }

  function confirmPayment() {
    if (!pendingBooking) return;
    const booking: QrBookingConfirmation = {
      ...pendingBooking,
      method,
      paymentStatus: method === "Pay at desk" ? "Due at desk" : "Paid",
    };
    setConfirmation(booking);
    setStep("done");
    onConfirmed(booking);
  }

  function downloadPdfOrPrint() {
    window.print();
  }

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      {/* Simple 5-step indicator */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold print:hidden">
        {[
          ["scan", "1. Scan QR"],
          ["questions", "2. Quick questions"],
          ["approval", "3. Doctor approval"],
          ["pay", "4. Pay"],
          ["done", "5. Confirmation copy"],
        ].map(([id, label]) => (
          <span
            key={id}
            className={`rounded-full px-3 py-1.5 ${
              step === id ? "bg-primary text-white" : "bg-primary-soft text-muted"
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      {/* SINGLE CENTRALIZED QR */}
      {step === "scan" && (
        <div className="mx-auto grid w-full max-w-[440px] justify-items-center gap-4 rounded-2xl border border-line bg-canvas/45 p-7 text-center">
          <p className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
            Centralized Hospital QR
          </p>
          <QrMatrix seed="NIRAMIO-CENTRAL-BOOKING" size={204} />
          <div className="grid gap-1">
            <h2 className="text-lg font-bold text-ink">Scan once to book any doctor</h2>
            <p className="text-sm text-muted">
              One single QR code for all appointments at <strong>{location}</strong>. Answer a few
              quick questions, pay, and download your PNG or PDF confirmation copy.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStep("questions")}
            className="btn action !min-h-12 w-full max-w-[260px]"
          >
            Scan QR &amp; Continue
          </button>
        </div>
      )}

      {step === "questions" && (
        <form
          onSubmit={submitQuestions}
          className="workflow grid gap-4 rounded-2xl border border-line bg-canvas/40 p-5 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h2 className="text-base font-bold text-ink">Quick appointment details</h2>
            <p className="text-xs text-muted">Choose your doctor and answer a few simple fields.</p>
          </div>

          <label className="sm:col-span-2">
            Select doctor
            <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              {doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.name} — {doc.data.specialty} ({doc.data.start}–{doc.data.end})
                </option>
              ))}
            </select>
          </label>

          <label>
            Your full name
            <input
              required
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="Enter your name"
            />
          </label>

          <label>
            Phone number
            <input
              required
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9876543210"
            />
          </label>

          <label>
            What is the visit for?
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label>
            Preferred date
            <input
              required
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>

          <div className="grid gap-2 sm:col-span-2">
            <span className="text-sm font-semibold text-ink">Choose a time</span>
            <div className="flex flex-wrap gap-2">
              {timeSlots.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setTime(slot)}
                  className={`min-h-11 rounded-lg border px-4 text-sm font-semibold transition-colors ${
                    time === slot
                      ? "border-primary bg-primary text-white"
                      : "border-line bg-white text-ink hover:border-primary"
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          <label className="sm:col-span-2">
            Any allergies or notes? (optional)
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Share anything helpful for the doctor"
            />
          </label>

          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn !min-h-11" onClick={() => setStep("scan")}>
              Back
            </button>
            <button type="submit" className="btn action !min-h-11 !px-6">
              Send for doctor approval
            </button>
          </div>
        </form>
      )}

      {step === "approval" && pendingBooking && (
        <div className="grid justify-items-center gap-4 rounded-2xl border border-line bg-canvas/45 p-7 text-center">
          {approvalStatus === "Waiting" && (
            <>
              <span className="grid size-14 place-items-center rounded-full bg-[#f9efe3] text-[#a45d19]">
                <Icon name="clock" size={28} />
              </span>
              <h2 className="text-lg font-bold text-ink">Waiting for doctor approval</h2>
              <p className="max-w-[46ch] text-sm text-muted">
                <strong>{pendingBooking.doctorName}</strong> has been notified of your request (
                <strong>{approvalId}</strong>) for <strong>{pendingBooking.reason}</strong> on{" "}
                <strong>
                  {pendingBooking.date} at {pendingBooking.time}
                </strong>
                . Once approved, you can complete payment here.
              </p>
              <span className="rounded-full bg-[#f9efe3] px-3.5 py-1.5 text-xs font-semibold text-[#a45d19]">
                Status: Waiting for review in Approvals
              </span>
            </>
          )}

          {approvalStatus === "Approved" && (
            <>
              <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
                <Icon name="shield" size={28} />
              </span>
              <h2 className="text-lg font-bold text-primary">Approved by doctor</h2>
              <p className="max-w-[46ch] text-sm text-muted">
                <strong>{pendingBooking.doctorName}</strong> approved your consultation request. You
                can now complete payment to confirm your slot and get your booking copy.
              </p>
              <button
                type="button"
                className="btn action !min-h-12 !px-7"
                onClick={() => setStep("pay")}
              >
                Continue to payment (₹{fee})
              </button>
            </>
          )}

          {approvalStatus === "Sent back" && (
            <>
              <span className="grid size-14 place-items-center rounded-full bg-[#faeae9] text-[#b33d37]">
                <Icon name="close" size={28} />
              </span>
              <h2 className="text-lg font-bold text-[#b33d37]">Request rejected by doctor</h2>
              <p className="max-w-[46ch] text-sm text-muted">
                <strong>{pendingBooking.doctorName}</strong> could not accept this slot. Please
                choose another doctor or time slot.
              </p>
              <button
                type="button"
                className="btn action !min-h-11"
                onClick={() => setStep("questions")}
              >
                Submit a new request
              </button>
            </>
          )}
        </div>
      )}

      {step === "pay" && (
        <div className="grid gap-5 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-bold text-ink">Review &amp; Pay</h2>
            <p className="mt-1 text-sm text-muted">
              {selectedDoctor.name} · {date} at {time} · {location}
            </p>
          </div>

          <dl className="grid gap-2 rounded-xl bg-canvas p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Patient</dt>
              <dd className="font-semibold text-ink">{patientName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Reason</dt>
              <dd className="font-semibold text-ink">{reason}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Phone</dt>
              <dd className="font-semibold text-ink">{phone}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Consultation fee</dt>
              <dd className="text-lg font-bold text-primary">₹{fee}</dd>
            </div>
          </dl>

          <div className="grid gap-2">
            <span className="text-sm font-semibold text-ink">Payment method</span>
            <div className="flex flex-wrap gap-2">
              {(["UPI", "Card", "Pay at desk"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`min-h-11 rounded-xl border px-5 text-sm font-semibold transition-colors ${
                    method === m
                      ? "border-primary bg-primary text-white"
                      : "border-line bg-white text-ink hover:border-primary"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn !min-h-11" onClick={() => setStep("questions")}>
              Back
            </button>
            <button type="button" className="btn action !min-h-11 !px-6" onClick={confirmPayment}>
              {method === "Pay at desk" ? "Confirm booking" : `Pay ₹${fee} & Confirm`}
            </button>
          </div>
        </div>
      )}

      {step === "done" && confirmation && (
        <div className="grid gap-5 rounded-2xl border border-[#c9d8c8] bg-primary-soft/55 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-full bg-primary text-white">
                <Icon name="shield" size={24} />
              </span>
              <div>
                <h2 className="text-xl font-bold text-primary">Appointment Booking Successful</h2>
                <p className="text-sm text-muted">
                  Save your PNG image or PDF copy and show it at {confirmation.location}.
                </p>
              </div>
            </div>
            <QrMatrix seed={confirmation.bookingId} size={96} />
          </div>

          <dl className="grid gap-3 rounded-xl border border-line bg-white p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs text-muted">Booking ID</dt>
              <dd className="font-bold text-ink">{confirmation.bookingId}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Token Number</dt>
              <dd className="font-bold text-primary">{confirmation.token}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Payment</dt>
              <dd className="font-semibold text-[#2f7651]">
                ₹{confirmation.fee} · {confirmation.method} ({confirmation.paymentStatus})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Doctor</dt>
              <dd className="font-semibold text-ink">
                {confirmation.doctorName} ({confirmation.specialty})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Date &amp; Time</dt>
              <dd className="font-semibold text-ink">
                {confirmation.date} at {confirmation.time}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Location</dt>
              <dd className="font-semibold text-ink">{confirmation.location}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Patient Name</dt>
              <dd className="font-semibold text-ink">{confirmation.patientName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Phone</dt>
              <dd className="font-semibold text-ink">{confirmation.phone}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Reason for visit</dt>
              <dd className="font-semibold text-ink">{confirmation.reason}</dd>
            </div>
            {confirmation.notes && (
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-xs text-muted">Notes / Allergies</dt>
                <dd className="font-medium text-ink">{confirmation.notes}</dd>
              </div>
            )}
          </dl>

          <div className="rounded-xl border border-[#c9d8c8] bg-white p-4">
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">
              Your patient portal login credentials
            </p>
            <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <span className="text-xs text-muted">Email: </span>
                <strong className="select-all text-ink">{confirmation.loginEmail}</strong>
              </div>
              <div>
                <span className="text-xs text-muted">Password: </span>
                <strong className="select-all text-ink">{confirmation.loginPassword}</strong>
              </div>
            </div>
            <p className="mt-1.5 text-xs text-muted">
              These credentials are active immediately — sign in anytime to view your appointment,
              reports, and bills.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden">
            <button
              type="button"
              className="btn action !min-h-11"
              onClick={() => void drawConfirmationPng(confirmation)}
            >
              Download PNG image
            </button>
            <button
              type="button"
              className="btn !min-h-11"
              onClick={downloadPdfOrPrint}
            >
              Download PDF / Print
            </button>
            <button
              type="button"
              className="btn !min-h-11"
              onClick={() => {
                setConfirmation(null);
                setStep("scan");
              }}
            >
              Book another
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
