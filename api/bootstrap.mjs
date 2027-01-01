import pg from "pg";

const { Pool } = pg;
let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 2,
    });
  }
  return pool;
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "Method not allowed." });
  try {
    const db = getPool();
    const expired = await db
      .query(`DELETE FROM stored_files WHERE expires_at <= CURRENT_DATE RETURNING id, name`)
      .catch(() => ({ rowCount: 0, rows: [] }));

    const [departments, approvals, files, users, patients, doctors, appointments, billing, activity] =
      await Promise.all([
        db.query(`SELECT id, code, name, category_id, category_name, workflow, records, module_link, status FROM departments ORDER BY id`),
        db.query(`SELECT id, title, details, requested_by AS "requestedBy", approver, auto_next_step AS "autoNextStep", status, updated_at AS "updatedAt" FROM approvals ORDER BY created_at DESC`),
        db.query(`SELECT id, name, category, size_label AS "sizeLabel", uploaded_by AS "uploadedBy", location, to_char(uploaded_at, 'YYYY-MM-DD') AS "uploadedAt", to_char(expires_at, 'YYYY-MM-DD') AS "expiresAt", (content_base64 IS NOT NULL) AS "hasContent" FROM stored_files ORDER BY uploaded_at DESC`),
        db.query(`SELECT id, name, email, role, status FROM users ORDER BY id`),
        db.query(`SELECT id, name, email, phone, dob, blood, allergies, conditions, emergency, insurance, address, status FROM patients ORDER BY id`),
        db.query(`SELECT id, name, specialty, days, start_time AS "start", end_time AS "end", status FROM doctors ORDER BY id`),
        db.query(`SELECT id, name, patient_id AS patient, doctor_id AS doctor, location, visit_date AS date, visit_time AS time, status FROM appointments ORDER BY created_at DESC`),
        db.query(`SELECT id, name, kind, patient_id AS patient, total_cents AS total, paid_cents AS paid, amount_cents AS amount, method, bill_ref AS bill, items, record_date AS date, status FROM billing_records ORDER BY created_at DESC`),
        db.query(`SELECT id, role, event, to_char(logged_at AT TIME ZONE 'Asia/Kolkata', 'Mon DD, HH24:MI') AS time FROM activity_logs ORDER BY logged_at DESC LIMIT 80`),
      ]);

    return res.status(200).json({
      ok: true,
      autoDeleted: expired.rows,
      departments: departments.rows,
      approvals: approvals.rows,
      files: files.rows,
      users: users.rows,
      patients: patients.rows,
      doctors: doctors.rows,
      appointments: appointments.rows,
      billing: billing.rows,
      activity: activity.rows,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
