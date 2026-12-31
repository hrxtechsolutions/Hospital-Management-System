import "dotenv/config";
import pg from "pg";
import { ROLES } from "../shared/rbac/roles.ts";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.error("Missing DATABASE_URL in environment (.env).");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

function inferRoleCategory(role) {
  if (["SuperAdmin", "Admin", "HospitalManagement", "DepartmentHead", "BranchManager"].includes(role)) {
    return "Administration";
  }
  if (["Reception", "AdmissionOfficer", "DischargeOfficer", "Patient"].includes(role)) {
    return "Patient Services";
  }
  if (["Doctor", "Surgeon", "Anesthesiologist", "Nurse", "NursingSupervisor", "Physiotherapist", "Dietitian"].includes(role)) {
    return "Clinical";
  }
  if (["Lab", "Pathologist", "LabTechnician", "Radiologist", "RadiologyTechnician", "BloodBankStaff"].includes(role)) {
    return "Diagnostics";
  }
  if (["Pharmacy", "PharmacyTechnician"].includes(role)) {
    return "Pharmacy";
  }
  if (["Cashier", "Accountant", "InsuranceOfficer"].includes(role)) {
    return "Finance";
  }
  if (role === "HR") return "Human Resources";
  if (["InventoryManager", "ProcurementOfficer"].includes(role)) return "Supply Chain";
  if (["QualityOfficer", "InfectionControlOfficer", "Auditor", "ITSupport"].includes(role)) {
    return "Compliance & IT";
  }
  return "Hospital Operations";
}

async function seedDev() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Fictional branches (zero real data)
    const branches = [
      ["BRN-001", "MAIN", "niramio Main Campus (Dev)", "Bengaluru"],
      ["BRN-002", "NORTH", "niramio North Clinic (Dev)", "Bengaluru"],
    ];
    for (const [id, code, name, city] of branches) {
      await client.query(
        `INSERT INTO branches (id, code, name, city, status, created_by, updated_by)
         VALUES ($1,$2,$3,$4,'Active','seed-dev','seed-dev')
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           city = EXCLUDED.city,
           updated_at = NOW(),
           updated_by = 'seed-dev'`,
        [id, code, name, city],
      );
    }

    // 2. All canonical roles from shared/rbac/roles.ts
    for (const roleCode of ROLES) {
      await client.query(
        `INSERT INTO roles (code, category, description, is_system, is_enabled, created_by, updated_by)
         VALUES ($1,$2,$3,TRUE,TRUE,'seed-dev','seed-dev')
         ON CONFLICT (code) DO UPDATE SET
           category = EXCLUDED.category,
           updated_at = NOW(),
           updated_by = 'seed-dev'`,
        [roleCode, inferRoleCategory(roleCode), `${roleCode} canonical RBAC role`],
      );
    }

    // 3. Synthetic staff profiles & assignments for existing demo users (if present)
    const demoStaff = [
      ["STF-101", "USR-101", "EMP-0101", "Aarav Mehta", "Hospital Administrator", "BRN-001", "Admin", "Registration Desk"],
      ["STF-102", "USR-102", "EMP-0102", "Neha Kulkarni", "Front Desk Coordinator", "BRN-001", "Reception", "Registration Desk"],
      ["STF-103", "USR-103", "EMP-0103", "Dr. Rohan Deshmukh", "Senior Physician", "BRN-001", "Doctor", "OPD-1"],
      ["STF-104", "USR-104", "EMP-0104", "Sister Kavya Nair", "Charge Nurse", "BRN-001", "Nurse", "General Ward"],
      ["STF-105", "USR-105", "EMP-0105", "Suresh Iyer", "Lab Officer", "BRN-001", "Lab", "Central Laboratory"],
      ["STF-106", "USR-106", "EMP-0106", "Pooja Sharma", "Chief Pharmacist", "BRN-001", "Pharmacy", "OPD Pharmacy"],
      ["STF-107", "USR-107", "EMP-0107", "Kiran Rao", "Billing Cashier", "BRN-001", "Cashier", "Billing Desk"],
    ];

    const existingUsersRes = await client.query(`SELECT id FROM users`);
    const existingUsers = new Set(existingUsersRes.rows.map((r) => r.id));

    for (const [staffId, userId, empCode, fullName, designation, branchId, roleCode, locName] of demoStaff) {
      if (!existingUsers.has(userId)) continue;
      await client.query(
        `INSERT INTO staff_profiles (id, user_id, employee_code, full_name, designation, primary_branch_id, status, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,'Active','seed-dev','seed-dev')
         ON CONFLICT (id) DO NOTHING`,
        [staffId, userId, empCode, fullName, designation, branchId],
      );
      const asnId = `ASN-${staffId.slice(4)}`;
      await client.query(
        `INSERT INTO staff_assignments (id, user_id, role_code, branch_id, location_name, shift_label, status, created_by, updated_by)
         VALUES ($1,$2,$3,$4,(SELECT name FROM locations WHERE name = $5),'General','Active','seed-dev','seed-dev')
         ON CONFLICT (id) DO NOTHING`,
        [asnId, userId, roleCode, branchId, locName],
      );
    }

    // 4. Sample scoped document metadata (synthetic, no real patient data)
    await client.query(
      `INSERT INTO document_metadata (
         id, branch_id, owner_domain, entity_type, entity_id,
         file_name, mime_type, size_bytes, visibility_scope, retention_until,
         status, created_by, updated_by
       ) VALUES (
         'DOCMETA-DEV-001', 'BRN-001', 'D1', 'branch', 'BRN-001',
         'dev-onboarding-checklist.txt', 'text/plain', 512, 'branch', CURRENT_DATE + 180,
         'Active', 'seed-dev', 'seed-dev'
       )
       ON CONFLICT (id) DO NOTHING`,
    );

    // 5. Sample durable outbox event + structured audit log
    await client.query(
      `INSERT INTO outbox_events (
         event_id, event_type, event_version, source_domain,
         entity_type, entity_id, request_id, actor_user_id, actor_role,
         payload, status
       ) VALUES (
         'evt_seed_d1_02_001', 'platform.activity.logged', '1.0', 'D1',
         'branch', 'BRN-001', 'req_seed_dev', 'system', 'System',
         '{"note":"Synthetic D1-02 dev seed completed"}'::jsonb, 'Published'
       )
       ON CONFLICT (event_id) DO NOTHING`,
    );

    await client.query(
      `INSERT INTO audit_logs (
         request_id, actor_user_id, actor_role, branch_id,
         entity_type, entity_id, action, metadata
       ) SELECT
         'req_seed_dev', 'system', 'System', 'BRN-001',
         'migration', '002_foundation_identities_outbox.sql', 'seed',
         '{"synthetic":true}'::jsonb
       WHERE NOT EXISTS (
         SELECT 1 FROM audit_logs WHERE request_id = 'req_seed_dev'
       )`,
    );

    await client.query("COMMIT");
    console.log(`Seeded dev foundation: ${branches.length} branches, ${ROLES.length} roles, synthetic staff/docs/outbox.`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seedDev().catch((err) => {
  console.error("Dev seed failed:", err.message);
  process.exit(1);
});
