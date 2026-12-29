/**
 * Complete hospital resource catalogue across clinical, operational, financial,
 * HR, supply chain, quality, and shared platform domains.
 */
export const RESOURCES = [
  // Organization
  "hospitals",
  "branches",
  "departments",
  "specialities",
  "locations",
  "users",
  "roles",
  "permissions",
  "staff_assignments",
  "settings",

  // Patient management
  "patients",
  "patient_documents",
  "medical_records",
  "medical_history",
  "patient_consents",
  "appointments",
  "queue_management",
  "qr_booking",
  "referrals",

  // Clinical management
  "doctors",
  "consultations",
  "diagnoses",
  "prescriptions",
  "clinical_notes",
  "treatment_plans",
  "allergies",
  "vital_signs",
  "nursing",
  "medication_administration",
  "care_plans",
  "clinical_orders",

  // Hospitalization
  "admissions",
  "discharges",
  "wards",
  "rooms",
  "beds",
  "bed_transfers",
  "emergency",
  "triage",
  "icu",
  "nicu",
  "picu",
  "operation_theatre",
  "surgeries",
  "anesthesia",
  "maternity",
  "dialysis",

  // Laboratory and diagnostics
  "lab",
  "lab_orders",
  "lab_samples",
  "lab_results",
  "radiology",
  "radiology_orders",
  "radiology_images",
  "radiology_reports",
  "blood_bank",
  "blood_requests",
  "blood_transfusions",

  // Pharmacy
  "pharmacy",
  "medicines",
  "medicine_batches",
  "medicine_stock",
  "medicine_dispensing",
  "medicine_returns",

  // Finance
  "billing",
  "invoices",
  "payments",
  "refunds",
  "credit_notes",
  "insurance",
  "insurance_claims",
  "accounts",
  "expenses",
  "financial_reports",
  "service_pricing",

  // Human resources
  "employees",
  "recruitment",
  "attendance",
  "shifts",
  "duty_rosters",
  "leave",
  "payroll",
  "staff_credentials",
  "staff_training",

  // Supply chain
  "inventory",
  "vendors",
  "purchase_requests",
  "purchase_orders",
  "goods_receipts",
  "stock_transfers",
  "stock_adjustments",
  "assets",

  // Hospital support services
  "physiotherapy",
  "diet_plans",
  "canteen",
  "food_orders",
  "ambulance",
  "housekeeping",
  "laundry",
  "maintenance",
  "biomedical_equipment",
  "sterilization",
  "medical_waste",
  "security",
  "visitors",

  // Quality and compliance
  "quality_management",
  "infection_control",
  "incident_reports",
  "patient_feedback",
  "compliance",
  "audit_logs",

  // Shared services
  "approvals",
  "files",
  "reports",
  "activity",
  "notifications",
  "messages",
  "tasks",
  "integrations",
] as const;

export type Resource = (typeof RESOURCES)[number];
