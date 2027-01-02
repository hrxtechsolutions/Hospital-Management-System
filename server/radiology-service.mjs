/**
 * Radiology / RIS Service with Documented Sandbox PACS/DICOM Adapter.
 * Day 05 (D4-05)
 */
import express from "express";

const RADIOLOGY_STAFF_ROLES = new Set(["Lab", "Doctor", "Admin"]);
const REPORT_VERIFY_ROLES = new Set(["Doctor", "Admin"]);
const IMAGE_VIEW_STAFF_ROLES = new Set(["Lab", "Doctor", "Nurse", "Admin"]);
const VALID_MODALITIES = new Set(["X-ray", "CT", "MRI", "Ultrasound", "Nuclear Medicine"]);

export function createSandboxPacsAdapter() {
  return {
    mode: "sandbox",
    vendor: "Sandbox-PACS-DICOM-Adapter (no live vendor configured)",
    registerStudy: (studyId, modality) => ({ mode: "sandbox", pacsStudyUid: `2.25.SANDBOX.${modality.replace(/[^A-Z0-9]/gi, "").toUpperCase()}.${studyId}`, status: "simulated_registered" }),
    buildViewerReference: (image) => ({ mode: "sandbox", imageId: image.imageId, studyId: image.studyId, pacsInstanceUid: image.pacsInstanceUid, viewerUrl: `/sandbox-pacs/viewer/${image.studyId}/${image.imageId}` }),
  };
}

const fail = (status, error) => ({ ok: false, status, error });
const requireRole = (role, allowed, action) => allowed.has(role) ? null : fail(403, `Role '${role || "Unknown"}' is not authorized to ${action}.`);

export function createRadiologyService(options = {}) {
  const pacs = options.pacsAdapter ?? createSandboxPacsAdapter();
  const studies = new Map();
  const images = new Map();
  const reports = new Map();
  let stdSeq = 1001, accSeq = 6001, imgSeq = 8001, rptSeq = 9001;

  function scheduleStudy({ orderId, patientId, encounterId, modality, bodyRegion, scheduledAt = new Date().toISOString(), modalityRoom = "Room-1", actorRole }) {
    const denied = requireRole(actorRole, RADIOLOGY_STAFF_ROLES, "schedule imaging study"); if (denied) return denied;
    if (!orderId || !patientId || !encounterId || !bodyRegion || !VALID_MODALITIES.has(modality)) return fail(400, "Invalid study scheduling input.");
    const studyId = `STD-${stdSeq++}`, accessionId = `ACC-${accSeq++}`;
    const pacsMeta = pacs.registerStudy(studyId, modality);
    const study = { studyId, orderId, accessionId, patientId, encounterId, modality, bodyRegion: String(bodyRegion).trim(), scheduledAt, modalityRoom, safetyScreeningApproved: false, pacsMode: pacsMeta.mode, pacsStudyUid: pacsMeta.pacsStudyUid, status: "scheduled" };
    studies.set(studyId, study);
    return { ok: true, status: 201, study: { ...study } };
  }

  function recordSafetyScreening({ studyId, checklistSummary, approved, actorRole }) {
    const denied = requireRole(actorRole, RADIOLOGY_STAFF_ROLES, "record safety screening"); if (denied) return denied;
    const study = studies.get(studyId); if (!study) return fail(404, "Study not found.");
    if (!String(checklistSummary ?? "").trim()) return fail(400, "checklistSummary is required.");
    study.safetyScreeningApproved = Boolean(approved);
    return { ok: true, status: 201, study: { ...study } };
  }

  function acquireStudy({ studyId, actorRole }) {
    const denied = requireRole(actorRole, RADIOLOGY_STAFF_ROLES, "acquire imaging study"); if (denied) return denied;
    const study = studies.get(studyId); if (!study) return fail(404, "Study not found.");
    if (!study.safetyScreeningApproved) return fail(409, "Safety screening must be approved before scan acquisition.");
    study.status = "acquired";
    return { ok: true, status: 200, study: { ...study } };
  }

  function attachImage({ studyId, fileName, mimeType = "application/dicom", storageRef, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, RADIOLOGY_STAFF_ROLES, "attach image"); if (denied) return denied;
    const study = studies.get(studyId); if (!study) return fail(404, "Study not found.");
    if (!study.safetyScreeningApproved || study.status === "scheduled") return fail(409, "Study must be safety-screened and acquired.");
    const imageId = `IMG-${imgSeq++}`;
    const img = { imageId, studyId, patientId: study.patientId, fileName, mimeType, storageRef, pacsInstanceUid: `2.25.SANDBOX.IMG.${imageId}`, pacsAdapterMode: pacs.mode, uploadedByUserId: actorUserId };
    images.set(imageId, img);
    return { ok: true, status: 201, image: { ...img } };
  }

  function getImageViewer({ imageId, actorRole, actorPatientId = null }) {
    const img = images.get(imageId); if (!img) return fail(404, "Image not found.");
    const isStaff = IMAGE_VIEW_STAFF_ROLES.has(actorRole);
    const isOwner = actorRole === "Patient" && actorPatientId === img.patientId;
    if (!isStaff && !isOwner) return fail(403, "Unauthorized image access denied.");
    if (isOwner && !Array.from(reports.values()).some((r) => r.studyId === img.studyId && r.visibleToPatient)) {
      return fail(403, "Images are not visible to patient until report is released.");
    }
    return { ok: true, status: 200, image: { ...img }, viewer: pacs.buildViewerReference(img) };
  }

  function createReport({ studyId, findings, impression, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, RADIOLOGY_STAFF_ROLES, "create report"); if (denied) return denied;
    const study = studies.get(studyId); if (!study) return fail(404, "Study not found.");
    if (!findings || !impression) return fail(400, "findings and impression are required.");
    const reportId = `RPT-${rptSeq++}`;
    const report = { reportId, studyId, orderId: study.orderId, patientId: study.patientId, version: 1, supersedesReportId: null, findings, impression, state: "reported", authoredByUserId: actorUserId, verifiedByUserId: null, verifiedAt: null, releasedByUserId: null, releasedAt: null, visibleToPatient: false };
    reports.set(reportId, report); study.status = "reported";
    return { ok: true, status: 201, report: { ...report } };
  }

  function verifyReport({ reportId, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, REPORT_VERIFY_ROLES, "verify report"); if (denied) return denied;
    const report = reports.get(reportId); if (!report) return fail(404, "Report not found.");
    report.state = "verified"; report.verifiedByUserId = actorUserId; report.verifiedAt = new Date().toISOString(); report.visibleToPatient = false;
    return { ok: true, status: 200, report: { ...report } };
  }

  function releaseReport({ reportId, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, REPORT_VERIFY_ROLES, "release report"); if (denied) return denied;
    const report = reports.get(reportId); if (!report) return fail(404, "Report not found.");
    if (report.state !== "verified") return fail(409, "Only verified reports can be released.");
    report.state = "released"; report.releasedByUserId = actorUserId; report.releasedAt = new Date().toISOString(); report.visibleToPatient = true;
    return { ok: true, status: 200, report: { ...report } };
  }

  function amendReport({ reportId, findings, impression, reason, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, REPORT_VERIFY_ROLES, "amend report"); if (denied) return denied;
    const prev = reports.get(reportId); if (!prev) return fail(404, "Report not found.");
    if (!String(reason ?? "").trim()) return fail(400, "Amendment reason is required.");
    const newId = `RPT-${rptSeq++}`;
    const amended = { ...prev, reportId: newId, version: prev.version + 1, supersedesReportId: prev.reportId, findings, impression, amendmentReason: reason, state: "amended", authoredByUserId: actorUserId, verifiedByUserId: null, verifiedAt: null, releasedByUserId: null, releasedAt: null, visibleToPatient: false };
    reports.set(newId, amended);
    return { ok: true, status: 201, report: { ...amended } };
  }

  return {
    getPacsInfo: () => ({ mode: pacs.mode, vendor: pacs.vendor }),
    scheduleStudy, recordSafetyScreening, acquireStudy, attachImage, getImageViewer, createReport, verifyReport, releaseReport, amendReport,
    listPatientReports: (pid) => Array.from(reports.values()).filter((r) => r.patientId === pid && r.visibleToPatient),
    getReportRevisions: (sid) => Array.from(reports.values()).filter((r) => r.studyId === sid).sort((a, b) => a.version - b.version),
  };
}

export function createRadiologyRouter(service = createRadiologyService()) {
  const router = express.Router();
  const send = (res, out) => res.status(out.status).json(out);
  router.get("/pacs/status", (_req, res) => res.json({ ok: true, pacs: service.getPacsInfo() }));
  router.post("/studies", (req, res) => send(res, service.scheduleStudy({ ...req.body, actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/studies/:id/safety-screening", (req, res) => send(res, service.recordSafetyScreening({ studyId: req.params.id, ...req.body, actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/studies/:id/acquire", (req, res) => send(res, service.acquireStudy({ studyId: req.params.id, actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/studies/:id/images", (req, res) => send(res, service.attachImage({ studyId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.get("/images/:id/viewer", (req, res) => send(res, service.getImageViewer({ imageId: req.params.id, actorRole: req.header("x-role"), actorPatientId: req.header("x-patient-id") })));
  router.post("/studies/:id/reports", (req, res) => send(res, service.createReport({ studyId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-103", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/reports/:id/verify", (req, res) => send(res, service.verifyReport({ reportId: req.params.id, actorUserId: req.header("x-user-id") || "USR-103", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/reports/:id/release", (req, res) => send(res, service.releaseReport({ reportId: req.params.id, actorUserId: req.header("x-user-id") || "USR-103", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/reports/:id/amend", (req, res) => send(res, service.amendReport({ reportId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-103", actorRole: req.header("x-role") || req.body?.actorRole })));
  return router;
}
