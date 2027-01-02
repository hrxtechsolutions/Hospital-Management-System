import crypto from "node:crypto";
import express from "express";

const SANDBOX_SECRET = process.env.D5_SANDBOX_WEBHOOK_SECRET || "niramio-sandbox-only-secret";

export function signSandboxPayload(payloadString, secret = SANDBOX_SECRET) {
  return crypto.createHmac("sha256", secret).update(payloadString).digest("hex");
}

export function verifySandboxSignature(payloadString, signature, secret = SANDBOX_SECRET) {
  if (!signature || typeof signature !== "string") return false;
  const expected = signSandboxPayload(payloadString, secret);
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function reconcileCashierRecords({ invoices = [], payments = [], ledgerEntries = [], shifts = [] }) {
  const exceptions = [];
  const seenProviderTx = new Set();
  for (const p of payments) {
    if (p.reference_no) {
      if (seenProviderTx.has(p.reference_no)) {
        exceptions.push({ type: "DUPLICATE_PAYMENT_REF", ref: p.reference_no, paymentId: p.id });
      }
      seenProviderTx.add(p.reference_no);
    }
    const hasLedger = ledgerEntries.some((l) => l.reference_id === p.id);
    if (!hasLedger) {
      exceptions.push({ type: "MISSING_LEDGER_ENTRY", paymentId: p.id });
    }
  }
  for (const inv of invoices) {
    const paidSum = payments.filter((p) => p.invoice_id === inv.id && p.status === "Completed").reduce((s, p) => s + Number(p.amount_paise || 0), 0);
    if (paidSum !== Number(inv.paid_paise || 0)) {
      exceptions.push({ type: "INVOICE_BALANCE_MISMATCH", invoiceId: inv.id, expectedPaidPaise: paidSum, recordedPaidPaise: inv.paid_paise });
    }
  }
  for (const sh of shifts) {
    if (sh.status === "Closed" && Number(sh.cash_difference_paise || 0) !== 0) {
      exceptions.push({ type: "SHIFT_CASH_VARIANCE", shiftId: sh.id, differencePaise: sh.cash_difference_paise });
    }
  }
  return { ok: exceptions.length === 0, exceptionCount: exceptions.length, exceptions };
}

export function createD504Router(pool, verifySessionToken) {
  const router = express.Router();

  function requireAuth(allowedRoles) {
    return (req, res, next) => {
      const session = verifySessionToken ? verifySessionToken(req.headers.cookie) : null;
      if (!session || !session.role) {
        return res.status(401).json({ ok: false, error: "Authentication required" });
      }
      const role = String(session.role).trim();
      if (role !== "Admin" && !allowedRoles.includes(role)) {
        return res.status(403).json({ ok: false, error: `Role '${role}' not authorized` });
      }
      if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method) && !req.path.startsWith("/payment-callbacks/")) {
        const csrfHeader = String(req.headers["x-csrf-token"] || "");
        if (!csrfHeader || csrfHeader !== String(session.csrf || "")) {
          return res.status(403).json({ ok: false, error: "Invalid or missing CSRF token" });
        }
      }
      req.hmsRole = role;
      req.hmsUser = session.email || session.userId || role;
      next();
    };
  }

  // 1. Patient Deposits
  router.get("/deposits", requireAuth(["Cashier", "Finance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_patient_deposits ORDER BY created_at DESC LIMIT 100`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/deposits", requireAuth(["Cashier", "Finance"]), async (req, res) => {
    const { patientId, amountPaise, method = "Cash", referenceNo } = req.body || {};
    if (!patientId || !Number.isInteger(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({ ok: false, error: "patientId and positive integer amountPaise required" });
    }
    const id = `DEP-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_patient_deposits (id, patient_id, amount_paise, remaining_paise, method, reference_no, created_by)
       VALUES ($1,$2,$3,$3,$4,$5,$6)`,
      [id, patientId, amountPaise, method, referenceNo || null, req.hmsUser],
    );
    res.status(201).json({ ok: true, id, amountPaise });
  });

  // 2. Credit Notes
  router.get("/credit-notes", requireAuth(["Cashier", "Finance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_credit_notes ORDER BY created_at DESC LIMIT 100`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/credit-notes", requireAuth(["Finance", "Admin"]), async (req, res) => {
    const { invoiceId, amountPaise, reason } = req.body || {};
    if (!invoiceId || !Number.isInteger(amountPaise) || amountPaise <= 0 || !reason) {
      return res.status(400).json({ ok: false, error: "invoiceId, positive integer amountPaise, and reason required" });
    }
    const inv = await pool.query(`SELECT * FROM d5_invoices WHERE id = $1`, [invoiceId]);
    if (!inv.rows.length) return res.status(404).json({ ok: false, error: "Invoice not found" });
    const remaining = Number(inv.rows[0].total_paise) - Number(inv.rows[0].paid_paise || 0);
    if (amountPaise > remaining) {
      return res.status(400).json({ ok: false, error: "Credit note exceeds eligible remaining invoice balance" });
    }
    const id = `CN-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_credit_notes (id, invoice_id, patient_id, amount_paise, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, invoiceId, inv.rows[0].patient_id, amountPaise, reason, req.hmsUser],
    );
    await pool.query(`UPDATE d5_invoices SET discount_paise = discount_paise + $1, total_paise = GREATEST(0, total_paise - $1) WHERE id = $2`, [amountPaise, invoiceId]);
    res.status(201).json({ ok: true, id });
  });

  // 3. Receipts
  router.get("/receipts", requireAuth(["Cashier", "Finance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_receipts ORDER BY issued_at DESC LIMIT 100`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/receipts", requireAuth(["Cashier", "Finance"]), async (req, res) => {
    const { invoiceId, paymentId, patientId, method, amountPaise, previousBalancePaise, remainingBalancePaise, referenceNo } = req.body || {};
    if (!invoiceId || !patientId || !method || !Number.isInteger(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({ ok: false, error: "invoiceId, patientId, method, and positive integer amountPaise required" });
    }
    const id = `RCPT-${Date.now()}`;
    const receiptNo = `RCP-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_receipts (id, receipt_no, invoice_id, payment_id, patient_id, method, amount_paise, previous_balance_paise, remaining_balance_paise, reference_no, cashier_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, receiptNo, invoiceId, paymentId || null, patientId, method, amountPaise, previousBalancePaise ?? amountPaise, remainingBalancePaise ?? 0, referenceNo || null, req.hmsUser],
    );
    res.status(201).json({ ok: true, id, receiptNo });
  });

  // 4. Sandbox-Only Payment Intents & Callbacks (Real payment processing disabled)
  router.post("/payment-intents", requireAuth(["Cashier", "Finance"]), async (req, res) => {
    const { invoiceId, amountPaise, idempotencyKey } = req.body || {};
    if (!invoiceId || !Number.isInteger(amountPaise) || amountPaise <= 0 || !idempotencyKey) {
      return res.status(400).json({ ok: false, error: "invoiceId, positive integer amountPaise, and idempotencyKey required" });
    }
    const inv = await pool.query(`SELECT * FROM d5_invoices WHERE id = $1`, [invoiceId]);
    if (!inv.rows.length) return res.status(404).json({ ok: false, error: "Invoice not found" });
    const id = `PI-${Date.now()}`;
    try {
      await pool.query(
        `INSERT INTO d5_payment_intents (id, invoice_id, patient_id, amount_paise, provider, idempotency_key, status)
         VALUES ($1,$2,$3,$4,'SANDBOX',$5,'Pending')`,
        [id, invoiceId, inv.rows[0].patient_id, amountPaise, idempotencyKey],
      );
      res.status(201).json({ ok: true, id, provider: "SANDBOX", status: "Pending" });
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ ok: false, error: "Duplicate idempotencyKey" });
      throw err;
    }
  });

  router.post("/payment-callbacks/sandbox", async (req, res) => {
    const sig = String(req.headers["x-sandbox-signature"] || "");
    const raw = JSON.stringify(req.body || {});
    if (!verifySandboxSignature(raw, sig)) {
      return res.status(401).json({ ok: false, error: "Invalid sandbox callback signature" });
    }
    const { intentId, providerTxId, amountPaise, currency = "INR", status } = req.body || {};
    if (!intentId || !providerTxId || currency !== "INR" || !Number.isInteger(amountPaise)) {
      return res.status(400).json({ ok: false, error: "Invalid callback payload" });
    }
    const intentRes = await pool.query(`SELECT * FROM d5_payment_intents WHERE id = $1`, [intentId]);
    if (!intentRes.rows.length) return res.status(404).json({ ok: false, error: "Payment intent not found" });
    const intent = intentRes.rows[0];
    if (intent.status === "Succeeded") {
      return res.status(200).json({ ok: true, action: "duplicate_ignored", intentId });
    }
    if (Number(intent.amount_paise) !== amountPaise) {
      return res.status(400).json({ ok: false, error: "Callback amount mismatch" });
    }
    if (status !== "Succeeded") {
      await pool.query(`UPDATE d5_payment_intents SET status = 'Failed', updated_at = NOW() WHERE id = $1`, [intentId]);
      return res.json({ ok: true, status: "Failed" });
    }
    const payId = `PAY-SBX-${Date.now()}`;
    await pool.query(`UPDATE d5_payment_intents SET status = 'Succeeded', provider_tx_id = $1, updated_at = NOW() WHERE id = $2`, [providerTxId, intentId]);
    await pool.query(
      `INSERT INTO d5_payments (id, invoice_id, amount_paise, method, reference_no, status) VALUES ($1,$2,$3,'Sandbox',$4,'Completed')`,
      [payId, intent.invoice_id, amountPaise, providerTxId],
    );
    await pool.query(
      `INSERT INTO d5_ledger_entries (id, tx_group_id, entry_type, account_code, amount_paise, reference_type, reference_id, description)
       VALUES ($1,$2,'DEBIT','1010-CASH-BANK',$3,'PAYMENT',$4,'Sandbox callback payment')`,
      [`LE-SBX-${Date.now()}`, `TXG-${Date.now()}`, amountPaise, payId],
    );
    res.json({ ok: true, action: "settled", paymentId: payId });
  });

  // 5. Cashier Shifts
  router.get("/shifts", requireAuth(["Cashier", "Finance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_cashier_shifts ORDER BY opened_at DESC LIMIT 50`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/shifts/open", requireAuth(["Cashier", "Finance"]), async (req, res) => {
    const { openingCashPaise = 0 } = req.body || {};
    if (!Number.isInteger(openingCashPaise) || openingCashPaise < 0) {
      return res.status(400).json({ ok: false, error: "Non-negative integer openingCashPaise required" });
    }
    const id = `SHF-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_cashier_shifts (id, cashier_id, opening_cash_paise, expected_cash_paise, status) VALUES ($1,$2,$3,$3,'Open')`,
      [id, req.hmsUser, openingCashPaise],
    );
    res.status(201).json({ ok: true, id, status: "Open" });
  });

  router.post("/shifts/:id/close", requireAuth(["Cashier", "Finance"]), async (req, res) => {
    const { actualCashPaise } = req.body || {};
    if (!Number.isInteger(actualCashPaise) || actualCashPaise < 0) {
      return res.status(400).json({ ok: false, error: "Non-negative integer actualCashPaise required" });
    }
    const cur = await pool.query(`SELECT * FROM d5_cashier_shifts WHERE id = $1`, [req.params.id]);
    if (!cur.rows.length) return res.status(404).json({ ok: false, error: "Shift not found" });
    if (cur.rows[0].status === "Closed") return res.status(409).json({ ok: false, error: "Shift already closed" });
    const diff = actualCashPaise - Number(cur.rows[0].expected_cash_paise || 0);
    await pool.query(
      `UPDATE d5_cashier_shifts SET actual_cash_paise = $1, cash_difference_paise = $2, status = 'Closed', closed_at = NOW() WHERE id = $3`,
      [actualCashPaise, diff, req.params.id],
    );
    res.json({ ok: true, id: req.params.id, status: "Closed", cashDifferencePaise: diff });
  });

  // 6. Reconciliation Engine
  router.get("/reconciliation", requireAuth(["Cashier", "Finance"]), async (_req, res) => {
    const [inv, pay, led, sh] = await Promise.all([
      pool.query(`SELECT id, paid_paise FROM d5_invoices LIMIT 200`),
      pool.query(`SELECT id, invoice_id, amount_paise, reference_no, status FROM d5_payments LIMIT 200`),
      pool.query(`SELECT id, reference_id FROM d5_ledger_entries LIMIT 200`),
      pool.query(`SELECT id, status, cash_difference_paise FROM d5_cashier_shifts LIMIT 50`),
    ]);
    const report = reconcileCashierRecords({
      invoices: inv.rows,
      payments: pay.rows,
      ledgerEntries: led.rows,
      shifts: sh.rows,
    });
    res.json(report);
  });

  return router;
}
