import test from "node:test";
import assert from "node:assert/strict";

import {
  attachSession,
  requireAuth,
  requirePermission,
} from "../server/core/rbac-middleware.mjs";
import { runOutboxRelayOnce } from "../server/core/outbox-relay.mjs";

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    req: { requestId: "req_test" },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("attachSession and requireAuth enforce authentication cleanly", () => {
  const mw = attachSession((cookie) => (cookie === "ok" ? { userId: "USR-1", role: "Doctor" } : null));

  const reqNoAuth = { headers: {} };
  mw(reqNoAuth, {}, () => {});
  assert.equal(reqNoAuth.auth, null);

  const res401 = makeRes();
  let nextCalled = false;
  requireAuth()(reqNoAuth, res401, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res401.statusCode, 401);
  assert.equal(res401.body.error.code, "UNAUTHORIZED");

  const reqAuth = { headers: { cookie: "ok" } };
  mw(reqAuth, {}, () => {});
  const res200 = makeRes();
  requireAuth()(reqAuth, res200, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});

test("requirePermission blocks unauthorized roles and allows authorized roles", () => {
  const guard = requirePermission("consultations", "create", () => ({
    actor: { assignedPatientIds: ["PAT-101"] },
    target: { patientId: "PAT-101" },
  }));

  const reqDenied = { auth: { userId: "USR-T07", role: "Cashier" } };
  const resDenied = makeRes();
  let deniedNext = false;
  guard(reqDenied, resDenied, () => {
    deniedNext = true;
  });
  assert.equal(deniedNext, false);
  assert.equal(resDenied.statusCode, 403);
  assert.equal(resDenied.body.error.code, "FORBIDDEN");

  const reqAllowed = { auth: { userId: "USR-T03", role: "Doctor" } };
  const resAllowed = makeRes();
  let allowedNext = false;
  guard(reqAllowed, resAllowed, () => {
    allowedNext = true;
  });
  assert.equal(allowedNext, true);
  assert.ok(reqAllowed.rbac?.allowed);
});

test("runOutboxRelayOnce publishes pending events and handles retry/dead-letter", async () => {
  const updates = [];
  const publishedEvents = [];

  const mockPool = {
    async connect() {
      return {
        release() {},
        async query(sql, params) {
          if (sql.includes("SELECT id, event_id")) {
            return {
              rowCount: 2,
              rows: [
                {
                  id: 1,
                  event_id: "evt_ok",
                  event_type: "appointment.created",
                  event_version: "1.0",
                  source_domain: "D2",
                  entity_id: "APT-1",
                  actor_role: "Reception",
                  payload: { test: true },
                  attempts: 0,
                  occurred_at: "2026-12-31T00:00:00.000Z",
                },
                {
                  id: 2,
                  event_id: "evt_fail",
                  event_type: "billing.invoice.created",
                  event_version: "1.0",
                  source_domain: "D5",
                  entity_id: "BIL-1",
                  actor_role: "Cashier",
                  payload: {},
                  attempts: 4,
                  occurred_at: "2026-12-31T00:00:01.000Z",
                },
              ],
            };
          }
          if (sql.includes("UPDATE outbox_events")) {
            updates.push({ sql, params });
          }
          return { rowCount: 1, rows: [] };
        },
      };
    },
  };

  const result = await runOutboxRelayOnce(mockPool, {
    onEvent: async (evt) => {
      if (evt.eventId === "evt_fail") throw new Error("downstream offline");
      publishedEvents.push(evt);
    },
  });

  assert.equal(result.claimed, 2);
  assert.equal(result.published, 1);
  assert.equal(result.deadLettered, 1);
  assert.equal(publishedEvents[0].eventId, "evt_ok");
  assert.equal(updates[1].params[0], "DeadLetter");
});
