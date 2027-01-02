import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createD503Router } from "../server/d5-03-routes.mjs";

function makeMockPool() {
  const financeTxs = [];
  const chargeEvents = [];
  return {
    financeTxs,
    chargeEvents,
    async query(sql, params) {
      if (sql.includes("SELECT id FROM d5_finance_transactions")) {
        const hit = financeTxs.find((t) => t.reference_id === params[0]);
        return { rows: hit ? [{ id: hit.id }] : [] };
      }
      if (sql.includes("INSERT INTO d5_finance_transactions")) {
        financeTxs.push({
          id: params[0],
          kind: params[1],
          category: params[2],
          department: params[3],
          amount_cents: params[4],
          reference_id: params[6],
        });
        return { rows: [] };
      }
      if (sql.includes("INSERT INTO d5_charge_events")) {
        chargeEvents.push(params);
      }
      return { rows: [] };
    },
  };
}

function makeApp(pool, role = "Finance") {
  const app = express();
  app.use(express.json());
  const verifySessionToken = (cookie) =>
    cookie && cookie.includes("valid=1") ? { role, csrf: "csrf-ok", email: `${role.toLowerCase()}@test.local` } : null;
  app.use("/api/d5/v3", createD503Router(pool, verifySessionToken));
  return app;
}

async function post(app, path, body, { cookie = "valid=1", csrf = "csrf-ok" } = {}) {
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { "x-csrf-token": csrf } : {}) },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

test("D4 Payroll Integration: creates Expense/Payroll transaction and no patient charges", async () => {
  const pool = makeMockPool();
  const app = makeApp(pool, "Finance");
  const r = await post(app, "/api/d5/v3/integrations/d4/payroll-finalized", {
    id: "PR-2027-01",
    department: "Nursing",
    totalPaise: 450000,
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.action, "created");
  assert.equal(pool.financeTxs.length, 1);
  assert.equal(pool.financeTxs[0].category, "Payroll");
  assert.equal(pool.chargeEvents.length, 0);

  const dup = await post(app, "/api/d5/v3/integrations/d4/payroll-finalized", {
    id: "PR-2027-01",
    department: "Nursing",
    totalPaise: 450000,
  });
  assert.equal(dup.status, 200);
  assert.equal(dup.body.action, "duplicate");
  assert.equal(pool.financeTxs.length, 1);
});

test("D4 Payroll Integration: rejects invalid payload (400) and unauthorized role (403)", async () => {
  const pool = makeMockPool();
  const finApp = makeApp(pool, "Finance");
  const bad = await post(finApp, "/api/d5/v3/integrations/d4/payroll-finalized", { id: "PR-2", department: "HR", totalPaise: -100 });
  assert.equal(bad.status, 400);

  const labApp = makeApp(pool, "Lab");
  const forbidden = await post(labApp, "/api/d5/v3/integrations/d4/payroll-finalized", { id: "PR-2", department: "HR", totalPaise: 1000 });
  assert.equal(forbidden.status, 403);
});
