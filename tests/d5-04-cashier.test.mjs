import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  createD504Router,
  signSandboxPayload,
  reconcileCashierRecords,
} from "../server/d5-04-routes.mjs";

function makeMockPool() {
  const intents = new Map();
  const payments = [];
  const ledger = [];
  const shifts = new Map();
  return {
    payments,
    ledger,
    async query(sql, params) {
      if (sql.includes("FROM d5_invoices WHERE id")) {
        return { rows: [{ id: params[0], patient_id: "PT-1", total_paise: 100000, paid_paise: 0 }] };
      }
      if (sql.includes("INSERT INTO d5_payment_intents")) {
        if ([...intents.values()].some((i) => i.idempotency_key === params[3])) {
          const e = new Error("dup");
          e.code = "23505";
          throw e;
        }
        intents.set(params[0], { id: params[0], invoice_id: params[1], patient_id: params[2], amount_paise: params[3], idempotency_key: params[4], status: "Pending" });
      }
      if (sql.includes("FROM d5_payment_intents WHERE id")) {
        const i = intents.get(params[0]);
        return { rows: i ? [i] : [] };
      }
      if (sql.includes("UPDATE d5_payment_intents SET status = 'Succeeded'")) {
        const i = intents.get(params[1]);
        if (i) {
          i.status = "Succeeded";
          i.provider_tx_id = params[0];
        }
      }
      if (sql.includes("INSERT INTO d5_payments")) payments.push({ id: params[0], invoice_id: params[1], amount_paise: params[2], reference_no: params[3], status: "Completed" });
      if (sql.includes("INSERT INTO d5_ledger_entries")) ledger.push({ id: params[0], reference_id: params[3] });
      if (sql.includes("INSERT INTO d5_cashier_shifts")) shifts.set(params[0], { id: params[0], expected_cash_paise: params[2], status: "Open" });
      if (sql.includes("FROM d5_cashier_shifts WHERE id")) {
        const s = shifts.get(params[0]);
        return { rows: s ? [s] : [] };
      }
      if (sql.includes("UPDATE d5_cashier_shifts")) {
        const s = shifts.get(params[2]);
        if (s) {
          s.status = "Closed";
          s.cash_difference_paise = params[1];
        }
      }
      return { rows: [] };
    },
  };
}

function makeApp(pool, role = "Cashier") {
  const app = express();
  app.use(express.json());
  const verifySessionToken = (cookie) => (cookie && cookie.includes("valid=1") ? { role, csrf: "csrf-ok", email: "cashier@test.local" } : null);
  app.use("/api/d5/v4", createD504Router(pool, verifySessionToken));
  return app;
}

async function post(app, path, body, headers = { Cookie: "valid=1", "x-csrf-token": "csrf-ok" }) {
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

test("D5-04: Sandbox payment intent & signed callback settle once and ignore duplicates/replays", async () => {
  const pool = makeMockPool();
  const app = makeApp(pool, "Cashier");

  const intent = await post(app, "/api/d5/v4/payment-intents", { invoiceId: "INV-1", amountPaise: 50000, idempotencyKey: "IDEM-1" });
  assert.equal(intent.status, 201);

  const cbPayload = { intentId: intent.body.id, providerTxId: "SBX-TX-1", amountPaise: 50000, currency: "INR", status: "Succeeded" };
  const badSig = await post(app, "/api/d5/v4/payment-callbacks/sandbox", cbPayload, { "x-sandbox-signature": "invalid" });
  assert.equal(badSig.status, 401);

  const sig = signSandboxPayload(JSON.stringify(cbPayload));
  const okCb = await post(app, "/api/d5/v4/payment-callbacks/sandbox", cbPayload, { "x-sandbox-signature": sig });
  assert.equal(okCb.status, 200);
  assert.equal(okCb.body.action, "settled");
  assert.equal(pool.ledger.length, 1);

  const replayCb = await post(app, "/api/d5/v4/payment-callbacks/sandbox", cbPayload, { "x-sandbox-signature": sig });
  assert.equal(replayCb.status, 200);
  assert.equal(replayCb.body.action, "duplicate_ignored");
  assert.equal(pool.ledger.length, 1);
});

test("D5-04: Shift open, close, and prevent modifying closed shift", async () => {
  const pool = makeMockPool();
  const app = makeApp(pool, "Cashier");

  const open = await post(app, "/api/d5/v4/shifts/open", { openingCashPaise: 10000 });
  assert.equal(open.status, 201);

  const close = await post(app, `/api/d5/v4/shifts/${open.body.id}/close`, { actualCashPaise: 10000 });
  assert.equal(close.status, 200);
  assert.equal(close.body.cashDifferencePaise, 0);

  const reclose = await post(app, `/api/d5/v4/shifts/${open.body.id}/close`, { actualCashPaise: 9000 });
  assert.equal(reclose.status, 409);
});

test("D5-04: Reconciliation engine detects missing ledger entries and cash variance", () => {
  const res = reconcileCashierRecords({
    invoices: [{ id: "INV-1", paid_paise: 50000 }],
    payments: [{ id: "PAY-1", invoice_id: "INV-1", amount_paise: 50000, reference_no: "REF-1", status: "Completed" }],
    ledgerEntries: [],
    shifts: [{ id: "SHF-1", status: "Closed", cash_difference_paise: -500 }],
  });
  assert.equal(res.ok, false);
  assert.equal(res.exceptionCount, 2);
});
