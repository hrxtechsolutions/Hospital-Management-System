export type ApprovalStatus = "Waiting" | "Approved" | "Sent back";

export type ApprovalItem = {
  id: string;
  title: string;
  details: string;
  requestedBy: string;
  approver: string;
  autoNextStep: string;
  status: ApprovalStatus;
  updatedAt: string;
  note?: string;
};

export function seedApprovals(): ApprovalItem[] {
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return [
    {
      id: "APR-101",
      title: "Cardiology referral for Ananya Rao",
      details: "Routine follow-up consultation after elevated blood pressure check.",
      requestedBy: "Reception",
      approver: "Consult Doctor",
      autoNextStep: "Books appointment slot & notifies patient automatically.",
      status: "Waiting",
      updatedAt: today,
    },
    {
      id: "APR-102",
      title: "Release CBC lab report",
      details: "Test completed and checked. Ready to share with doctor and patient.",
      requestedBy: "Lab",
      approver: "Lab Lead",
      autoNextStep: "Publishes report & adds charge to bill automatically.",
      status: "Waiting",
      updatedAt: today,
    },
    {
      id: "APR-103",
      title: "Discharge clearance · Bed A-102",
      details: "Final vitals recorded and discharge summary prepared.",
      requestedBy: "Nurse",
      approver: "Consult Doctor",
      autoNextStep: "Frees bed, creates final bill & alerts housekeeping.",
      status: "Waiting",
      updatedAt: today,
    },
    {
      id: "APR-104",
      title: "Medicine substitution · Amoxicillin",
      details: "Original brand low in stock; generic equivalent ready to dispense.",
      requestedBy: "Pharmacy",
      approver: "Consult Doctor",
      autoNextStep: "Dispenses order, updates batch stock & prints label.",
      status: "Approved",
      updatedAt: today,
    },
  ];
}
