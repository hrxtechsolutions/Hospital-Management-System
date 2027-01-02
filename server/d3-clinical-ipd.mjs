/**
 * D3-Owned Backend Router: Clinical & IPD
 * 1. Emergency management
 * 2. Patient admission (reusing D2 patient_id & encounter_id)
 * 3. Bed management & patient transfers (AVAILABLE / OCCUPIED / VACATED / CLEANING)
 * 4. Nursing management (vitals, notes, tasks, read-only D2 clinical orders)
 * 5. Operation Theatre (OT) scheduling & tracking
 * 6. ICU management (ICU beds, admissions, observations, transfers)
 * 7. Patient discharge (independent of D5 billing/payment)
 */

import express from "express";
import { dispatchFinanceEvent } from "./d5-event-hooks.mjs";
import { createEventEnvelope } from "./core/events.mjs";

function getActor(req) {
  return {
    role: String(req.headers["x-hms-role"] || req.query.role || "Doctor"),
    userId: String(req.headers["x-hms-user-id"] || "USR-SYSTEM"),
    userName: String(req.headers["x-hms-user-name"] || "Clinical Staff"),
  };
}

function requireRole(allowed) {
  return (req, res, next) => {
    const actor = getActor(req);
    if (
      actor.role === "Admin" ||
      actor.role === "SuperAdmin" ||
      allowed.includes(actor.role)
    ) {
      req.hmsActor = actor;
      return next();
    }
    return res.status(403).json({
      ok: false,
      error: "FORBIDDEN",
      message: `Role '${actor.role}' is not authorized for this D3 operation.`,
    });
  };
}

const ALL_CLINICAL = ["Doctor", "Nurse", "Reception", "Management"];
const CLINICAL_STAFF = ["Doctor", "Nurse"];
const DOCTORS_ONLY = ["Doctor"];

let schemaReady = false;
async function ensureD3Schema(pool) {
  if (schemaReady) return;

  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_er_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_tmp_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_rec_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_adm_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_bed_tr_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_vit_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_note_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_task_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_ot_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_icu_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_dis_seq START 1001`);
  await pool.query(`CREATE SEQUENCE IF NOT EXISTS d3_clean_seq START 1001`);

  // 1. Emergency cases
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_emergency_cases (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      encounter_id TEXT,
      chief_complaint TEXT NOT NULL,
      triage_priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (triage_priority IN ('CRITICAL','HIGH','MEDIUM','LOW')),
      triage_notes TEXT,
      status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','IN_TREATMENT','ADMITTED','DISCHARGED')),
      admitted_admission_id TEXT,
      attending_doctor TEXT,
      is_temporary BOOLEAN NOT NULL DEFAULT FALSE,
      temp_identity_label TEXT,
      reconciled_patient_id TEXT,
      reconciled_at TIMESTAMPTZ,
      reconciled_by TEXT,
      arrived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Safe idempotent column additions for existing databases
  await pool.query(`
    ALTER TABLE d3_emergency_cases
      ADD COLUMN IF NOT EXISTS is_temporary BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS temp_identity_label TEXT,
      ADD COLUMN IF NOT EXISTS reconciled_patient_id TEXT,
      ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS reconciled_by TEXT
  `);

  // Audit table for temporary emergency identity reconciliation (never duplicates D2 patients)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_identity_reconciliations (
      id TEXT PRIMARY KEY,
      emergency_case_id TEXT NOT NULL,
      temp_patient_id TEXT NOT NULL,
      reconciled_patient_id TEXT NOT NULL,
      reconciled_by TEXT NOT NULL,
      notes TEXT,
      reconciled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // 2. Beds master (supports Ward & ICU beds with separate VACATED / CLEANING / AVAILABLE statuses)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_beds (
      id TEXT PRIMARY KEY,
      ward TEXT NOT NULL,
      room TEXT NOT NULL,
      bed_type TEXT NOT NULL DEFAULT 'GENERAL' CHECK (bed_type IN ('GENERAL','ICU','PRIVATE','SEMI_PRIVATE','ER')),
      status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','OCCUPIED','VACATED','CLEANING')),
      current_admission_id TEXT,
      current_patient_id TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Seed default beds once if table is empty
  const bedCount = await pool.query(`SELECT COUNT(*)::int AS c FROM d3_beds`);
  if (bedCount.rows[0].c === 0) {
    const seedBeds = [
      ["BED-G101", "General Ward A", "101", "GENERAL"],
      ["BED-G102", "General Ward A", "102", "GENERAL"],
      ["BED-G103", "General Ward A", "103", "GENERAL"],
      ["BED-G104", "General Ward B", "104", "GENERAL"],
      ["BED-P201", "Private Wing", "201", "PRIVATE"],
      ["BED-P202", "Private Wing", "202", "PRIVATE"],
      ["BED-ICU-01", "ICU Unit", "ICU-1", "ICU"],
      ["BED-ICU-02", "ICU Unit", "ICU-2", "ICU"],
      ["BED-ICU-03", "ICU Unit", "ICU-3", "ICU"],
      ["BED-ICU-04", "ICU Unit", "ICU-4", "ICU"],
    ];
    for (const [id, ward, room, bedType] of seedBeds) {
      await pool.query(
        `INSERT INTO d3_beds (id, ward, room, bed_type, status) VALUES ($1,$2,$3,$4,'AVAILABLE') ON CONFLICT DO NOTHING`,
        [id, ward, room, bedType],
      );
    }
  }

  // 3. IPD Admissions (reuses D2 patient_id and optional encounter_id)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_admissions (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      encounter_id TEXT,
      emergency_case_id TEXT,
      department TEXT NOT NULL,
      doctor_id TEXT,
      doctor_name TEXT NOT NULL,
      admission_reason TEXT NOT NULL,
      care_unit TEXT NOT NULL DEFAULT 'WARD' CHECK (care_unit IN ('WARD','ICU')),
      bed_id TEXT,
      admission_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      status TEXT NOT NULL DEFAULT 'ADMITTED' CHECK (status IN ('ADMITTED','DISCHARGED')),
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // 4. Bed transfer history
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_bed_transfers (
      id TEXT PRIMARY KEY,
      admission_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      from_bed_id TEXT,
      to_bed_id TEXT NOT NULL,
      reason TEXT,
      transferred_by TEXT,
      transferred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // 5. Cleaning workflow tasks (triggered when a bed is vacated)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_cleaning_tasks (
      id TEXT PRIMARY KEY,
      bed_id TEXT NOT NULL,
      admission_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_PROGRESS','COMPLETED')),
      requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_at TIMESTAMPTZ,
      completed_by TEXT
    )
  `);

  // 6. Nursing notes
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_nursing_notes (
      id TEXT PRIMARY KEY,
      admission_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      note TEXT NOT NULL,
      nurse_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // 7. Nursing tasks
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_nursing_tasks (
      id TEXT PRIMARY KEY,
      admission_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      title TEXT NOT NULL,
      due_time TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','DONE')),
      assigned_to TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_at TIMESTAMPTZ
    )
  `);

  // 8. Operation Theatre (OT) procedures
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_ot_procedures (
      id TEXT PRIMARY KEY,
      admission_id TEXT,
      patient_id TEXT NOT NULL,
      procedure_name TEXT NOT NULL,
      theatre_room TEXT NOT NULL,
      surgeon_name TEXT NOT NULL,
      anesthetist_name TEXT,
      scheduled_at TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED')),
      procedure_notes TEXT,
      post_op_notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // 9. ICU observations
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_icu_observations (
      id TEXT PRIMARY KEY,
      admission_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      observation TEXT NOT NULL,
      ventilator_status TEXT,
      spo2 TEXT,
      heart_rate TEXT,
      bp TEXT,
      recorded_by TEXT,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // 10. Discharges (independent of D5 billing/payment)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS d3_discharges (
      id TEXT PRIMARY KEY,
      admission_id TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      doctor_name TEXT NOT NULL,
      disposition TEXT NOT NULL CHECK (disposition IN ('HOME','TRANSFERRED','LAMA','EXPIRED','REHAB')),
      discharge_summary TEXT NOT NULL,
      follow_up_instructions TEXT,
      discharged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  schemaReady = true;
}

async function logActivity(pool, role, event) {
  try {
    await pool.query(`INSERT INTO activity_logs (role, event) VALUES ($1,$2)`, [role, event]);
  } catch {
    // non-fatal
  }
}

export function createD3Router(pool, broadcast, broadcastDomainEvent) {
  const router = express.Router();

  const emitDomain = (eventType, entityId, req, payload = {}) => {
    const options = {
      eventType,
      source: "D3",
      entityId,
      requestId: req?.requestId,
      actor: req?.hmsActor ? { userId: req.hmsActor.userId, role: req.hmsActor.role } : undefined,
      payload,
    };
    if (typeof broadcastDomainEvent === "function") {
      return broadcastDomainEvent(options);
    }
    const envelope = createEventEnvelope(options);
    broadcast("domain-event", envelope);
    return envelope;
  };

  // Middleware to ensure schema exists
  router.use("/d3", async (_req, res, next) => {
    try {
      await ensureD3Schema(pool);
      next();
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ── Bootstrap / Overview for D3 ───────────────────────────────────────────
  router.get("/d3/overview", requireRole(ALL_CLINICAL), async (_req, res) => {
    try {
      const [er, beds, admissions, transfers, cleaning, notes, tasks, ot, icuObs, discharges, vitals, patients, doctors] =
        await Promise.all([
          pool.query(`SELECT * FROM d3_emergency_cases ORDER BY arrived_at DESC`),
          pool.query(`SELECT * FROM d3_beds ORDER BY bed_type, id`),
          pool.query(`SELECT * FROM d3_admissions ORDER BY admission_date DESC`),
          pool.query(`SELECT * FROM d3_bed_transfers ORDER BY transferred_at DESC LIMIT 50`),
          pool.query(`SELECT * FROM d3_cleaning_tasks ORDER BY requested_at DESC LIMIT 50`),
          pool.query(`SELECT * FROM d3_nursing_notes ORDER BY created_at DESC LIMIT 100`),
          pool.query(`SELECT * FROM d3_nursing_tasks ORDER BY created_at DESC LIMIT 100`),
          pool.query(`SELECT * FROM d3_ot_procedures ORDER BY scheduled_at DESC`),
          pool.query(`SELECT * FROM d3_icu_observations ORDER BY recorded_at DESC LIMIT 100`),
          pool.query(`SELECT * FROM d3_discharges ORDER BY discharged_at DESC`),
          pool.query(`SELECT id, name, patient_id, pressure, pulse, temperature, oxygen, recorded_date, status FROM nursing_vitals ORDER BY created_at DESC LIMIT 100`),
          pool.query(`SELECT id, name, mrn, phone, blood, allergies FROM patients ORDER BY id`),
          pool.query(`SELECT id, name, specialty FROM doctors ORDER BY id`),
        ]);

      // Read-only D2 clinical orders if table exists
      let clinicalOrders = [];
      try {
        const co = await pool.query(
          `SELECT id, patient_id, encounter_id, order_type, test_or_item, status, ordered_at FROM clinical_orders ORDER BY ordered_at DESC LIMIT 100`,
        );
        clinicalOrders = co.rows;
      } catch {
        clinicalOrders = [];
      }

      res.json({
        ok: true,
        emergencyCases: er.rows,
        beds: beds.rows,
        admissions: admissions.rows,
        transfers: transfers.rows,
        cleaningTasks: cleaning.rows,
        nursingNotes: notes.rows,
        nursingTasks: tasks.rows,
        otProcedures: ot.rows,
        icuObservations: icuObs.rows,
        discharges: discharges.rows,
        vitals: vitals.rows,
        patients: patients.rows,
        doctors: doctors.rows,
        clinicalOrders,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ── 1. Emergency Management ───────────────────────────────────────────────
  router.post("/d3/emergency", requireRole(ALL_CLINICAL), async (req, res) => {
    try {
      const { patientId, encounterId, chiefComplaint, triagePriority, triageNotes, attendingDoctor } = req.body;
      if (!patientId || !chiefComplaint) {
        return res.status(400).json({ ok: false, error: "patientId and chiefComplaint are required." });
      }
      const seq = await pool.query(`SELECT nextval('d3_er_seq') AS n`);
      const id = `ER-${seq.rows[0].n}`;
      const inserted = await pool.query(
        `INSERT INTO d3_emergency_cases (id, patient_id, encounter_id, chief_complaint, triage_priority, triage_notes, attending_doctor)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [id, patientId, encounterId || null, chiefComplaint.trim(), triagePriority || "MEDIUM", triageNotes || null, attendingDoctor || null],
      );
      await logActivity(pool, req.hmsActor.role, `Emergency triage recorded · ${id} (${patientId}) [${triagePriority || "MEDIUM"}]`);
      emitDomain("emergency.case.created", id, req, { patientId, triagePriority: triagePriority || "MEDIUM", isTemporary: false });
      broadcast("update", { resource: "d3-emergency", id });
      res.status(201).json({ ok: true, emergencyCase: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // Temporary identity for unknown/unregistered emergency patients (does NOT write to D2 patients table)
  router.post("/d3/emergency/temporary", requireRole(ALL_CLINICAL), async (req, res) => {
    try {
      const { tempLabel, chiefComplaint, triagePriority, triageNotes, attendingDoctor } = req.body;
      if (!chiefComplaint) {
        return res.status(400).json({ ok: false, error: "chiefComplaint is required." });
      }
      const erSeq = await pool.query(`SELECT nextval('d3_er_seq') AS n`);
      const tmpSeq = await pool.query(`SELECT nextval('d3_tmp_seq') AS n`);
      const id = `ER-${erSeq.rows[0].n}`;
      const tempPatientId = `TMP-ER-${tmpSeq.rows[0].n}`;
      const label = tempLabel?.trim() || `Unknown Emergency Patient (${tempPatientId})`;

      const inserted = await pool.query(
        `INSERT INTO d3_emergency_cases (id, patient_id, chief_complaint, triage_priority, triage_notes, attending_doctor, is_temporary, temp_identity_label)
         VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7) RETURNING *`,
        [id, tempPatientId, chiefComplaint.trim(), triagePriority || "CRITICAL", triageNotes || null, attendingDoctor || null, label],
      );
      await logActivity(pool, req.hmsActor.role, `Temporary emergency identity created · ${tempPatientId} (${id})`);
      emitDomain("emergency.temp_identity.created", id, req, { tempPatientId, label, triagePriority: triagePriority || "CRITICAL" });
      broadcast("update", { resource: "d3-emergency", id });
      res.status(201).json({ ok: true, emergencyCase: inserted.rows[0], tempPatientId });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // Reconcile temporary emergency identity with an existing D2 registered patient (preserves full audit trail)
  router.post("/d3/emergency/:id/reconcile", requireRole(ALL_CLINICAL), async (req, res) => {
    const client = await pool.connect();
    try {
      const { patientId, notes } = req.body;
      if (!patientId) {
        return res.status(400).json({ ok: false, error: "Target registered patientId is required." });
      }
      await client.query("BEGIN");

      const er = await client.query(`SELECT * FROM d3_emergency_cases WHERE id = $1 FOR UPDATE`, [req.params.id]);
      if (!er.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Emergency case not found." });
      }
      if (!er.rows[0].is_temporary || er.rows[0].reconciled_patient_id) {
        await client.query("ROLLBACK");
        return res.status(409).json({ ok: false, error: "Emergency case is not an unreconciled temporary identity." });
      }

      const pat = await client.query(`SELECT id FROM patients WHERE id = $1`, [patientId]);
      if (!pat.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: `Registered patient ${patientId} not found in D2.` });
      }

      const tempPatientId = er.rows[0].patient_id;
      const updated = await client.query(
        `UPDATE d3_emergency_cases
         SET patient_id = $1, reconciled_patient_id = $1, reconciled_at = NOW(), reconciled_by = $2, updated_at = NOW()
         WHERE id = $3 RETURNING *`,
        [patientId, req.hmsActor.userName, req.params.id],
      );

      // Re-link any D3 child records created under tempPatientId without modifying D2 tables
      await client.query(`UPDATE d3_admissions SET patient_id = $1, updated_at = NOW() WHERE patient_id = $2`, [patientId, tempPatientId]);
      await client.query(`UPDATE d3_beds SET current_patient_id = $1, updated_at = NOW() WHERE current_patient_id = $2`, [patientId, tempPatientId]);
      await client.query(`UPDATE d3_bed_transfers SET patient_id = $1 WHERE patient_id = $2`, [patientId, tempPatientId]);
      await client.query(`UPDATE d3_nursing_notes SET patient_id = $1 WHERE patient_id = $2`, [patientId, tempPatientId]);
      await client.query(`UPDATE d3_nursing_tasks SET patient_id = $1 WHERE patient_id = $2`, [patientId, tempPatientId]);
      await client.query(`UPDATE d3_ot_procedures SET patient_id = $1, updated_at = NOW() WHERE patient_id = $2`, [patientId, tempPatientId]);
      await client.query(`UPDATE d3_icu_observations SET patient_id = $1 WHERE patient_id = $2`, [patientId, tempPatientId]);

      const recSeq = await client.query(`SELECT nextval('d3_rec_seq') AS n`);
      const recId = `REC-${recSeq.rows[0].n}`;
      const audit = await client.query(
        `INSERT INTO d3_identity_reconciliations (id, emergency_case_id, temp_patient_id, reconciled_patient_id, reconciled_by, notes)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [recId, req.params.id, tempPatientId, patientId, req.hmsActor.userName, notes || null],
      );

      await client.query("COMMIT");
      await dispatchFinanceEvent(pool, {
        eventType: "D2_IPD_ADMISSION",
        payload: { id: admId, encounterId: encounterId || admId, patientId, amountPaise: 0 },
      }).catch(() => {});
      await logActivity(pool, req.hmsActor.role, `Reconciled ${tempPatientId} → ${patientId} (${recId})`);
      emitDomain("emergency.temp_identity.reconciled", req.params.id, req, { tempPatientId, reconciledPatientId: patientId, reconciliationId: recId });
      broadcast("update", { resource: "d3-emergency", id: req.params.id });
      res.json({ ok: true, emergencyCase: updated.rows[0], reconciliation: audit.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  router.patch("/d3/emergency/:id", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { status, triagePriority, triageNotes, attendingDoctor } = req.body;
      const updated = await pool.query(
        `UPDATE d3_emergency_cases
         SET status = COALESCE($1, status),
             triage_priority = COALESCE($2, triage_priority),
             triage_notes = COALESCE($3, triage_notes),
             attending_doctor = COALESCE($4, attending_doctor),
             updated_at = NOW()
         WHERE id = $5 RETURNING *`,
        [status || null, triagePriority || null, triageNotes || null, attendingDoctor || null, req.params.id],
      );
      if (!updated.rowCount) return res.status(404).json({ ok: false, error: "Emergency case not found." });
      broadcast("update", { resource: "d3-emergency", id: req.params.id });
      res.json({ ok: true, emergencyCase: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ── 2. Admissions (prevents duplicate active admissions) ──────────────────
  router.post("/d3/admissions", requireRole(ALL_CLINICAL), async (req, res) => {
    const client = await pool.connect();
    try {
      const { patientId, encounterId, emergencyCaseId, department, doctorId, doctorName, admissionReason, careUnit, bedId } = req.body;
      if (!patientId || !department || !doctorName || !admissionReason) {
        return res.status(400).json({ ok: false, error: "patientId, department, doctorName, and admissionReason are required." });
      }

      await client.query("BEGIN");

      // Prevent duplicate active admission for the same patient
      const dup = await client.query(
        `SELECT id FROM d3_admissions WHERE patient_id = $1 AND status = 'ADMITTED'`,
        [patientId],
      );
      if (dup.rowCount > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          ok: false,
          error: `Patient ${patientId} already has an active admission (${dup.rows[0].id}).`,
        });
      }

      const seq = await client.query(`SELECT nextval('d3_adm_seq') AS n`);
      const admId = `ADM-${seq.rows[0].n}`;
      let assignedBedId = null;

      if (bedId) {
        const bed = await client.query(`SELECT * FROM d3_beds WHERE id = $1 FOR UPDATE`, [bedId]);
        if (!bed.rowCount) {
          await client.query("ROLLBACK");
          return res.status(404).json({ ok: false, error: `Bed ${bedId} not found.` });
        }
        if (bed.rows[0].status !== "AVAILABLE") {
          await client.query("ROLLBACK");
          return res.status(409).json({
            ok: false,
            error: `Bed ${bedId} is not available (current status: ${bed.rows[0].status}).`,
          });
        }
        assignedBedId = bedId;
        await client.query(
          `UPDATE d3_beds SET status = 'OCCUPIED', current_admission_id = $1, current_patient_id = $2, updated_at = NOW() WHERE id = $3`,
          [admId, patientId, bedId],
        );
      }

      const unit = careUnit === "ICU" ? "ICU" : "WARD";
      const inserted = await client.query(
        `INSERT INTO d3_admissions (id, patient_id, encounter_id, emergency_case_id, department, doctor_id, doctor_name, admission_reason, care_unit, bed_id, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ADMITTED',$11) RETURNING *`,
        [admId, patientId, encounterId || null, emergencyCaseId || null, department, doctorId || null, doctorName, admissionReason.trim(), unit, assignedBedId, req.hmsActor.userName],
      );

      if (emergencyCaseId) {
        await client.query(
          `UPDATE d3_emergency_cases SET status = 'ADMITTED', admitted_admission_id = $1, updated_at = NOW() WHERE id = $2`,
          [admId, emergencyCaseId],
        );
      }

      await client.query("COMMIT");
      await dispatchFinanceEvent(pool, {
        eventType: "D2_IPD_ADMISSION",
        payload: { id: admId, encounterId: encounterId || admId, patientId, amountPaise: 0 },
      }).catch(() => {});
      await logActivity(pool, req.hmsActor.role, `IPD Admission created · ${admId} (${patientId})${assignedBedId ? ` · Bed ${assignedBedId}` : ""}`);
      emitDomain("admission.created", admId, req, { admissionId: admId, patientId, encounterId: encounterId || null, department, careUnit: unit, bedId: assignedBedId });
      if (assignedBedId) {
        emitDomain("bed.occupied", assignedBedId, req, { bedId: assignedBedId, admissionId: admId, patientId });
      }
      broadcast("update", { resource: "d3-admissions", id: admId });
      res.status(201).json({ ok: true, admission: inserted.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // ── 3. Bed Allocation, Transfers & Cleaning Workflow ──────────────────────
  router.post("/d3/beds/transfer", requireRole(CLINICAL_STAFF), async (req, res) => {
    const client = await pool.connect();
    try {
      const { admissionId, toBedId, reason } = req.body;
      if (!admissionId || !toBedId) {
        return res.status(400).json({ ok: false, error: "admissionId and toBedId are required." });
      }
      await client.query("BEGIN");

      const adm = await client.query(`SELECT * FROM d3_admissions WHERE id = $1 FOR UPDATE`, [admissionId]);
      if (!adm.rowCount || adm.rows[0].status !== "ADMITTED") {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Active admission not found." });
      }
      const fromBedId = adm.rows[0].bed_id;
      const patientId = adm.rows[0].patient_id;

      if (fromBedId === toBedId) {
        await client.query("ROLLBACK");
        return res.status(400).json({ ok: false, error: "Patient is already in this bed." });
      }

      const target = await client.query(`SELECT * FROM d3_beds WHERE id = $1 FOR UPDATE`, [toBedId]);
      if (!target.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Target bed not found." });
      }
      if (target.rows[0].status !== "AVAILABLE") {
        await client.query("ROLLBACK");
        return res.status(409).json({
          ok: false,
          error: `Bed ${toBedId} is ${target.rows[0].status} and cannot be allocated.`,
        });
      }

      // Mark previous bed VACATED and trigger cleaning task
      if (fromBedId) {
        await client.query(
          `UPDATE d3_beds SET status = 'VACATED', current_admission_id = NULL, current_patient_id = NULL, updated_at = NOW() WHERE id = $1`,
          [fromBedId],
        );
        const cSeq = await client.query(`SELECT nextval('d3_clean_seq') AS n`);
        await client.query(
          `INSERT INTO d3_cleaning_tasks (id, bed_id, admission_id, status) VALUES ($1,$2,$3,'PENDING')`,
          [`CLN-${cSeq.rows[0].n}`, fromBedId, admissionId],
        );
      }

      // Occupy target bed
      const newUnit = target.rows[0].bed_type === "ICU" ? "ICU" : "WARD";
      await client.query(
        `UPDATE d3_beds SET status = 'OCCUPIED', current_admission_id = $1, current_patient_id = $2, updated_at = NOW() WHERE id = $3`,
        [admissionId, patientId, toBedId],
      );
      await client.query(
        `UPDATE d3_admissions SET bed_id = $1, care_unit = $2, updated_at = NOW() WHERE id = $3`,
        [toBedId, newUnit, admissionId],
      );

      const tSeq = await client.query(`SELECT nextval('d3_bed_tr_seq') AS n`);
      const transferId = `TRN-${tSeq.rows[0].n}`;
      const tr = await client.query(
        `INSERT INTO d3_bed_transfers (id, admission_id, patient_id, from_bed_id, to_bed_id, reason, transferred_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [transferId, admissionId, patientId, fromBedId || null, toBedId, reason || "Clinical transfer", req.hmsActor.userName],
      );

      await client.query("COMMIT");
      await dispatchFinanceEvent(pool, {
        eventType: "D2_IPD_ADMISSION",
        payload: { id: admId, encounterId: encounterId || admId, patientId, amountPaise: 0 },
      }).catch(() => {});
      await logActivity(pool, req.hmsActor.role, `Bed transfer · ${admissionId}: ${fromBedId || "None"} → ${toBedId}`);
      emitDomain("bed.transferred", transferId, req, { transferId, admissionId, patientId, fromBedId: fromBedId || null, toBedId });
      emitDomain("bed.occupied", toBedId, req, { bedId: toBedId, admissionId, patientId });
      if (fromBedId) {
        emitDomain("bed.vacated", fromBedId, req, { bedId: fromBedId, admissionId, reason: "transfer" });
        emitDomain("bed.cleaning_ready", fromBedId, req, { bedId: fromBedId, admissionId });
      }
      broadcast("update", { resource: "d3-beds", id: toBedId });
      res.json({ ok: true, transfer: tr.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  router.patch("/d3/beds/:id/status", requireRole(ALL_CLINICAL), async (req, res) => {
    try {
      const { status } = req.body;
      if (!["AVAILABLE", "CLEANING", "VACATED"].includes(status)) {
        return res.status(400).json({ ok: false, error: "Invalid bed status transition." });
      }
      const bed = await pool.query(`SELECT * FROM d3_beds WHERE id = $1`, [req.params.id]);
      if (!bed.rowCount) return res.status(404).json({ ok: false, error: "Bed not found." });
      if (bed.rows[0].status === "OCCUPIED") {
        return res.status(409).json({ ok: false, error: "Cannot change status of an occupied bed directly. Transfer or discharge first." });
      }

      const updated = await pool.query(
        `UPDATE d3_beds SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [status, req.params.id],
      );

      if (status === "CLEANING") {
        await pool.query(
          `UPDATE d3_cleaning_tasks SET status = 'IN_PROGRESS' WHERE bed_id = $1 AND status = 'PENDING'`,
          [req.params.id],
        );
        emitDomain("bed.cleaning_started", req.params.id, req, { bedId: req.params.id });
      } else if (status === "AVAILABLE") {
        await pool.query(
          `UPDATE d3_cleaning_tasks SET status = 'COMPLETED', completed_at = NOW(), completed_by = $2 WHERE bed_id = $1 AND status IN ('PENDING','IN_PROGRESS')`,
          [req.params.id, req.hmsActor.userName],
        );
        emitDomain("bed.available", req.params.id, req, { bedId: req.params.id });
      } else if (status === "VACATED") {
        emitDomain("bed.vacated", req.params.id, req, { bedId: req.params.id });
        emitDomain("bed.cleaning_ready", req.params.id, req, { bedId: req.params.id });
      }

      broadcast("update", { resource: "d3-beds", id: req.params.id });
      res.json({ ok: true, bed: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ── 4. Nursing: Vitals, Notes, Tasks ──────────────────────────────────────
  router.post("/d3/nursing/vitals", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { patientId, pressure, pulse, temperature, oxygen } = req.body;
      if (!patientId) return res.status(400).json({ ok: false, error: "patientId is required." });
      const seq = await pool.query(`SELECT nextval('d3_vit_seq') AS n`);
      const id = `VIT-${seq.rows[0].n}`;
      const today = new Date().toISOString().slice(0, 10);
      const inserted = await pool.query(
        `INSERT INTO nursing_vitals (id, name, patient_id, pressure, pulse, temperature, oxygen, recorded_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Recorded') RETURNING *`,
        [id, `Vitals · ${patientId}`, patientId, pressure || "", pulse || "", temperature || "", oxygen || "", today],
      );
      emitDomain("vitals.recorded", id, req, { vitalId: id, patientId });
      broadcast("update", { resource: "d3-nursing", id });
      res.status(201).json({ ok: true, vital: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/d3/nursing/notes", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { admissionId, patientId, note, nurseName } = req.body;
      if (!admissionId || !patientId || !note) {
        return res.status(400).json({ ok: false, error: "admissionId, patientId, and note are required." });
      }
      const seq = await pool.query(`SELECT nextval('d3_note_seq') AS n`);
      const id = `NNOTE-${seq.rows[0].n}`;
      const inserted = await pool.query(
        `INSERT INTO d3_nursing_notes (id, admission_id, patient_id, note, nurse_name)
         VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [id, admissionId, patientId, note.trim(), nurseName || req.hmsActor.userName],
      );
      broadcast("update", { resource: "d3-nursing", id });
      res.status(201).json({ ok: true, note: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/d3/nursing/tasks", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { admissionId, patientId, title, dueTime, assignedTo } = req.body;
      if (!admissionId || !patientId || !title) {
        return res.status(400).json({ ok: false, error: "admissionId, patientId, and title are required." });
      }
      const seq = await pool.query(`SELECT nextval('d3_task_seq') AS n`);
      const id = `NTASK-${seq.rows[0].n}`;
      const inserted = await pool.query(
        `INSERT INTO d3_nursing_tasks (id, admission_id, patient_id, title, due_time, assigned_to)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [id, admissionId, patientId, title.trim(), dueTime || null, assignedTo || req.hmsActor.userName],
      );
      broadcast("update", { resource: "d3-nursing", id });
      res.status(201).json({ ok: true, task: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/d3/nursing/tasks/:id", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { status } = req.body;
      if (!["PENDING", "DONE"].includes(status)) {
        return res.status(400).json({ ok: false, error: "Status must be PENDING or DONE." });
      }
      const updated = await pool.query(
        `UPDATE d3_nursing_tasks SET status = $1, completed_at = CASE WHEN $1 = 'DONE' THEN NOW() ELSE NULL END WHERE id = $2 RETURNING *`,
        [status, req.params.id],
      );
      if (!updated.rowCount) return res.status(404).json({ ok: false, error: "Task not found." });
      broadcast("update", { resource: "d3-nursing", id: req.params.id });
      res.json({ ok: true, task: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ── 5. Operation Theatre (OT) ─────────────────────────────────────────────
  router.post("/d3/ot", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { admissionId, patientId, procedureName, theatreRoom, surgeonName, anesthetistName, scheduledAt } = req.body;
      if (!patientId || !procedureName || !theatreRoom || !surgeonName || !scheduledAt) {
        return res.status(400).json({ ok: false, error: "patientId, procedureName, theatreRoom, surgeonName, and scheduledAt are required." });
      }
      const seq = await pool.query(`SELECT nextval('d3_ot_seq') AS n`);
      const id = `OT-${seq.rows[0].n}`;
      const inserted = await pool.query(
        `INSERT INTO d3_ot_procedures (id, admission_id, patient_id, procedure_name, theatre_room, surgeon_name, anesthetist_name, scheduled_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [id, admissionId || null, patientId, procedureName.trim(), theatreRoom, surgeonName, anesthetistName || null, scheduledAt],
      );
      await logActivity(pool, req.hmsActor.role, `OT scheduled · ${id} (${procedureName}) · ${theatreRoom}`);
      await dispatchFinanceEvent(pool, {
        eventType: "D2_OT_PROCEDURE",
        payload: { id, encounterId: admissionId || id, patientId, amountPaise: 0 },
      }).catch(() => {});
      emitDomain("surgery.scheduled", id, req, { procedureId: id, patientId, procedureName, theatreRoom, scheduledAt });
      broadcast("update", { resource: "d3-ot", id });
      res.status(201).json({ ok: true, procedure: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/d3/ot/:id", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { status, procedureNotes, postOpNotes } = req.body;
      const updated = await pool.query(
        `UPDATE d3_ot_procedures
         SET status = COALESCE($1, status),
             procedure_notes = COALESCE($2, procedure_notes),
             post_op_notes = COALESCE($3, post_op_notes),
             updated_at = NOW()
         WHERE id = $4 RETURNING *`,
        [status || null, procedureNotes ?? null, postOpNotes ?? null, req.params.id],
      );
      if (!updated.rowCount) return res.status(404).json({ ok: false, error: "OT procedure not found." });
      broadcast("update", { resource: "d3-ot", id: req.params.id });
      res.json({ ok: true, procedure: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ── 6. ICU Observations ───────────────────────────────────────────────────
  router.post("/d3/icu/observations", requireRole(CLINICAL_STAFF), async (req, res) => {
    try {
      const { admissionId, patientId, observation, ventilatorStatus, spo2, heartRate, bp } = req.body;
      if (!admissionId || !patientId || !observation) {
        return res.status(400).json({ ok: false, error: "admissionId, patientId, and observation are required." });
      }
      const seq = await pool.query(`SELECT nextval('d3_icu_seq') AS n`);
      const id = `ICU-${seq.rows[0].n}`;
      const inserted = await pool.query(
        `INSERT INTO d3_icu_observations (id, admission_id, patient_id, observation, ventilator_status, spo2, heart_rate, bp, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [id, admissionId, patientId, observation.trim(), ventilatorStatus || null, spo2 || null, heartRate || null, bp || null, req.hmsActor.userName],
      );
      broadcast("update", { resource: "d3-icu", id });
      res.status(201).json({ ok: true, observation: inserted.rows[0] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ── 7. Clinical Discharge (independent of D5 billing/payment) ─────────────
  router.post("/d3/discharges", requireRole(DOCTORS_ONLY), async (req, res) => {
    const client = await pool.connect();
    try {
      const { admissionId, disposition, dischargeSummary, followUpInstructions } = req.body;
      if (!admissionId || !disposition || !dischargeSummary) {
        return res.status(400).json({ ok: false, error: "admissionId, disposition, and dischargeSummary are required." });
      }
      await client.query("BEGIN");

      const adm = await client.query(`SELECT * FROM d3_admissions WHERE id = $1 FOR UPDATE`, [admissionId]);
      if (!adm.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Admission not found." });
      }
      if (adm.rows[0].status === "DISCHARGED") {
        await client.query("ROLLBACK");
        return res.status(409).json({ ok: false, error: "Patient is already discharged for this admission." });
      }

      const dSeq = await client.query(`SELECT nextval('d3_dis_seq') AS n`);
      const disId = `DIS-${dSeq.rows[0].n}`;
      const inserted = await client.query(
        `INSERT INTO d3_discharges (id, admission_id, patient_id, doctor_name, disposition, discharge_summary, follow_up_instructions)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [disId, admissionId, adm.rows[0].patient_id, req.hmsActor.userName, disposition, dischargeSummary.trim(), followUpInstructions || null],
      );

      await client.query(
        `UPDATE d3_admissions SET status = 'DISCHARGED', updated_at = NOW() WHERE id = $1`,
        [admissionId],
      );

      // Vacate bed and notify cleaning workflow
      let vacatedBedId = null;
      if (adm.rows[0].bed_id) {
        vacatedBedId = adm.rows[0].bed_id;
        await client.query(
          `UPDATE d3_beds SET status = 'VACATED', current_admission_id = NULL, current_patient_id = NULL, updated_at = NOW() WHERE id = $1`,
          [vacatedBedId],
        );
        const cSeq = await client.query(`SELECT nextval('d3_clean_seq') AS n`);
        await client.query(
          `INSERT INTO d3_cleaning_tasks (id, bed_id, admission_id, status) VALUES ($1,$2,$3,'PENDING')`,
          [`CLN-${cSeq.rows[0].n}`, vacatedBedId, admissionId],
        );
      }

      await client.query("COMMIT");
      await dispatchFinanceEvent(pool, {
        eventType: "D2_IPD_ADMISSION",
        payload: { id: admId, encounterId: encounterId || admId, patientId, amountPaise: 0 },
      }).catch(() => {});
      await logActivity(pool, req.hmsActor.role, `Clinical discharge · ${disId} (${adm.rows[0].patient_id}) · Bed ${vacatedBedId || "None"} marked VACATED`);
      emitDomain("admission.discharged", admissionId, req, { admissionId, dischargeId: disId, patientId: adm.rows[0].patient_id, disposition });
      emitDomain("clinical.discharged", disId, req, { admissionId, dischargeId: disId, patientId: adm.rows[0].patient_id, disposition, vacatedBedId, independentOfPayment: true });
      if (vacatedBedId) {
        emitDomain("bed.vacated", vacatedBedId, req, { bedId: vacatedBedId, admissionId, reason: "discharge" });
        emitDomain("bed.cleaning_ready", vacatedBedId, req, { bedId: vacatedBedId, admissionId });
      }
      broadcast("update", { resource: "d3-discharges", id: disId });
      res.status(201).json({ ok: true, discharge: inserted.rows[0], vacatedBedId });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // D3 Pharmacy Dispensing (atomic stock reduction + post-COMMIT D5-03 charge event)
  router.post("/d3/pharmacy/dispense", requireRole(["Pharmacy", "Admin"]), async (req, res) => {
    const { patientId, encounterId, stockId, serviceCode, quantity, unitPricePaise = 0, isInternalTransfer = false } = req.body || {};
    const qty = Number(quantity);
    if (!patientId || !encounterId || !stockId || !Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ ok: false, error: "patientId, encounterId, stockId, and positive integer quantity are required." });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const stock = await client.query(`SELECT id, name, quantity FROM pharmacy_items WHERE id = $1 FOR UPDATE`, [stockId]);
      if (!stock.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Pharmacy stock item not found." });
      }
      if (Number(stock.rows[0].quantity || 0) < qty) {
        await client.query("ROLLBACK");
        return res.status(409).json({ ok: false, error: "Insufficient pharmacy stock." });
      }
      await client.query(`UPDATE pharmacy_items SET quantity = quantity - $1 WHERE id = $2`, [qty, stockId]);
      const dispenseId = `DSP-${Date.now()}`;
      await client.query(
        `INSERT INTO pharmacy_items (id, name, kind, patient_id, stock_ref, quantity, dispensed_date, status)
         VALUES ($1,$2,'Dispense',$3,$4,$5,$6,'Dispensed')`,
        [dispenseId, stock.rows[0].name, patientId, stockId, qty, new Date().toISOString().slice(0, 10)],
      );
      await client.query("COMMIT");

      let financeEvent = { ok: true, action: "skipped", reason: "Internal stock transfer" };
      if (!isInternalTransfer) {
        financeEvent = await dispatchFinanceEvent(pool, {
          eventType: "D3_PHARMACY_DISPENSE",
          payload: {
            id: dispenseId,
            encounterId,
            patientId,
            serviceCode: serviceCode || stock.rows[0].name,
            totalPaise: qty * Number(unitPricePaise || 0),
            amountPaise: qty * Number(unitPricePaise || 0),
          },
        }).catch(() => ({ ok: false, action: "error" }));
      }
      await logActivity(pool, req.hmsActor.role, `Pharmacy dispense · ${dispenseId} (${qty}x ${stock.rows[0].name})`);
      res.status(201).json({ ok: true, dispenseId, financeEvent });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  return router;
}
