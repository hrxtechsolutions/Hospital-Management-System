/**
 * LIS Processing, Test Panels, Units/Reference Ranges, Verify/Amend/Release & Escalation Service
 * Day 04 (D4-04)
 */
import express from "express";
import { canTransitionResult, canReleaseResultToPatient } from "../shared/diagnostics-pharmacy/contracts.ts";

const LAB_ROLES = new Set(["Lab", "Admin"]);
const CLINICIAN_ROLES = new Set(["Doctor", "Admin"]);

export const DEFAULT_TEST_PANELS = [
  { panelCode: "CBC-HB", serviceCode: "SRV-CBC", analyteName: "Hemoglobin", units: "g/dL", normalLow: 12.0, normalHigh: 16.0, criticalLow: 7.0, criticalHigh: 20.0, referenceLabel: "12.0–16.0 g/dL" },
  { panelCode: "CBC-WBC", serviceCode: "SRV-CBC", analyteName: "White Blood Cell Count", units: "x10^9/L", normalLow: 4.0, normalHigh: 11.0, criticalLow: 2.0, criticalHigh: 30.0, referenceLabel: "4.0–11.0 x10^9/L" },
  { panelCode: "LIPID-TC", serviceCode: "SRV-LIPID", analyteName: "Total Cholesterol", units: "mg/dL", normalLow: 125, normalHigh: 200, criticalLow: null, criticalHigh: 300, referenceLabel: "125–200 mg/dL" },
  { panelCode: "GLU-FAST", serviceCode: "SRV-GLU", analyteName: "Fasting Blood Glucose", units: "mg/dL", normalLow: 70, normalHigh: 100, criticalLow: 50, criticalHigh: 400, referenceLabel: "70–100 mg/dL" },
];

const fail = (status, error) => ({ ok: false, status, error });
const requireRole = (role, allowed, action) =>
  allowed.has(role) ? null : fail(403, `Role '${role || "Unknown"}' is not authorized to ${action}.`);

export function computeResultFlag(numericValue, panel) {
  if (numericValue === null || numericValue === undefined || Number.isNaN(Number(numericValue))) return "normal";
  const v = Number(numericValue);
  if (panel.criticalLow !== null && panel.criticalLow !== undefined && v <= panel.criticalLow) return "critical";
  if (panel.criticalHigh !== null && panel.criticalHigh !== undefined && v >= panel.criticalHigh) return "critical";
  if (panel.normalLow !== null && panel.normalLow !== undefined && v < panel.normalLow) return "low";
  if (panel.normalHigh !== null && panel.normalHigh !== undefined && v > panel.normalHigh) return "high";
  return "normal";
}

export function createLisResultsService(options = {}) {
  const panels = new Map((options.panels ?? DEFAULT_TEST_PANELS).map((p) => [p.panelCode, { ...p }]));
  const results = new Map();
  const escalations = new Map();
  const acknowledgements = new Map();
  const notifications = [];
  let resSeq = options.startResultSeq ?? 7001;
  let ackSeq = options.startAckSeq ?? 401;
  let escSeq = options.startEscSeq ?? 501;

  function configurePanel({ panelCode, analyteName, units, normalLow, normalHigh, criticalLow = null, criticalHigh = null, serviceCode = null, actorRole }) {
    const denied = requireRole(actorRole, LAB_ROLES, "configure test panel");
    if (denied) return denied;
    if (!panelCode || !analyteName || !units) return fail(400, "panelCode, analyteName, and units are required.");
    if (normalLow !== null && normalHigh !== null && Number(normalLow) > Number(normalHigh)) return fail(400, "normalLow cannot exceed normalHigh.");
    if (criticalLow !== null && criticalHigh !== null && Number(criticalLow) > Number(criticalHigh)) return fail(400, "criticalLow cannot exceed criticalHigh.");
    const panel = {
      panelCode: String(panelCode).trim().toUpperCase(),
      serviceCode,
      analyteName: String(analyteName).trim(),
      units: String(units).trim(),
      normalLow: normalLow === null ? null : Number(normalLow),
      normalHigh: normalHigh === null ? null : Number(normalHigh),
      criticalLow: criticalLow === null ? null : Number(criticalLow),
      criticalHigh: criticalHigh === null ? null : Number(criticalHigh),
      referenceLabel: `${normalLow ?? "—"}–${normalHigh ?? "—"} ${units}`.trim(),
    };
    panels.set(panel.panelCode, panel);
    return { ok: true, status: 200, panel: { ...panel } };
  }

  function enterResult({ orderId, accessionId = null, panelCode, patientId, encounterId, resultValue, numericValue = null, flagOverride = null, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, LAB_ROLES, "enter lab result");
    if (denied) return denied;
    const panel = panels.get(String(panelCode ?? "").trim().toUpperCase());
    if (!panel) return fail(404, `Test panel '${panelCode}' not found.`);
    if (!orderId || !patientId || !encounterId || resultValue === undefined || String(resultValue).trim() === "") {
      return fail(400, "orderId, patientId, encounterId, and resultValue are required.");
    }
    const parsedNum = numericValue !== null ? Number(numericValue) : Number(resultValue);
    const hasNumeric = Number.isFinite(parsedNum);
    const resultId = `RES-${resSeq++}`;
    const record = {
      resultId, orderId, accessionId, panelCode: panel.panelCode, patientId, encounterId,
      version: 1, supersedesResultId: null, resultValue: String(resultValue).trim(),
      numericValue: hasNumeric ? parsedNum : null, units: panel.units, referenceRange: panel.referenceLabel,
      flag: flagOverride || computeResultFlag(hasNumeric ? parsedNum : null, panel),
      state: "entered", amendmentReason: null, enteredByUserId: actorUserId, enteredAt: new Date().toISOString(),
      verifiedByUserId: null, verifiedAt: null, releasedByUserId: null, releasedAt: null, visibleToPatient: false,
    };
    results.set(resultId, record);
    return { ok: true, status: 201, result: { ...record } };
  }

  function verifyResult({ resultId, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, LAB_ROLES, "verify lab result");
    if (denied) return denied;
    const record = results.get(resultId);
    if (!record) return fail(404, `Result '${resultId}' not found.`);
    if (!canTransitionResult(record.state, "verified")) return fail(409, `Cannot verify result from state '${record.state}'.`);
    const now = new Date().toISOString();
    record.state = "verified"; record.verifiedByUserId = actorUserId; record.verifiedAt = now; record.visibleToPatient = false;

    let escalation = null;
    if (record.flag === "critical" || record.flag === "abnormal") {
      const escalationId = `ESC-${escSeq++}`;
      escalation = {
        escalationId, resultId: record.resultId, orderId: record.orderId, patientId: record.patientId, encounterId: record.encounterId,
        flag: record.flag, notifiedTargetRole: "Doctor", escalatedAt: now,
        slaDueAt: new Date(Date.now() + (record.flag === "critical" ? 30 : 120) * 60_000).toISOString(),
        status: "open", acknowledgementId: null,
      };
      escalations.set(escalationId, escalation);
      notifications.push({ type: record.flag === "critical" ? "critical_result_alert" : "abnormal_result_alert", targetRole: "Doctor", resultId: record.resultId, orderId: record.orderId, escalationId, createdAt: now });
    }
    return { ok: true, status: 200, result: { ...record }, escalation: escalation ? { ...escalation } : null };
  }

  function releaseResult({ resultId, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, LAB_ROLES, "release lab result");
    if (denied) return denied;
    const record = results.get(resultId);
    if (!record) return fail(404, `Result '${resultId}' not found.`);
    if (!canTransitionResult(record.state, "released") || !canReleaseResultToPatient(record)) {
      return fail(409, "Only verified results with verifier ID and timestamp can be released to patients.");
    }
    record.state = "released"; record.releasedByUserId = actorUserId; record.releasedAt = new Date().toISOString(); record.visibleToPatient = true;
    return { ok: true, status: 200, result: { ...record } };
  }

  function amendResult({ resultId, newResultValue, newNumericValue = null, reason, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, LAB_ROLES, "amend lab result");
    if (denied) return denied;
    const previous = results.get(resultId);
    if (!previous) return fail(404, `Result '${resultId}' not found.`);
    if (!canTransitionResult(previous.state, "amended")) return fail(409, `Cannot amend result from state '${previous.state}'.`);
    if (!String(reason ?? "").trim()) return fail(400, "Amendment reason is mandatory.");
    const panel = panels.get(previous.panelCode);
    const parsedNum = newNumericValue !== null ? Number(newNumericValue) : Number(newResultValue);
    const hasNumeric = Number.isFinite(parsedNum);
    const newResultId = `RES-${resSeq++}`;
    const amended = {
      ...previous, resultId: newResultId, version: previous.version + 1, supersedesResultId: previous.resultId,
      resultValue: String(newResultValue).trim(), numericValue: hasNumeric ? parsedNum : null,
      flag: computeResultFlag(hasNumeric ? parsedNum : null, panel), state: "amended", amendmentReason: String(reason).trim(),
      enteredByUserId: actorUserId, enteredAt: new Date().toISOString(),
      verifiedByUserId: null, verifiedAt: null, releasedByUserId: null, releasedAt: null, visibleToPatient: false,
    };
    results.set(newResultId, amended);
    return { ok: true, status: 201, result: { ...amended }, supersededResultId: previous.resultId };
  }

  function acknowledgeResult({ resultId, clinicalActionNote, actorUserId, actorRole }) {
    const denied = requireRole(actorRole, CLINICIAN_ROLES, "acknowledge lab result");
    if (denied) return denied;
    const record = results.get(resultId);
    if (!record) return fail(404, `Result '${resultId}' not found.`);
    if (!["verified", "released", "acknowledged"].includes(record.state)) return fail(409, `Cannot acknowledge result in state '${record.state}'.`);
    if (!String(clinicalActionNote ?? "").trim()) return fail(400, "Clinical action note is mandatory.");
    const ackId = `ACK-${ackSeq++}`;
    const ack = {
      acknowledgementId: ackId, resultId: record.resultId, orderId: record.orderId,
      patientId: record.patientId, encounterId: record.encounterId,
      acknowledgedByClinicianId: actorUserId, clinicalActionNote: String(clinicalActionNote).trim(),
      acknowledgedAt: new Date().toISOString(),
    };
    acknowledgements.set(ackId, ack);
    if (record.state === "released") record.state = "acknowledged";
    for (const esc of escalations.values()) {
      if (esc.resultId === record.resultId && esc.status === "open") {
        esc.status = "acknowledged"; esc.acknowledgementId = ackId;
      }
    }
    return { ok: true, status: 201, acknowledgement: { ...ack }, result: { ...record } };
  }

  return {
    configurePanel,
    listPanels: () => Array.from(panels.values()).map((p) => ({ ...p })),
    enterResult, verifyResult, releaseResult, amendResult, acknowledgeResult,
    listPatientResults: (patientId) => Array.from(results.values()).filter((r) => r.patientId === patientId && r.visibleToPatient).map((r) => ({ ...r })),
    getEscalationQueue: ({ onlyOpen = true } = {}) => Array.from(escalations.values()).filter((e) => !onlyOpen || e.status === "open").map((e) => ({ ...e })),
    getResultVersions: (orderId) => Array.from(results.values()).filter((r) => r.orderId === orderId).sort((a, b) => a.version - b.version).map((r) => ({ ...r })),
    getNotifications: () => notifications.map((n) => ({ ...n })),
  };
}

export function createLisResultsRouter(service = createLisResultsService()) {
  const router = express.Router();
  const send = (res, out) => res.status(out.status).json(out);
  router.get("/panels", (_req, res) => res.json({ ok: true, panels: service.listPanels() }));
  router.post("/panels", (req, res) => send(res, service.configurePanel({ ...req.body, actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/results", (req, res) => send(res, service.enterResult({ ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/results/:id/verify", (req, res) => send(res, service.verifyResult({ resultId: req.params.id, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/results/:id/release", (req, res) => send(res, service.releaseResult({ resultId: req.params.id, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/results/:id/amend", (req, res) => send(res, service.amendResult({ resultId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.post("/results/:id/acknowledge", (req, res) => send(res, service.acknowledgeResult({ resultId: req.params.id, ...req.body, actorUserId: req.header("x-user-id") || "USR-103", actorRole: req.header("x-role") || req.body?.actorRole })));
  router.get("/patients/:patientId/results", (req, res) => res.json({ ok: true, results: service.listPatientResults(req.params.patientId) }));
  router.get("/escalations", (req, res) => res.json({ ok: true, escalations: service.getEscalationQueue({ onlyOpen: req.query.all !== "true" }) }));
  return router;
}
