/**
 * LIS Specimen Accession, Barcode, Collect/Reject/Recollect & Collection Center Routing Service
 * Day 03 (Friday, 01 January 2027)
 */
import express from "express";
import { canTransitionSpecimen } from "../shared/diagnostics-pharmacy/contracts.ts";

const ALLOWED_MUTATION_ROLES = new Set(["Lab", "Admin"]);
const ALLOWED_ORDER_READ_ROLES = new Set(["Lab", "Doctor", "Nurse", "Admin"]);

export const SIGNED_ORDER_FIXTURES = [
  {
    orderId: "LAB-301",
    patientId: "PAT-101",
    encounterId: "ENC-1001",
    branchId: "BR-01",
    departmentCode: "DEPT-045",
    serviceKind: "laboratory",
    serviceCode: "SRV-CBC",
    serviceName: "Complete Blood Count (CBC)",
    priority: "routine",
    orderedByClinicianId: "USR-103",
    signedAt: "2027-01-01T08:30:00Z",
    status: "signed",
  },
  {
    orderId: "LAB-302",
    patientId: "PAT-102",
    encounterId: "ENC-1002",
    branchId: "BR-01",
    departmentCode: "DEPT-047",
    serviceKind: "laboratory",
    serviceCode: "SRV-LIPID",
    serviceName: "Lipid Panel",
    priority: "urgent",
    orderedByClinicianId: "USR-103",
    signedAt: "2027-01-01T08:45:00Z",
    status: "signed",
  },
];

function fail(status, error) {
  return { ok: false, status, error };
}

function assertAuthorized(role, allowedSet, actionLabel) {
  if (!allowedSet.has(role)) {
    return fail(403, `Role '${role || "Unknown"}' is not authorized to ${actionLabel}.`);
  }
  return null;
}

export function createLisService(options = {}) {
  const orders = new Map(
    (options.orders ?? SIGNED_ORDER_FIXTURES).map((o) => [o.orderId, { ...o }]),
  );
  const accessions = new Map();
  const barcodes = new Set();
  const history = [];
  let seq = options.startSeq ?? 5001;

  const nextAccessionId = () => `ACC-${seq++}`;

  function recordEvent({ accessionId, orderId, fromState, toState, reason, actorUserId, actorRole }) {
    const evt = {
      eventId: history.length + 1,
      accessionId,
      orderId,
      fromState: fromState ?? null,
      toState,
      reason: reason ?? null,
      actorUserId,
      actorRole,
      occurredAt: new Date().toISOString(),
    };
    history.push(evt);
    return evt;
  }

  function listSignedOrders(actorRole) {
    const denied = assertAuthorized(actorRole, ALLOWED_ORDER_READ_ROLES, "view signed lab orders");
    if (denied) return denied;
    return { ok: true, status: 200, orders: Array.from(orders.values()) };
  }

  function createAccession({
    orderId,
    barcode,
    specimenType,
    collectionCenter = "Diagnostic Sample Desk",
    targetLab = "Central Laboratory",
    actorUserId,
    actorRole,
  }) {
    const denied = assertAuthorized(actorRole, ALLOWED_MUTATION_ROLES, "create specimen accession");
    if (denied) return denied;
    const order = orders.get(orderId);
    if (!order) return fail(404, `Signed order '${orderId}' not found.`);

    const normalizedBarcode = String(barcode ?? "").trim().toUpperCase();
    if (normalizedBarcode.length < 4) return fail(400, "Barcode must be at least 4 characters.");
    if (barcodes.has(normalizedBarcode)) return fail(409, `Duplicate barcode '${normalizedBarcode}' is rejected.`);
    if (!String(specimenType ?? "").trim()) return fail(400, "Specimen type is required.");
    if (!String(collectionCenter).trim() || !String(targetLab).trim()) {
      return fail(400, "Collection center and target lab routing are required.");
    }

    const accessionId = nextAccessionId();
    const record = {
      accessionId,
      orderId: order.orderId,
      barcode: normalizedBarcode,
      specimenType: String(specimenType).trim(),
      collectionCenter: String(collectionCenter).trim(),
      targetLab: String(targetLab).trim(),
      state: "ordered",
      collectedByUserId: null,
      collectedAt: null,
      receivedByUserId: null,
      receivedAt: null,
      rejectionReason: null,
      previousAccessionId: null,
      updatedAt: new Date().toISOString(),
    };

    accessions.set(accessionId, record);
    barcodes.add(normalizedBarcode);
    recordEvent({ accessionId, orderId: order.orderId, fromState: null, toState: "ordered", actorUserId, actorRole });
    return { ok: true, status: 201, accession: { ...record } };
  }

  function collectSpecimen({ accessionId, actorUserId, actorRole }) {
    const denied = assertAuthorized(actorRole, ALLOWED_MUTATION_ROLES, "collect specimen");
    if (denied) return denied;
    const record = accessions.get(accessionId);
    if (!record) return fail(404, `Accession '${accessionId}' not found.`);
    if (!canTransitionSpecimen(record.state, "collected")) {
      return fail(409, `Cannot collect specimen from state '${record.state}'.`);
    }

    const prev = record.state;
    record.state = "collected";
    record.collectedByUserId = actorUserId;
    record.collectedAt = new Date().toISOString();
    record.updatedAt = record.collectedAt;
    recordEvent({ accessionId, orderId: record.orderId, fromState: prev, toState: "collected", actorUserId, actorRole });
    return { ok: true, status: 200, accession: { ...record } };
  }

  function rejectSpecimen({ accessionId, reason, actorUserId, actorRole }) {
    const denied = assertAuthorized(actorRole, ALLOWED_MUTATION_ROLES, "reject specimen");
    if (denied) return denied;
    const record = accessions.get(accessionId);
    if (!record) return fail(404, `Accession '${accessionId}' not found.`);
    if (!canTransitionSpecimen(record.state, "rejected")) {
      return fail(409, `Cannot reject specimen from state '${record.state}'.`);
    }
    const trimmedReason = String(reason ?? "").trim();
    if (!trimmedReason) return fail(400, "Rejection reason is mandatory.");

    const prev = record.state;
    record.state = "rejected";
    record.rejectionReason = trimmedReason;
    record.updatedAt = new Date().toISOString();
    recordEvent({ accessionId, orderId: record.orderId, fromState: prev, toState: "rejected", reason: trimmedReason, actorUserId, actorRole });
    return { ok: true, status: 200, accession: { ...record } };
  }

  function recollectSpecimen({ previousAccessionId, newBarcode, collectionCenter, targetLab, actorUserId, actorRole }) {
    const denied = assertAuthorized(actorRole, ALLOWED_MUTATION_ROLES, "recollect specimen");
    if (denied) return denied;
    const previous = accessions.get(previousAccessionId);
    if (!previous) return fail(404, `Previous accession '${previousAccessionId}' not found.`);
    if (!canTransitionSpecimen(previous.state, "recollected")) {
      return fail(409, `Only a rejected specimen can be recollected (current state: '${previous.state}').`);
    }
    const normalizedBarcode = String(newBarcode ?? "").trim().toUpperCase();
    if (normalizedBarcode.length < 4) return fail(400, "New barcode must be at least 4 characters.");
    if (barcodes.has(normalizedBarcode)) return fail(409, `Duplicate barcode '${normalizedBarcode}' is rejected.`);

    const accessionId = nextAccessionId();
    const now = new Date().toISOString();
    const recollected = {
      accessionId,
      orderId: previous.orderId,
      barcode: normalizedBarcode,
      specimenType: previous.specimenType,
      collectionCenter: String(collectionCenter ?? previous.collectionCenter).trim(),
      targetLab: String(targetLab ?? previous.targetLab).trim(),
      state: "recollected",
      collectedByUserId: actorUserId,
      collectedAt: now,
      receivedByUserId: null,
      receivedAt: null,
      rejectionReason: null,
      previousAccessionId: previous.accessionId,
      updatedAt: now,
    };

    accessions.set(accessionId, recollected);
    barcodes.add(normalizedBarcode);
    recordEvent({
      accessionId,
      orderId: recollected.orderId,
      fromState: "rejected",
      toState: "recollected",
      reason: `Recollected replacing ${previous.accessionId} (${previous.rejectionReason})`,
      actorUserId,
      actorRole,
    });
    return { ok: true, status: 201, accession: { ...recollected } };
  }

  function routeSpecimen({ accessionId, collectionCenter, targetLab, actorUserId, actorRole }) {
    const denied = assertAuthorized(actorRole, ALLOWED_MUTATION_ROLES, "route specimen");
    if (denied) return denied;
    const record = accessions.get(accessionId);
    if (!record) return fail(404, `Accession '${accessionId}' not found.`);
    if (record.state === "rejected" || record.state === "completed") {
      return fail(409, `Cannot reroute specimen in state '${record.state}'.`);
    }
    record.collectionCenter = String(collectionCenter ?? record.collectionCenter).trim();
    record.targetLab = String(targetLab ?? record.targetLab).trim();
    record.updatedAt = new Date().toISOString();
    recordEvent({
      accessionId,
      orderId: record.orderId,
      fromState: record.state,
      toState: record.state,
      reason: `Routed: ${record.collectionCenter} -> ${record.targetLab}`,
      actorUserId,
      actorRole,
    });
    return { ok: true, status: 200, accession: { ...record } };
  }

  return {
    listSignedOrders,
    createAccession,
    collectSpecimen,
    rejectSpecimen,
    recollectSpecimen,
    routeSpecimen,
    getHistory: (id) => history.filter((e) => !id || e.accessionId === id),
    getAccession: (id) => (accessions.has(id) ? { ...accessions.get(id) } : null),
    listAccessions: () => Array.from(accessions.values()).map((r) => ({ ...r })),
  };
}

export function createLisRouter(service = createLisService()) {
  const router = express.Router();
  const send = (res, result) => res.status(result.status).json(result);

  router.get("/orders", (req, res) => send(res, service.listSignedOrders(req.header("x-role"))));
  router.get("/accessions", (_req, res) => res.json({ ok: true, accessions: service.listAccessions() }));
  router.post("/accessions", (req, res) =>
    send(res, service.createAccession({ ...req.body, actorUserId: req.header("x-user-id") || req.body?.actorUserId || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })),
  );
  router.post("/accessions/:id/collect", (req, res) =>
    send(res, service.collectSpecimen({ accessionId: req.params.id, actorUserId: req.header("x-user-id") || req.body?.actorUserId || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })),
  );
  router.post("/accessions/:id/reject", (req, res) =>
    send(res, service.rejectSpecimen({ accessionId: req.params.id, reason: req.body?.reason, actorUserId: req.header("x-user-id") || req.body?.actorUserId || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })),
  );
  router.post("/accessions/:id/recollect", (req, res) =>
    send(res, service.recollectSpecimen({ previousAccessionId: req.params.id, newBarcode: req.body?.newBarcode, collectionCenter: req.body?.collectionCenter, targetLab: req.body?.targetLab, actorUserId: req.header("x-user-id") || req.body?.actorUserId || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })),
  );
  router.patch("/accessions/:id/route", (req, res) =>
    send(res, service.routeSpecimen({ accessionId: req.params.id, collectionCenter: req.body?.collectionCenter, targetLab: req.body?.targetLab, actorUserId: req.header("x-user-id") || req.body?.actorUserId || "USR-105", actorRole: req.header("x-role") || req.body?.actorRole })),
  );
  router.get("/accessions/:id/history", (req, res) => res.json({ ok: true, history: service.getHistory(req.params.id) }));

  return router;
}
