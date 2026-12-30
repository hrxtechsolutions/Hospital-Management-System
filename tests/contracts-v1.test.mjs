import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  API_ERROR_CODES,
  ERROR_HTTP_STATUS,
  API_V1_PREFIX,
  EVENT_ENVELOPE_VERSION,
  DOMAIN_IDS,
  EVENT_TYPES,
  isValidEventEnvelope,
  DOMAINS,
  ENTITY_OWNERSHIP,
  getTableOwner,
  getTablesOwnedBy,
} from "../shared/contracts/index.ts";
import { ID_PREFIXES } from "../src/contracts/ids.ts";
import {
  AppError,
  buildSuccessEnvelope,
  buildErrorEnvelope,
} from "../server/core/http.mjs";
import { createEventEnvelope } from "../server/core/events.mjs";
import { createRouteRegistry } from "../server/core/route-registry.mjs";

test("API v1 error codes all map to valid HTTP status codes", () => {
  assert.equal(API_V1_PREFIX, "/api/v1");
  for (const code of API_ERROR_CODES) {
    const status = ERROR_HTTP_STATUS[code];
    assert.equal(typeof status, "number");
    assert.ok(status >= 400 && status <= 599, `Unexpected status ${status} for ${code}`);
  }
});

test("Success and error envelopes conform to frozen API v1 contract", () => {
  const ok = buildSuccessEnvelope({ hello: "world" }, "req_123", { page: 1 });
  assert.equal(ok.ok, true);
  assert.equal(ok.requestId, "req_123");
  assert.deepEqual(ok.data, { hello: "world" });
  assert.equal(ok.meta.page, 1);
  assert.ok(ok.meta.apiVersion);

  const err = buildErrorEnvelope("VALIDATION_ERROR", "Missing field", "req_456", { field: "email" });
  assert.equal(err.ok, false);
  assert.equal(err.requestId, "req_456");
  assert.equal(err.error.code, "VALIDATION_ERROR");
  assert.equal(err.error.message, "Missing field");
  assert.deepEqual(err.error.details, { field: "email" });

  const appErr = new AppError("NOT_FOUND", "Patient not found");
  assert.equal(appErr.status, 404);
  assert.equal(appErr.code, "NOT_FOUND");
});

test("Event envelope factory produces valid v1.0 domain events", () => {
  const evt = createEventEnvelope({
    eventType: "appointment.created",
    source: "D2",
    entityId: "APT-101",
    requestId: "req_abc",
    actor: { userId: "USR-101", role: "Reception", location: "OPD-1" },
    payload: { doctorId: "DOC-101" },
  });
  assert.equal(evt.version, EVENT_ENVELOPE_VERSION);
  assert.ok(evt.eventId.startsWith("evt_"));
  assert.equal(isValidEventEnvelope(evt), true);
  assert.ok(EVENT_TYPES.includes("appointment.created"));
  assert.equal(isValidEventEnvelope({ bad: true }), false);
});

test("Entity ownership covers all 16 SQL tables from 001_initial_schema.sql", () => {
  const sqlPath = path.resolve("db/migrations/001_initial_schema.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  const tableMatches = [...sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z_]+)/g)].map(
    (m) => m[1],
  );
  assert.ok(tableMatches.length >= 16);

  for (const table of tableMatches) {
    const owner = getTableOwner(table);
    assert.ok(DOMAIN_IDS.includes(owner), `Table "${table}" is missing a valid D1-D5 owner`);
  }

  // Every ID prefix in src/contracts/ids.ts maps to at least one owned table
  const ownedPrefixes = new Set(ENTITY_OWNERSHIP.map((e) => e.idPrefix).filter(Boolean));
  for (const [key, prefix] of Object.entries(ID_PREFIXES)) {
    assert.ok(ownedPrefixes.has(prefix), `ID prefix ${prefix} (${key}) has no owning table entry`);
  }

  for (const domainId of DOMAIN_IDS) {
    assert.ok(DOMAINS[domainId]);
    assert.ok(getTablesOwnedBy(domainId).length > 0, `${domainId} should own at least one table`);
  }
});

test("Route registry validates ownership, rejects duplicates, and builds manifest", () => {
  const registry = createRouteRegistry();
  registry.register({
    id: "platform-meta",
    name: "Platform Metadata",
    owner: "D1",
    basePath: "/api/v1/meta",
    ownedTables: ["users"],
  });

  assert.throws(() => {
    registry.register({
      id: "platform-meta",
      owner: "D1",
      basePath: "/api/v1/other",
    });
  }, /Duplicate module id/);

  assert.throws(() => {
    registry.register({
      id: "dup-path",
      owner: "D2",
      basePath: "/api/v1/meta",
    });
  }, /Duplicate basePath/);

  assert.throws(() => {
    registry.register({
      id: "bad-prefix",
      owner: "D2",
      basePath: "/api/legacy",
    });
  }, /must start with "\/api\/v1"/);

  const manifest = registry.getManifest();
  assert.equal(manifest.moduleCount, 1);
  assert.equal(manifest.modules[0].owner, "D1");
  assert.equal(manifest.modules[0].basePath, "/api/v1/meta");
});

test("OpenAPI v1 contract file exists and documents core v1 metadata endpoints", () => {
  const specPath = path.resolve("contracts/openapi-v1.yaml");
  assert.equal(fs.existsSync(specPath), true);
  const spec = fs.readFileSync(specPath, "utf8");
  assert.match(spec, /openapi:\s*3\.1\.0/);
  assert.match(spec, /\/api\/v1\/meta\/health:/);
  assert.match(spec, /\/api\/v1\/meta\/routes:/);
  assert.match(spec, /\/api\/v1\/meta\/ownership:/);
  assert.match(spec, /ApiSuccessResponse:/);
  assert.match(spec, /ApiErrorResponse:/);
  assert.match(spec, /EventEnvelope:/);
});
