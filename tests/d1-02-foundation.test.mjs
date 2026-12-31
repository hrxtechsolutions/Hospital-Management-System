import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildAuditFields,
  enqueueOutboxEvent,
  recordInboxEvent,
  recordAuditLog,
} from "../server/core/outbox.mjs";
import { createDomainModule } from "../server/core/module-skeleton.mjs";
import { createRouteRegistry } from "../server/core/route-registry.mjs";

function createMockClient({ rowCount = 1, rows = [{ id: 1, event_id: "evt_1" }] } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return { rowCount, rows };
    },
  };
}

test("Migration 002 exists and defines identities, outbox/inbox, scoped docs & audit columns", () => {
  const sqlPath = path.resolve("db/migrations/002_foundation_identities_outbox.sql");
  assert.equal(fs.existsSync(sqlPath), true);
  const sql = fs.readFileSync(sqlPath, "utf8");

  for (const table of [
    "branches",
    "roles",
    "staff_profiles",
    "staff_assignments",
    "outbox_events",
    "inbox_events",
    "document_metadata",
    "audit_logs",
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`), `Missing table ${table}`);
  }

  for (const col of ["created_by", "updated_at", "updated_by", "deleted_at", "row_version"]) {
    assert.match(sql, new RegExp(`\\b${col}\\b`), `Missing common audit column ${col}`);
  }
  assert.match(sql, /UNIQUE\s*\(\s*event_id\s*,\s*consumer_module\s*\)/);
  assert.match(sql, /visibility_scope/);
});

test("buildAuditFields, enqueueOutboxEvent, recordInboxEvent, and recordAuditLog work cleanly", async () => {
  const audit = buildAuditFields({ actorUserId: "USR-101", requestId: "req_1" });
  assert.equal(audit.created_by, "USR-101");
  assert.equal(audit.updated_by, "USR-101");
  assert.equal(audit.request_id, "req_1");

  const client = createMockClient();
  const out = await enqueueOutboxEvent(client, {
    eventType: "appointment.created",
    source: "D2",
    entityType: "appointment",
    entityId: "APT-101",
    requestId: "req_1",
    actor: { userId: "USR-102", role: "Reception" },
    payload: { doctorId: "DOC-101" },
  });
  assert.equal(out.inserted, true);
  assert.ok(out.envelope.eventId.startsWith("evt_"));
  assert.match(client.calls[0].sql, /INSERT INTO outbox_events/);

  const first = await recordInboxEvent(client, {
    eventId: out.envelope.eventId,
    consumerModule: "d5-billing",
    eventType: "appointment.created",
  });
  assert.equal(first.duplicate, false);

  const dupClient = createMockClient({ rowCount: 0, rows: [] });
  const dup = await recordInboxEvent(dupClient, {
    eventId: out.envelope.eventId,
    consumerModule: "d5-billing",
    eventType: "appointment.created",
  });
  assert.equal(dup.duplicate, true);

  const logged = await recordAuditLog(client, {
    requestId: "req_1",
    actorUserId: "USR-102",
    actorRole: "Reception",
    branchId: "BRN-001",
    entityType: "appointment",
    entityId: "APT-101",
    action: "create",
    metadata: { ok: true },
  });
  assert.ok(logged);
  assert.match(client.calls[2].sql, /INSERT INTO audit_logs/);
});

test("createDomainModule registers cleanly in route registry with default /health route", () => {
  const mod = createDomainModule({
    id: "d2-patients-example",
    name: "D2 Patients Module",
    owner: "D2",
    basePath: "/api/v1/patients",
    ownedTables: ["patients", "appointments"],
    emittedEvents: ["patient.registered"],
  });

  const registry = createRouteRegistry();
  registry.register(mod.descriptor, mod.install);
  const manifest = registry.getManifest();
  assert.equal(manifest.moduleCount, 1);
  assert.equal(manifest.modules[0].owner, "D2");
  assert.equal(manifest.modules[0].routes[0].path, "/health");
});

test("D1-02 contract examples JSON is valid and uses synthetic IDs", () => {
  const exPath = path.resolve("contracts/examples/d1-02-examples.json");
  const data = JSON.parse(fs.readFileSync(exPath, "utf8"));
  assert.equal(data.branch.id, "BRN-001");
  assert.equal(data.outboxEvent.version, "1.0");
  assert.equal(data.inboxAck.consumerModule, "d5-billing");
  assert.equal(data.documentMetadata.visibilityScope, "branch");
  assert.equal(data.auditLog.action, "create");
});
