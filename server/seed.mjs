import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";

const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

function hashPassword(pw) {
  return crypto.createHash("sha256").update(`carepoint:${pw}`).digest("hex");
}

function parseDepartments() {
  const src = fs.readFileSync(path.resolve("src/departments.ts"), "utf8");
  const categories = [];
  const catBlockRegex = /\{\s*id:\s*(\d+),\s*name:\s*"([^"]+)",\s*workflow:\s*"([^"]+)",\s*records:\s*"([^"]+)",(?:\s*moduleLink:\s*"([^"]+)",)?\s*items:\s*\[([\s\S]*?)\],\s*\}/g;
  let match;
  while ((match = catBlockRegex.exec(src)) !== null) {
    const [, catId, catName, workflow, records, moduleLink, itemsBlock] = match;
    const itemRegex = /\[\s*(\d+),\s*"([^"]+)"\s*\]/g;
    let im;
    while ((im = itemRegex.exec(itemsBlock)) !== null) {
      categories.push({
        id: Number(im[1]),
        code: `DEPT-${String(im[1]).padStart(3, "0")}`,
        name: im[2],
        categoryId: Number(catId),
        categoryName: catName,
        workflow,
        records,
        moduleLink: moduleLink || null,
      });
    }
  }
  return categories;
}

async function seed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Seed all 195 departments
    const departments = parseDepartments();
    console.log(`Seeding ${departments.length} departments...`);
    for (const d of departments) {
      await client.query(
        `INSERT INTO departments (id, code, name, category_id, category_name, workflow, records, module_link, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Active')
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           category_id = EXCLUDED.category_id,
           category_name = EXCLUDED.category_name,
           workflow = EXCLUDED.workflow,
           records = EXCLUDED.records,
           module_link = EXCLUDED.module_link`,
        [d.id, d.code, d.name, d.categoryId, d.categoryName, d.workflow, d.records, d.moduleLink],
      );
    }

    // 2. Seed locations
    const locations = [
      ["OPD-1", "Outpatient clinic · Ground floor", ["Admin", "Reception", "Doctor", "Nurse"]],
      ["OPD-2", "Outpatient clinic · First floor", ["Admin", "Reception", "Doctor"]],
      ["Emergency", "24/7 triage & urgent care", ["Admin", "Doctor", "Nurse"]],
      ["General Ward", "Inpatient beds & general nursing", ["Admin", "Doctor", "Nurse"]],
      ["Pediatric Ward", "Child care ward & observations", ["Admin", "Doctor", "Nurse"]],
      ["Registration Desk", "New arrivals, check-ins & queues", ["Admin", "Reception", "Cashier"]],
      ["Central Laboratory", "Sample processing & verified reports", ["Admin", "Lab"]],
      ["Diagnostic Sample Desk", "Specimen collection & labeling", ["Admin", "Lab"]],
      ["OPD Pharmacy", "Outpatient prescription dispensing", ["Admin", "Pharmacy"]],
      ["IPD Pharmacy", "Inpatient ward medication supply", ["Admin", "Pharmacy"]],
      ["Emergency Pharmacy", "Urgent & critical medicine counter", ["Admin", "Pharmacy"]],
      ["Billing Desk", "Invoices, payments & receipts", ["Admin", "Cashier"]],
      ["Patient Portal", "Your visits, reports & bills", ["Patient"]],
    ];
    for (const [name, desc, roles] of locations) {
      await client.query(
        `INSERT INTO locations (name, description, allowed_roles)
         VALUES ($1,$2,$3)
         ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description, allowed_roles = EXCLUDED.allowed_roles`,
        [name, desc, roles],
      );
    }

    // 3. Seed login credentials for every role
    const demoPassHash = hashPassword("CarePointDemo!");
    const users = [
      ["USR-101", "Aarav Mehta", "admin@carepoint.example", "Admin"],
      ["USR-102", "Neha Kulkarni", "reception@carepoint.example", "Reception"],
      ["USR-103", "Dr. Rohan Deshmukh", "doctor@carepoint.example", "Doctor"],
      ["USR-104", "Sister Kavya Nair", "nurse@carepoint.example", "Nurse"],
      ["USR-105", "Suresh Iyer", "lab@carepoint.example", "Lab"],
      ["USR-106", "Pooja Sharma", "pharmacy@carepoint.example", "Pharmacy"],
      ["USR-107", "Kiran Rao", "cashier@carepoint.example", "Cashier"],
      ["USR-108", "Ananya Rao", "patient@carepoint.example", "Patient"],
    ];
    for (const [id, name, email, role] of users) {
      await client.query(
        `INSERT INTO users (id, name, email, role, password_hash, status)
         VALUES ($1,$2,$3,$4,$5,'Active')
         ON CONFLICT (id) DO NOTHING`,
        [id, name, email, role, demoPassHash],
      );
    }

    // 4. Seed doctors
    const doctors = [
      ["DOC-101", "Dr. Rohan Deshmukh", "Cardiology", "Mon-Fri", "09:00", "17:00"],
      ["DOC-102", "Dr. Meera Nair", "Neurology", "Mon-Sat", "10:00", "16:00"],
      ["DOC-103", "Dr. Vikram Patel", "Pediatrics", "Mon-Fri", "09:30", "16:30"],
      ["DOC-104", "Dr. Anjali Verma", "Orthopedics", "Tue-Sat", "10:00", "17:00"],
    ];
    for (const [id, name, specialty, days, start, end] of doctors) {
      await client.query(
        `INSERT INTO doctors (id, name, specialty, days, start_time, end_time, status)
         VALUES ($1,$2,$3,$4,$5,$6,'Active')
         ON CONFLICT (id) DO NOTHING`,
        [id, name, specialty, days, start, end],
      );
    }

    // 5. Seed patients
    const patients = [
      ["PAT-101", "Ananya Rao", "patient@carepoint.example", "9876543210", "1992-04-12", "O+", "Penicillin", "Hypertension", "9876543211", "Star Health", "Hyderabad"],
      ["PAT-102", "Rakesh Verma", "rakesh.verma@carepoint.example", "9845012345", "1985-08-21", "B+", "None", "Diabetes", "9845012346", "HDFC Ergo", "Hyderabad"],
      ["PAT-103", "Priya Menon", "priya.menon@carepoint.example", "9812345678", "1998-01-19", "A+", "Dust", "Asthma", "9812345679", "Self-pay", "Secunderabad"],
      ["PAT-104", "Arjun Reddy", "arjun.reddy@carepoint.example", "9900112233", "1979-11-03", "AB+", "None", "None", "9900112234", "ICICI Lombard", "Hyderabad"],
    ];
    for (const p of patients) {
      await client.query(
        `INSERT INTO patients (id, name, email, phone, dob, blood, allergies, conditions, emergency, insurance, address, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'Active')
         ON CONFLICT (id) DO NOTHING`,
        p,
      );
    }

    // 6. Seed approvals
    const todayLabel = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const approvals = [
      ["APR-101", "Cardiology referral for Ananya Rao", "Routine follow-up after elevated blood pressure check.", "Reception", "Consult Doctor", "Books appointment slot & notifies patient automatically.", "Waiting", todayLabel],
      ["APR-102", "Release CBC lab report", "Test completed and verified. Ready to share with doctor and patient.", "Lab", "Lab Lead", "Publishes report & adds charge to bill automatically.", "Waiting", todayLabel],
      ["APR-103", "Discharge clearance · Bed A-102", "Final vitals recorded and discharge summary prepared.", "Nurse", "Consult Doctor", "Frees bed, creates final bill & alerts housekeeping.", "Waiting", todayLabel],
      ["APR-104", "Medicine substitution · Amoxicillin", "Generic equivalent ready to dispense.", "Pharmacy", "Consult Doctor", "Dispenses order, updates batch stock & prints label.", "Approved", todayLabel],
    ];
    for (const a of approvals) {
      await client.query(
        `INSERT INTO approvals (id, title, details, requested_by, approver, auto_next_step, status, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        a,
      );
    }

    // 7. Seed stored files (including one expiring soon & one expired > 180 days to verify auto-delete)
    const files = [
      ["DOC-1001", "cbc-panel-report.pdf", "Lab report", "248 KB", "Lab", "Central Laboratory", 8],
      ["DOC-1002", "chest-xray-ward-a.pdf", "Scan / Imaging", "1.4 MB", "Doctor", "General Ward", 42],
      ["DOC-1003", "admission-consent-signed.pdf", "Consent form", "312 KB", "Reception", "Registration Desk", 95],
      ["DOC-1004", "prescription-batch-09.pdf", "Prescription", "124 KB", "Pharmacy", "OPD Pharmacy", 169],
      ["DOC-1005", "legacy-invoice-archive.pdf", "Invoice", "190 KB", "Cashier", "Billing Desk", 192],
    ];
    for (const [id, name, cat, sizeLabel, by, loc, ageDays] of files) {
      await client.query(
        `INSERT INTO stored_files (id, name, category, size_label, uploaded_by, location, uploaded_at, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6, CURRENT_DATE - $7::int, CURRENT_DATE - $7::int + 180)
         ON CONFLICT (id) DO NOTHING`,
        [id, name, cat, sizeLabel, by, loc, ageDays],
      );
    }

    // 8. Seed initial activity log
    await client.query(
      `INSERT INTO activity_logs (role, event) VALUES ('Admin', 'Neon Postgres database seeded with 195 departments and role logins')`,
    );

    await client.query("COMMIT");
    console.log("Seed complete!");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Seed failed:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
