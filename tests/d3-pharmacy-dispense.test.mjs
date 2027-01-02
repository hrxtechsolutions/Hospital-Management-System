import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createD3Router } from "../server/d3-clinical-ipd.mjs";

function makeMockPool({ stockQty = 10, duplicateCharge = false } = {}) {
  const chargeInserts = [];
  const client = {
    async query(sql) {
      if (sql.includes("SELECT id, name, quantity FROM pharmacy_items")) {
        return stockQty === null ? { rowCount: 0, rows: [] } : { rowCount: 1, rows: [{ id: "STK-1", name: "Paracetamol", quantity: stockQty }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  return {
    chargeInserts,
    async connect() {
      return client;
    },
    async query(sql, params) {
      if (sql.includes("INSERT INTO d5_charge_events")) {
        if (duplicateCharge) {
          const err = new Error("duplicate");
          err.code = "23505";
          throw err;
        }
        chargeInserts.push({ id: params[0], encounterId: params[1], sourceId: params[2], patientId: params[4], amountPaise: params[7] });
      }
      return { rows: [{ c: 0 }] };
    },
  };
}

function makeApp(pool, role = "Pharmacy") {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.auth = { userId: "PHARM-1", role };
    req.headers["x-hms-role"] = role;
    next();
  });
  app.use("/api", createD3Router(pool, () => {}, () => {}));
  return app;
}

async function post(app, path, body) {
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

test("D3 Pharmacy Dispense: reduces stock and dispatches D3_PHARMACY_DISPENSE", async () => {
  const pool = makeMockPool({ stockQty: 10 });
  const app = makeApp(pool, "Pharmacy");
  const r = await post(app, "/api/d3/pharmacy/dispense", {
    patientId: "PT-1",
    encounterId: "ENC-1",
    stockId: "STK-1",
    quantity: 2,
    unitPricePaise: 1500,
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.financeEvent.action, "created");
  assert.equal(pool.chargeInserts.length, 1);
  assert.equal(pool.chargeInserts[0].amountPaise, 3000);
});

test("D3 Pharmacy Dispense: insufficient stock returns 409 and creates no finance event", async () => {
  const pool = makeMockPool({ stockQty: 1 });
  const app = makeApp(pool, "Pharmacy");
  const r = await post(app, "/api/d3/pharmacy/dispense", {
    patientId: "PT-1",
    encounterId: "ENC-1",
    stockId: "STK-1",
    quantity: 5,
  });
  assert.equal(r.status, 409);
  assert.equal(pool.chargeInserts.length, 0);
});

test("D3 Pharmacy Dispense: internal stock transfer creates zero patient charges", async () => {
  const pool = makeMockPool({ stockQty: 10 });
  const app = makeApp(pool, "Pharmacy");
  const r = await post(app, "/api/d3/pharmacy/dispense", {
    patientId: "PT-1",
    encounterId: "ENC-1",
    stockId: "STK-1",
    quantity: 2,
    isInternalTransfer: true,
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.financeEvent.action, "skipped");
  assert.equal(pool.chargeInserts.length, 0);
});

test("D3 Pharmacy Dispense: unauthorized role is rejected with 403", async () => {
  const pool = makeMockPool({ stockQty: 10 });
  const app = makeApp(pool, "Security");
  const r = await post(app, "/api/d3/pharmacy/dispense", {
    patientId: "PT-1",
    encounterId: "ENC-1",
    stockId: "STK-1",
    quantity: 1,
  });
  assert.equal(r.status, 403);
  assert.equal(pool.chargeInserts.length, 0);
});
