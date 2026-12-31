export const syntheticApproval = {
  id: "APR-TEST-9001",
  title: "Synthetic QA Approval Request",
  details: "Automated QA verification payload",
  requestedBy: "QA Automation",
  approver: "Medical Director",
  autoNextStep: "Notify Pharmacy",
  updatedAt: "2026-12-29",
};

export const syntheticFile = {
  id: "FIL-TEST-9001",
  name: "qa-synthetic-report.txt",
  category: "Lab Report",
  sizeLabel: "1 KB",
  uploadedBy: "QA Automation",
  location: "Central Lab",
  contentBase64: Buffer.from("Synthetic QA Lab Report Content").toString("base64"),
  mimeType: "text/plain",
};

export const syntheticQrBooking = {
  bookingId: "APT-QR-9001",
  patientName: "Synthetic QA Patient",
  loginEmail: "qa.synthetic.9001@example.test",
  loginPassword: "SyntheticPass!9001",
  phone: "+91-9000009001",
  notes: "None",
  location: "OPD Wing A",
  doctorId: "DOC-1",
  doctorName: "Dr. QA Synthetic",
  reason: "General Checkup",
  date: "2026-12-30",
  time: "10:30 AM",
  fee: 500,
  paymentStatus: "Paid",
};

export const syntheticActivity = {
  role: "QA Automation",
  event: "Executed synthetic API automation check",
};
