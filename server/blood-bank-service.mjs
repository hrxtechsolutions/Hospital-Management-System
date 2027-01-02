/**
 * Blood Bank Service — Donor, Consent, Collection, Screening, Human Compatibility, Issue, Return & Reaction Trace.
 * Day 06 (D4-06)
 */
import express from "express";

const BB_ROLES = new Set(["Lab", "Admin"]);
const COMPAT_ROLES = new Set(["Lab", "Doctor", "Admin"]);
const CLINICAL_ROLES = new Set(["Lab", "Doctor", "Nurse", "Admin"]);
const VALID_GROUPS = new Set(["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"]);
const VALID_COMPONENTS = new Set(["Red cells", "Plasma", "Platelets", "Whole blood"]);

const fail = (status, error) => ({ ok: false, status, error });
const requireRole = (role, allowed, action) => allowed.has(role) ? null : fail(403, `Role '${role || "Unknown"}' is not authorized to ${action}.`);

export function createBloodBankService(options = {}) {
  const donors = new Map(), units = new Map(), unitCodes = new Set(), compatChecks = new Map(), events = [];
  let dnrSeq = 101, unitSeq = 101, cmpSeq = 201;
  const todayIso = () => options.todayIso ?? new Date().toISOString().slice(0, 10);

  function logEvent(e) { const evt = { eventId: events.length + 1, ...e, occurredAt: new Date().toISOString() }; events.push(evt); return evt; }

  function registerDonor({ fullName, bloodGroup, phone = "", consentSigned = false, actorRole }) {
    const d = requireRole(actorRole, BB_ROLES, "register donor"); if (d) return d;
    if (!fullName || !VALID_GROUPS.has(bloodGroup)) return fail(400, "Valid fullName and bloodGroup required.");
    const donorId = `DNR-${dnrSeq++}`, now = new Date().toISOString();
    const donor = { donorId, fullName, bloodGroup, phone, consentSigned: Boolean(consentSigned), consentSignedAt: consentSigned ? now : null, status: "active" };
    donors.set(donorId, donor);
    return { ok: true, status: 201, donor: { ...donor } };
  }

  function collectUnit({ donorId, unitCode, component, expiryDate, actorUserId, actorRole }) {
    const d = requireRole(actorRole, BB_ROLES, "collect unit"); if (d) return d;
    const donor = donors.get(donorId); if (!donor) return fail(404, "Donor not found.");
    if (!donor.consentSigned) return fail(409, "Signed donor consent is required.");
    if (!VALID_COMPONENTS.has(component)) return fail(400, "Invalid component.");
    const code = String(unitCode ?? "").trim().toUpperCase();
    if (!code || unitCodes.has(code)) return fail(409, "Unique unitCode is required.");
    if (!expiryDate || expiryDate < todayIso()) return fail(400, "Future expiryDate is required.");
    const unitId = `BG-${unitSeq++}`;
    const unit = { unitId, unitCode: code, donorId, bloodGroup: donor.bloodGroup, component, expiryDate, screeningStatus: "pending", status: "quarantined", reservedForPatientId: null, issuedToPatientId: null };
    units.set(unitId, unit); unitCodes.add(code);
    logEvent({ unitId, eventType: "collected", details: `Collected ${component}`, actorUserId, actorRole });
    return { ok: true, status: 201, unit: { ...unit } };
  }

  function recordScreening({ unitId, screeningStatus, notes = "", actorUserId, actorRole }) {
    const d = requireRole(actorRole, BB_ROLES, "screen unit"); if (d) return d;
    const unit = units.get(unitId); if (!unit) return fail(404, "Unit not found.");
    if (!["cleared", "rejected"].includes(screeningStatus)) return fail(400, "Invalid screeningStatus.");
    unit.screeningStatus = screeningStatus; unit.status = screeningStatus === "cleared" ? "available" : "discarded";
    logEvent({ unitId, eventType: "screened", details: `${screeningStatus}: ${notes}`, actorUserId, actorRole });
    return { ok: true, status: 200, unit: { ...unit } };
  }

  function verifyCompatibility({ unitId, patientId, encounterId, result, notes, automated = false, actorUserId, actorRole }) {
    const d = requireRole(actorRole, COMPAT_ROLES, "verify compatibility"); if (d) return d;
    if (automated) return fail(400, "Automated compatibility approval is strictly prohibited.");
    const unit = units.get(unitId); if (!unit) return fail(404, "Unit not found.");
    if (unit.screeningStatus !== "cleared" || unit.expiryDate < todayIso()) return fail(409, "Unit must be cleared and unexpired.");
    if (!String(notes ?? "").trim()) return fail(400, "Human verification notes are mandatory.");
    const checkId = `CMP-${cmpSeq++}`;
    const check = { checkId, unitId, patientId, encounterId, result, verificationMode: "human_approved", verifiedByUserId: actorUserId, verifiedByRole: actorRole, notes };
    compatChecks.set(checkId, check);
    logEvent({ unitId, patientId, eventType: "compatibility_verified", details: notes, actorUserId, actorRole });
    return { ok: true, status: 201, check: { ...check } };
  }

  function reserveUnit({ unitId, patientId, actorUserId, actorRole }) {
    const d = requireRole(actorRole, BB_ROLES, "reserve unit"); if (d) return d;
    const unit = units.get(unitId); if (!unit) return fail(404, "Unit not found.");
    if (unit.screeningStatus !== "cleared" || unit.expiryDate < todayIso() || unit.status !== "available") return fail(409, "Unit not available for reservation.");
    unit.status = "reserved"; unit.reservedForPatientId = patientId;
    logEvent({ unitId, patientId, eventType: "reserved", details: `Reserved for ${patientId}`, actorUserId, actorRole });
    return { ok: true, status: 200, unit: { ...unit } };
  }

  function issueUnit({ unitId, patientId, actorUserId, actorRole }) {
    const d = requireRole(actorRole, BB_ROLES, "issue unit"); if (d) return d;
    const unit = units.get(unitId); if (!unit) return fail(404, "Unit not found.");
    const hasHuman = Array.from(compatChecks.values()).some((c) => c.unitId === unitId && c.patientId === patientId && c.result === "compatible" && c.verificationMode === "human_approved");
    if (!hasHuman) return fail(409, "Human compatibility verification required before issue.");
    if (unit.expiryDate < todayIso() || unit.screeningStatus !== "cleared") return fail(409, "Expired or unscreened unit blocked.");
    unit.status = "issued"; unit.issuedToPatientId = patientId;
    logEvent({ unitId, patientId, eventType: "issued", details: `Issued to ${patientId}`, actorUserId, actorRole });
    return { ok: true, status: 200, unit: { ...unit } };
  }

  function recordTransfusion({ unitId, patientId, notes = "Transfusion completed", actorUserId, actorRole }) {
    const d = requireRole(actorRole, CLINICAL_ROLES, "record transfusion"); if (d) return d;
    const unit = units.get(unitId); if (!unit || unit.status !== "issued" || unit.issuedToPatientId !== patientId) return fail(409, "Unit must be issued to this patient.");
    unit.status = "transfused";
    logEvent({ unitId, patientId, eventType: "transfused", details: notes, actorUserId, actorRole });
    return { ok: true, status: 200, unit: { ...unit } };
  }

  function reportReaction({ unitId, patientId, severity, details, actorUserId, actorRole }) {
    const d = requireRole(actorRole, CLINICAL_ROLES, "report reaction"); if (d) return d;
    if (!units.has(unitId)) return fail(404, "Unit not found.");
    if (!["mild", "moderate", "severe"].includes(severity) || !details) return fail(400, "Valid severity and details required.");
    const evt = logEvent({ unitId, patientId, eventType: "reaction_reported", reactionSeverity: severity, details, actorUserId, actorRole });
    return { ok: true, status: 201, event: evt };
  }

  function returnUnit({ unitId, reason, actorUserId, actorRole }) {
    const d = requireRole(actorRole, BB_ROLES, "return unit"); if (d) return d;
    const unit = units.get(unitId); if (!unit || !["issued", "reserved"].includes(unit.status)) return fail(409, "Cannot return unit.");
    unit.status = "returned";
    logEvent({ unitId, eventType: "returned", details: reason, actorUserId, actorRole });
    return { ok: true, status: 200, unit: { ...unit } };
  }

  return { registerDonor, collectUnit, recordScreening, verifyCompatibility, reserveUnit, issueUnit, recordTransfusion, reportReaction, returnUnit, getUnitTrace: (id) => events.filter((e) => e.unitId === id), getUnit: (id) => units.has(id) ? { ...units.get(id) } : null };
}

export function createBloodBankRouter(service = createBloodBankService()) {
  const router = express.Router();
  const send = (res, out) => res.status(out.status).json(out);
  router.post("/donors", (req, res) => send(res, service.registerDonor({ ...req.body, actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units", (req, res) => send(res, service.collectUnit({ ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units/:id/screen", (req, res) => send(res, service.recordScreening({ unitId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units/:id/compatibility", (req, res) => send(res, service.verifyCompatibility({ unitId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-103", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units/:id/reserve", (req, res) => send(res, service.reserveUnit({ unitId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units/:id/issue", (req, res) => send(res, service.issueUnit({ unitId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units/:id/transfuse", (req, res) => send(res, service.recordTransfusion({ unitId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-104", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units/:id/reaction", (req, res) => send(res, service.reportReaction({ unitId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-104", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/units/:id/return", (req, res) => send(res, service.returnUnit({ unitId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.get("/units/:id/trace", (req, res) => res.json({ ok: true, trace: service.getUnitTrace(req.params.id) }));
  return router;
}
