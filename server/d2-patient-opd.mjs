/**
 * D2-Owned Backend Router: Patient Master, MRN, Appointments, OPD Queue,
 * Encounters, Clinical Orders/Prescriptions/Referrals & Patient Portal.
 *
 * Ownership boundaries:
 * - D1: Auth, RBAC, organization/branch governance
 * - D2: This router (Patient Access, OPD & Patient Portal)
 * - D3: Emergency/IPD/Nursing/Surgery/Discharge
 * - D4: Lab/Radiology verification & Pharmacy dispensing
 * - D5: Billing/Finance/Insurance
 */

import express from "express";
import { dispatchFinanceEvent } from "./d5-event-hooks.mjs";

function getActor(req) {
  return {
    role: String(req.headers["x-hms-role"] || req.query.role || "Reception"),
    userId: String(req.headers["x-hms-user-id"] || "USR-SYSTEM"),
    hospitalId: String(req.headers["x-hms-hospital-id"] || "HOSP-001"),
    branchId: String(req.headers["x-hms-branch-id"] || "OPD-1"),
    patientId: req.headers["x-hms-patient-id"] ? String(req.headers["x-hms-patient-id"]) : null,
  };
}

function requireRole(allowed) {
  return (req, res, next) => {
    const actor = getActor(req);
    if (actor.role === "Admin" || actor.role === "SuperAdmin" || allowed.includes(actor.role)) {
      req.hmsActor = actor;
      return next();
    }
    return res.status(403).json({
      ok: false,
      error: "FORBIDDEN",
      message: `Role '${actor.role}' is not authorized for this D2 operation.`,
    });
  };
}

function maskPhone(phone) {
  if (!phone || phone.length < 4) return phone || "";
  return `${"*".repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
}

let schemaReady = false;
async function ensureD2Schema(pool) {
  if (schemaReady) return;
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d2_mrn_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d2_pat_seq START 2001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d2_apt_seq START 2001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d2_enc_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d2_ord_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d2_rx_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d2_ref_seq START 1001`);

  await pool.query(`
    ALTER TABLE patients
      ADD COLUMN IF NOT EXISTS mrn TEXT,
      ADD COLUMN IF NOT EXISTS hospital_id TEXT NOT NULL DEFAULT 'HOSP-001',
      ADD COLUMN IF NOT EXISTS home_branch_id TEXT NOT NULL DEFAULT 'OPD-1',
      ADD COLUMN IF NOT EXISTS sex TEXT NOT NULL DEFAULT 'PreferNotToSay',
      ADD COLUMN IF NOT EXISTS guardian_name TEXT,
      ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'English',
      ADD COLUMN IF NOT EXISTS consent_status TEXT DEFAULT 'Granted',
      ADD COLUMN IF NOT EXISTS identity_status TEXT DEFAULT 'Verified',
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_patients_hosp_mrn ON patients (hospital_id, mrn) WHERE mrn IS NOT NULL`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_patients_hosp_phone ON patients (hospital_id, phone)`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS opd_encounters (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL DEFAULT 'HOSP-001',
      branch_id TEXT NOT NULL DEFAULT 'OPD-1',
      department_name TEXT NOT NULL DEFAULT 'General medicine',
      patient_id TEXT NOT NULL,
      appointment_id TEXT,
      doctor_id TEXT NOT NULL,
      encounter_type TEXT NOT NULL DEFAULT 'OPD',
      chief_complaint TEXT,
      examination TEXT,
      diagnosis TEXT,
      treatment_plan TEXT,
      followup_date TEXT,
      handoff_target TEXT,
      note_status TEXT NOT NULL DEFAULT 'Draft',
      note_version INTEGER NOT NULL DEFAULT 1,
      signed_by TEXT,
      signed_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'Planned',
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS opd_queue_tokens (
      id TEXT PRIMARY KEY,
      token_number TEXT NOT NULL,
      hospital_id TEXT NOT NULL DEFAULT 'HOSP-001',
      branch_id TEXT NOT NULL DEFAULT 'OPD-1',
      department_name TEXT NOT NULL DEFAULT 'General medicine',
      appointment_id TEXT,
      encounter_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Normal',
      status TEXT NOT NULL DEFAULT 'Waiting',
      issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      called_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS d2_clinical_orders (
      id TEXT PRIMARY KEY,
      encounter_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      category TEXT NOT NULL,
      test_name TEXT NOT NULL,
      indication TEXT,
      priority TEXT NOT NULL DEFAULT 'Routine',
      status TEXT NOT NULL DEFAULT 'Signed',
      result_summary TEXT,
      release_status TEXT NOT NULL DEFAULT 'PendingVerification',
      released_by TEXT,
      released_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS d2_prescriptions (
      id TEXT PRIMARY KEY,
      encounter_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      medication_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      route TEXT NOT NULL DEFAULT 'Oral',
      frequency TEXT NOT NULL,
      duration_days INTEGER NOT NULL DEFAULT 5,
      quantity INTEGER NOT NULL DEFAULT 1,
      instructions TEXT,
      status TEXT NOT NULL DEFAULT 'Signed',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS d2_referrals (
      id TEXT PRIMARY KEY,
      encounter_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      from_doctor_id TEXT NOT NULL,
      to_department TEXT NOT NULL,
      to_doctor_id TEXT,
      reason TEXT NOT NULL,
      urgency TEXT NOT NULL DEFAULT 'Routine',
      status TEXT NOT NULL DEFAULT 'Requested',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS d2_patient_consents (
      id SERIAL PRIMARY KEY,
      patient_id TEXT NOT NULL,
      caregiver_name TEXT NOT NULL,
      caregiver_contact TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'ReadReleasedRecords',
      status TEXT NOT NULL DEFAULT 'Active',
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMPTZ
    )
  `);

  schemaReady = true;
}

export function createD2Router(pool, broadcast) {
  const router = express.Router();

  router.use(async (_req, res, next) => {
    try {
      await ensureD2Schema(pool);
      next();
    } catch (err) {
      res.status(503).json({ ok: false, error: "DB_UNAVAILABLE", message: err.message });
    }
  });

  // 1. Search patients (minimal PII, paginated, org-scoped)
  router.get(
    "/patients/search",
    requireRole(["Reception", "Doctor", "Nurse", "Lab", "Pharmacy", "MedicalRecordsOfficer"]),
    async (req, res) => {
      try {
        const { hospitalId } = req.hmsActor;
        const q = String(req.query.q || "").trim();
        const limit = Math.min(50, Math.max(1, Number(req.query.limit || 25)));
        const offset = Math.max(0, Number(req.query.offset || 0));
        const like = `%${q}%`;
        const where = q
          ? `hospital_id = $1 AND (LOWER(name) LIKE LOWER($2) OR LOWER(COALESCE(mrn,'')) LIKE LOWER($2) OR LOWER(id) LIKE LOWER($2) OR COALESCE(phone,'') LIKE $2)`
          : `hospital_id = $1`;
        const params = q ? [hospitalId, like] : [hospitalId];

        const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM patients WHERE ${where}`, params);
        const rowsRes = await pool.query(
          `SELECT id, mrn, name, dob, sex, phone, status, home_branch_id AS "homeBranchId"
           FROM patients WHERE ${where}
           ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
          [...params, limit, offset],
        );
        res.json({
          ok: true,
          total: countRes.rows[0].total,
          limit,
          offset,
          items: rowsRes.rows.map((r) => ({ ...r, phoneMasked: maskPhone(r.phone) })),
        });
      } catch (err) {
        res.status(500).json({ ok: false, error: "SEARCH_FAILED", message: err.message });
      }
    },
  );

  // 2. Paginated Patient Directory
  router.get(
    "/patients",
    requireRole(["Reception", "Doctor", "Nurse", "MedicalRecordsOfficer"]),
    async (req, res) => {
      try {
        const { hospitalId } = req.hmsActor;
        const limit = Math.min(50, Math.max(1, Number(req.query.limit || 25)));
        const offset = Math.max(0, Number(req.query.offset || 0));
        const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM patients WHERE hospital_id = $1`, [hospitalId]);
        const rowsRes = await pool.query(
          `SELECT id, mrn, name, email, phone, dob, sex, blood, allergies, conditions, emergency, insurance, address,
                  guardian_name AS "guardianName", preferred_language AS "preferredLanguage", consent_status AS "consentStatus",
                  identity_status AS "identityStatus", home_branch_id AS "homeBranchId", status
           FROM patients WHERE hospital_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
          [hospitalId, limit, offset],
        );
        res.json({ ok: true, total: countRes.rows[0].total, limit, offset, items: rowsRes.rows });
      } catch (err) {
        res.status(500).json({ ok: false, error: "LIST_FAILED", message: err.message });
      }
    },
  );

  // 3. Register Patient (Transactional MRN + Duplicate Review 409)
  router.post("/patients", requireRole(["Reception"]), async (req, res) => {
    const client = await pool.connect();
    try {
      const { hospitalId, branchId, role } = req.hmsActor;
      const b = req.body || {};
      const name = String(b.name || "").trim();
      const dob = String(b.dob || "").trim();
      const phone = String(b.phone || "").trim();
      const today = new Date().toISOString().slice(0, 10);

      if (!name || !dob) {
        return res.status(400).json({ ok: false, error: "VALIDATION_ERROR", message: "Full name and date of birth are required." });
      }
      if (dob > today) {
        return res.status(400).json({ ok: false, error: "INVALID_DOB", message: "Date of birth cannot be in the future." });
      }

      await client.query("BEGIN");

      if (!b.confirmNotDuplicate) {
        const dup = await client.query(
          `SELECT id, mrn, name, dob, phone, home_branch_id AS "homeBranchId"
           FROM patients
           WHERE hospital_id = $1 AND ((phone IS NOT NULL AND phone <> '' AND phone = $2) OR (LOWER(name) = LOWER($3) AND dob = $4))
           LIMIT 5`,
          [hospitalId, phone, name, dob],
        );
        if (dup.rowCount > 0) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            ok: false,
            error: "DUPLICATE_PATIENT_REVIEW_REQUIRED",
            message: "Potential duplicate patient found. Verify identity or confirm new registration.",
            candidates: dup.rows.map((c) => ({ ...c, phoneMasked: maskPhone(c.phone) })),
          });
        }
      }

      const patSeq = await client.query(`SELECT nextval('d2_pat_seq') AS n`);
      const mrnSeq = await client.query(`SELECT nextval('d2_mrn_seq') AS n`);
      const year = new Date().getFullYear();
      const patientId = `PAT-${patSeq.rows[0].n}`;
      const mrn = `MRN-${year}-${String(mrnSeq.rows[0].n).padStart(6, "0")}`;

      const inserted = await client.query(
        `INSERT INTO patients (
          id, mrn, hospital_id, home_branch_id, name, email, phone, dob, sex, blood,
          allergies, conditions, emergency, insurance, address, guardian_name, preferred_language, consent_status, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'Active')
        RETURNING id, mrn, name, email, phone, dob, sex, blood, allergies, conditions, emergency, insurance, address, status, home_branch_id AS "homeBranchId"`,
        [
          patientId,
          mrn,
          hospitalId,
          b.homeBranchId || branchId,
          name,
          b.email || null,
          phone || null,
          dob,
          b.sex || "PreferNotToSay",
          b.blood || null,
          b.allergies || null,
          b.conditions || null,
          b.emergency || null,
          b.insurance || null,
          b.address || null,
          b.guardianName || null,
          b.preferredLanguage || "English",
          b.consentStatus || "Granted",
        ],
      );

      await client.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
        role,
        `Registered patient ${name} (${patientId} · ${mrn})`,
      ]);
      await client.query("COMMIT");
      broadcast?.("update", { resource: "patients", id: patientId });
      res.status(201).json({ ok: true, patient: inserted.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: "REGISTRATION_FAILED", message: err.message });
    } finally {
      client.release();
    }
  });

  // 4. Patient Detail Lookup (enforces Patient own-record isolation)
  router.get(
    "/patients/:patientId",
    requireRole(["Reception", "Doctor", "Nurse", "MedicalRecordsOfficer", "Patient"]),
    async (req, res) => {
      try {
        const { role, hospitalId, patientId: actorPatientId } = req.hmsActor;
        const targetId = req.params.patientId;
        if (role === "Patient" && actorPatientId !== targetId) {
          return res.status(403).json({ ok: false, error: "FORBIDDEN", message: "Patients can only access their own record." });
        }
        const pRes = await pool.query(`SELECT * FROM patients WHERE id = $1 AND hospital_id = $2`, [targetId, hospitalId]);
        if (!pRes.rowCount) return res.status(404).json({ ok: false, error: "NOT_FOUND", message: "Patient not found." });

        const [apts, encs, orders, rxs] = await Promise.all([
          pool.query(`SELECT * FROM appointments WHERE patient_id = $1 ORDER BY visit_date DESC, visit_time DESC`, [targetId]),
          pool.query(`SELECT * FROM opd_encounters WHERE patient_id = $1 ORDER BY started_at DESC`, [targetId]),
          pool.query(
            role === "Patient"
              ? `SELECT * FROM d2_clinical_orders WHERE patient_id = $1 AND release_status = 'Released' ORDER BY created_at DESC`
              : `SELECT * FROM d2_clinical_orders WHERE patient_id = $1 ORDER BY created_at DESC`,
            [targetId],
          ),
          pool.query(`SELECT * FROM d2_prescriptions WHERE patient_id = $1 ORDER BY created_at DESC`, [targetId]),
        ]);
        res.json({
          ok: true,
          patient: pRes.rows[0],
          appointments: apts.rows,
          encounters: encs.rows,
          orders: orders.rows,
          prescriptions: rxs.rows,
        });
      } catch (err) {
        res.status(500).json({ ok: false, error: "DETAIL_FAILED", message: err.message });
      }
    },
  );

  // 5. Update Patient Demographics (Audited)
  router.patch("/patients/:patientId", requireRole(["Reception", "MedicalRecordsOfficer"]), async (req, res) => {
    try {
      const { hospitalId, role } = req.hmsActor;
      const b = req.body || {};
      const updated = await pool.query(
        `UPDATE patients SET
          name = COALESCE($1, name),
          phone = COALESCE($2, phone),
          email = COALESCE($3, email),
          address = COALESCE($4, address),
          emergency = COALESCE($5, emergency),
          insurance = COALESCE($6, insurance),
          allergies = COALESCE($7, allergies),
          conditions = COALESCE($8, conditions),
          updated_at = NOW()
         WHERE id = $9 AND hospital_id = $10
         RETURNING id, mrn, name, phone, email, address, status`,
        [b.name, b.phone, b.email, b.address, b.emergency, b.insurance, b.allergies, b.conditions, req.params.patientId, hospitalId],
      );
      if (!updated.rowCount) return res.status(404).json({ ok: false, error: "NOT_FOUND", message: "Patient not found." });
      await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [role, `Updated patient ${req.params.patientId}`]);
      broadcast?.("update", { resource: "patients", id: req.params.patientId });
      res.json({ ok: true, patient: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: "UPDATE_FAILED", message: err.message });
    }
  });

  // 6. Appointments: List (paginated) & Transactional Slot Reservation
  router.get("/appointments", requireRole(["Reception", "Doctor", "Nurse", "Patient"]), async (req, res) => {
    try {
      const { role, patientId } = req.hmsActor;
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || 25)));
      const offset = Math.max(0, Number(req.query.offset || 0));
      const where = role === "Patient" ? `WHERE a.patient_id = $1` : ``;
      const params = role === "Patient" ? [patientId] : [];
      const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM appointments a ${where}`, params);
      const rowsRes = await pool.query(
        `SELECT a.*, p.name AS "patientName", p.mrn AS "patientMrn", d.name AS "doctorName"
         FROM appointments a
         LEFT JOIN patients p ON p.id = a.patient_id
         LEFT JOIN doctors d ON d.id = a.doctor_id
         ${where}
         ORDER BY a.visit_date DESC, a.visit_time ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      );
      res.json({ ok: true, total: countRes.rows[0].total, limit, offset, items: rowsRes.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: "APPOINTMENTS_FAILED", message: err.message });
    }
  });

  router.post("/appointments", requireRole(["Reception", "Patient"]), async (req, res) => {
    const client = await pool.connect();
    try {
      const { role, branchId, patientId: actorPatientId } = req.hmsActor;
      const b = req.body || {};
      const patientId = role === "Patient" ? actorPatientId : b.patientId;
      if (!patientId || !b.doctorId || !b.visitDate || !b.visitTime) {
        return res.status(400).json({ ok: false, error: "VALIDATION_ERROR", message: "patientId, doctorId, visitDate, and visitTime are required." });
      }
      await client.query("BEGIN");
      const conflict = await client.query(
        `SELECT id FROM appointments WHERE doctor_id = $1 AND visit_date = $2 AND visit_time = $3 AND status IN ('Confirmed','CheckedIn') FOR UPDATE`,
        [b.doctorId, b.visitDate, b.visitTime],
      );
      if (conflict.rowCount > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({ ok: false, error: "SLOT_CONFLICT", message: "Selected doctor slot is already booked." });
      }
      const seq = await client.query(`SELECT nextval('d2_apt_seq') AS n`);
      const aptId = `APT-${seq.rows[0].n}`;
      const inserted = await client.query(
        `INSERT INTO appointments (id, name, patient_id, doctor_id, location, visit_date, visit_time, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Confirmed') RETURNING *`,
        [aptId, b.reason || "OPD Consultation", patientId, b.doctorId, b.location || branchId, b.visitDate, b.visitTime],
      );
      await client.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [role, `Booked appointment ${aptId} for ${patientId}`]);
      await client.query("COMMIT");
      broadcast?.("update", { resource: "appointments", id: aptId });
      res.status(201).json({ ok: true, appointment: inserted.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: "BOOKING_FAILED", message: err.message });
    } finally {
      client.release();
    }
  });

  // 7. OPD Check-In, Token & Queue Management (Prevents duplicate check-in)
  router.post("/opd/check-in", requireRole(["Reception", "Nurse"]), async (req, res) => {
    const client = await pool.connect();
    try {
      const { hospitalId, branchId, role } = req.hmsActor;
      const b = req.body || {};
      if (!b.patientId || !b.doctorId) {
        return res.status(400).json({ ok: false, error: "VALIDATION_ERROR", message: "patientId and doctorId are required." });
      }
      await client.query("BEGIN");
      const activeToken = await client.query(
        `SELECT id, token_number FROM opd_queue_tokens WHERE patient_id = $1 AND status IN ('Waiting','Called','InConsultation')`,
        [b.patientId],
      );
      if (activeToken.rowCount > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          ok: false,
          error: "DUPLICATE_CHECK_IN",
          message: `Patient already has active queue token ${activeToken.rows[0].token_number}.`,
        });
      }

      const encSeq = await client.query(`SELECT nextval('d2_enc_seq') AS n`);
      const encounterId = `ENC-${encSeq.rows[0].n}`;
      const tokenId = `TOK-${encSeq.rows[0].n}`;
      const branch = b.branchId || branchId || "OPD-1";
      const prefix = branch.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 4) || "OPD";
      const tokenNumber = `${prefix}-${String(encSeq.rows[0].n).slice(-3)}`;

      const enc = await client.query(
        `INSERT INTO opd_encounters (id, hospital_id, branch_id, department_name, patient_id, appointment_id, doctor_id, chief_complaint, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Arrived') RETURNING *`,
        [encounterId, hospitalId, branch, b.departmentName || "General medicine", b.patientId, b.appointmentId || null, b.doctorId, b.chiefComplaint || null],
      );
      const tok = await client.query(
        `INSERT INTO opd_queue_tokens (id, token_number, hospital_id, branch_id, department_name, appointment_id, encounter_id, patient_id, doctor_id, priority, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Waiting') RETURNING *`,
        [tokenId, tokenNumber, hospitalId, branch, b.departmentName || "General medicine", b.appointmentId || null, encounterId, b.patientId, b.doctorId, b.priority || "Normal"],
      );
      if (b.appointmentId) {
        await client.query(`UPDATE appointments SET status = 'CheckedIn' WHERE id = $1`, [b.appointmentId]);
      }
      await client.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [
        role,
        `OPD Check-in ${tokenNumber} · ${b.patientId} -> ${encounterId}`,
      ]);
      await client.query("COMMIT");
      broadcast?.("update", { resource: "queue", id: tokenId });
      res.status(201).json({ ok: true, encounter: enc.rows[0], token: tok.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: "CHECKIN_FAILED", message: err.message });
    } finally {
      client.release();
    }
  });

  router.get("/opd/queue", requireRole(["Reception", "Doctor", "Nurse"]), async (req, res) => {
    try {
      const { hospitalId } = req.hmsActor;
      const rows = await pool.query(
        `SELECT t.*, p.name AS "patientName", p.mrn AS "patientMrn", d.name AS "doctorName",
                EXTRACT(EPOCH FROM (NOW() - t.issued_at))::int / 60 AS "waitMinutes"
         FROM opd_queue_tokens t
         LEFT JOIN patients p ON p.id = t.patient_id
         LEFT JOIN doctors d ON d.id = t.doctor_id
         WHERE t.hospital_id = $1
         ORDER BY CASE t.status WHEN 'InConsultation' THEN 1 WHEN 'Called' THEN 2 WHEN 'Waiting' THEN 3 ELSE 4 END, t.issued_at ASC
         LIMIT 100`,
        [hospitalId],
      );
      res.json({ ok: true, items: rows.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: "QUEUE_FAILED", message: err.message });
    }
  });

  router.patch("/opd/queue/:tokenId", requireRole(["Reception", "Doctor", "Nurse"]), async (req, res) => {
    try {
      const { status } = req.body || {};
      const valid = ["Waiting", "Called", "InConsultation", "Completed", "Skipped", "Cancelled"];
      if (!valid.includes(status)) {
        return res.status(400).json({ ok: false, error: "INVALID_STATUS", message: "Invalid queue status." });
      }
      const updated = await pool.query(
        `UPDATE opd_queue_tokens SET
          status = $1,
          called_at = CASE WHEN $1 = 'Called' THEN NOW() ELSE called_at END,
          completed_at = CASE WHEN $1 IN ('Completed','Cancelled') THEN NOW() ELSE completed_at END
         WHERE id = $2 RETURNING *`,
        [status, req.params.tokenId],
      );
      if (!updated.rowCount) return res.status(404).json({ ok: false, error: "NOT_FOUND", message: "Token not found." });
      const tok = updated.rows[0];
      if (status === "InConsultation") {
        await pool.query(`UPDATE opd_encounters SET status = 'InProgress' WHERE id = $1`, [tok.encounter_id]);
      } else if (status === "Completed") {
        await pool.query(`UPDATE opd_encounters SET status = 'Completed', ended_at = NOW() WHERE id = $1`, [tok.encounter_id]);
        if (tok.appointment_id) {
          await pool.query(`UPDATE appointments SET status = 'Completed' WHERE id = $1`, [tok.appointment_id]);
        }
      }
      broadcast?.("update", { resource: "queue", id: req.params.tokenId });
      res.json({ ok: true, token: tok });
    } catch (err) {
      res.status(500).json({ ok: false, error: "QUEUE_UPDATE_FAILED", message: err.message });
    }
  });

  // 8. OPD Consultation, Clinical Orders, Prescriptions, Referrals & Portal Release
  router.post("/encounters/:encounterId/consult", requireRole(["Doctor"]), async (req, res) => {
    try {
      const { userId, role } = req.hmsActor;
      const b = req.body || {};
      const updated = await pool.query(
        `UPDATE opd_encounters SET
          chief_complaint = COALESCE($1, chief_complaint),
          examination = COALESCE($2, examination),
          diagnosis = COALESCE($3, diagnosis),
          treatment_plan = COALESCE($4, treatment_plan),
          followup_date = COALESCE($5, followup_date),
          handoff_target = COALESCE($6, handoff_target),
          note_status = CASE WHEN $7::boolean THEN 'Signed' ELSE note_status END,
          note_version = note_version + 1,
          signed_by = CASE WHEN $7::boolean THEN $8 ELSE signed_by END,
          signed_at = CASE WHEN $7::boolean THEN NOW() ELSE signed_at END,
          status = CASE WHEN $7::boolean THEN 'Completed' ELSE 'InProgress' END
         WHERE id = $9 RETURNING *`,
        [b.chiefComplaint, b.examination, b.diagnosis, b.treatmentPlan, b.followupDate, b.handoffTarget, Boolean(b.sign), userId, req.params.encounterId],
      );
      if (!updated.rowCount) return res.status(404).json({ ok: false, error: "NOT_FOUND", message: "Encounter not found." });
      await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [role, `Updated consultation ${req.params.encounterId}`]);
      if (Boolean(b.sign)) {
        const enc = updated.rows[0];
        await dispatchFinanceEvent(pool, {
          eventType: "D2_OPD_CONSULTATION",
          payload: { id: enc.id, encounterId: enc.id, patientId: enc.patient_id, serviceCode: "CONS-OPD", amountPaise: 50000 },
        }).catch(() => {});
      }
      broadcast?.("update", { resource: "encounters", id: req.params.encounterId });
      res.json({ ok: true, encounter: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: "CONSULT_FAILED", message: err.message });
    }
  });

  router.post("/encounters/:encounterId/orders", requireRole(["Doctor"]), async (req, res) => {
    try {
      const { userId } = req.hmsActor;
      const b = req.body || {};
      const seq = await pool.query(`SELECT nextval('d2_ord_seq') AS n`);
      const id = `ORD-${seq.rows[0].n}`;
      const inserted = await pool.query(
        `INSERT INTO d2_clinical_orders (id, encounter_id, patient_id, doctor_id, category, test_name, indication, priority, status, release_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Signed','PendingVerification') RETURNING *`,
        [id, req.params.encounterId, b.patientId, userId, b.category || "Laboratory", b.testName, b.indication || null, b.priority || "Routine"],
      );
      const ord = inserted.rows[0];
      await dispatchFinanceEvent(pool, {
        eventType: String(ord.category || "").toLowerCase().includes("radiology") ? "D2_RADIOLOGY_ORDER" : "D2_LAB_ORDER",
        payload: { id: ord.id, encounterId: ord.encounter_id, patientId: ord.patient_id, serviceCode: ord.test_name, amountPaise: 0 },
      }).catch(() => {});
      broadcast?.("update", { resource: "orders", id });
      res.status(201).json({ ok: true, order: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: "ORDER_FAILED", message: err.message });
    }
  });

  // Clinician-authorized patient release (separate from D4 verification)
  router.post("/orders/:orderId/release", requireRole(["Doctor"]), async (req, res) => {
    try {
      const { userId } = req.hmsActor;
      const updated = await pool.query(
        `UPDATE d2_clinical_orders SET release_status = 'Released', status = 'ReleasedToPatient', released_by = $1, released_at = NOW()
         WHERE id = $2 RETURNING *`,
        [userId, req.params.orderId],
      );
      if (!updated.rowCount) return res.status(404).json({ ok: false, error: "NOT_FOUND", message: "Order not found." });
      broadcast?.("update", { resource: "orders", id: req.params.orderId });
      res.json({ ok: true, order: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: "RELEASE_FAILED", message: err.message });
    }
  });

  router.post("/encounters/:encounterId/prescriptions", requireRole(["Doctor"]), async (req, res) => {
    try {
      const { userId } = req.hmsActor;
      const b = req.body || {};
      const seq = await pool.query(`SELECT nextval('d2_rx_seq') AS n`);
      const id = `RX-${seq.rows[0].n}`;
      const inserted = await pool.query(
        `INSERT INTO d2_prescriptions (id, encounter_id, patient_id, doctor_id, medication_name, dosage, route, frequency, duration_days, quantity, instructions)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [id, req.params.encounterId, b.patientId, userId, b.medicationName, b.dosage, b.route || "Oral", b.frequency, Number(b.durationDays || 5), Number(b.quantity || 1), b.instructions || null],
      );
      broadcast?.("update", { resource: "prescriptions", id });
      res.status(201).json({ ok: true, prescription: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: "RX_FAILED", message: err.message });
    }
  });

  // 9. Patient Portal (Strict own-record isolation & Released-only results)
  router.get("/portal/me", requireRole(["Patient"]), async (req, res) => {
    try {
      const targetId = req.hmsActor.patientId || String(req.query.patientId || "");
      if (!targetId) {
        return res.status(400).json({ ok: false, error: "MISSING_PATIENT_CONTEXT", message: "Authenticated patient ID is required." });
      }
      if (req.query.patientId && req.hmsActor.patientId && req.query.patientId !== req.hmsActor.patientId) {
        return res.status(403).json({ ok: false, error: "FORBIDDEN", message: "Cannot access another patient's portal records." });
      }
      const [pat, apts, encs, relOrders, rxs, consents] = await Promise.all([
        pool.query(`SELECT id, mrn, name, email, phone, dob, sex, blood, allergies, emergency, insurance, address, preferred_language AS "preferredLanguage" FROM patients WHERE id = $1`, [targetId]),
        pool.query(`SELECT * FROM appointments WHERE patient_id = $1 ORDER BY visit_date DESC`, [targetId]),
        pool.query(`SELECT * FROM opd_encounters WHERE patient_id = $1 ORDER BY started_at DESC`, [targetId]),
        pool.query(`SELECT * FROM d2_clinical_orders WHERE patient_id = $1 AND release_status = 'Released' ORDER BY created_at DESC`, [targetId]),
        pool.query(`SELECT * FROM d2_prescriptions WHERE patient_id = $1 ORDER BY created_at DESC`, [targetId]),
        pool.query(`SELECT * FROM d2_patient_consents WHERE patient_id = $1 ORDER BY granted_at DESC`, [targetId]),
      ]);
      res.json({
        ok: true,
        patient: pat.rows[0] || null,
        appointments: apts.rows,
        encounters: encs.rows,
        releasedReports: relOrders.rows,
        prescriptions: rxs.rows,
        consents: consents.rows,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: "PORTAL_FAILED", message: err.message });
    }
  });

  router.post("/portal/consents", requireRole(["Patient"]), async (req, res) => {
    try {
      const targetId = req.hmsActor.patientId;
      const b = req.body || {};
      if (!targetId || !b.caregiverName || !b.caregiverContact) {
        return res.status(400).json({ ok: false, error: "VALIDATION_ERROR", message: "Caregiver name and contact are required." });
      }
      const inserted = await pool.query(
        `INSERT INTO d2_patient_consents (patient_id, caregiver_name, caregiver_contact, scope)
         VALUES ($1,$2,$3,$4) RETURNING *`,
        [targetId, b.caregiverName, b.caregiverContact, b.scope || "ReadReleasedRecords"],
      );
      res.status(201).json({ ok: true, consent: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: "CONSENT_FAILED", message: err.message });
    }
  });

  return router;
}
