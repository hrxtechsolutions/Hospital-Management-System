import express from "express";

export function createD501Router(pool, verifySessionToken) {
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
      if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method)) {
        const csrfHeader = String(req.headers["x-csrf-token"] || "");
        if (!csrfHeader || csrfHeader !== String(session.csrf || "")) {
          return res.status(403).json({ ok: false, error: "Invalid or missing CSRF token" });
        }
      }
      req.hmsRole = role;
      next();
    };
  }

  // 1. Tariffs
  router.get("/tariffs", requireAuth(["Finance", "Cashier", "Insurance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_tariffs ORDER BY service_code`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/tariffs", requireAuth(["Finance"]), async (req, res) => {
    const { serviceCode, serviceName, amountPaise } = req.body || {};
    if (!serviceCode || !serviceName || amountPaise === undefined || amountPaise < 0) {
      return res.status(400).json({ ok: false, error: "serviceCode, serviceName, and non-negative amountPaise required" });
    }
    const id = `TRF-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_tariffs (id, service_code, service_name, amount_paise) VALUES ($1,$2,$3,$4)`,
      [id, serviceCode, serviceName, amountPaise],
    );
    res.json({ ok: true, id });
  });

  // 2. Charge Event Engine (approved events only, auto-tariff lookup, duplicate source prevented)
  router.post("/charges", requireAuth(["Finance", "Cashier", "Pharmacy"]), async (req, res) => {
    const { encounterId, sourceId, sourceType, patientId, tariffId, serviceCode, amountPaise, eventApproved } = req.body || {};
    if (eventApproved !== true) {
      return res.status(400).json({ ok: false, error: "Only approved billable events can generate charges" });
    }
    if (!encounterId || !sourceId || !sourceType || !patientId) {
      return res.status(400).json({ ok: false, error: "encounterId, sourceId, sourceType, and patientId required" });
    }
    try {
      let resolvedTariffId = tariffId || null;
      let resolvedAmount = amountPaise;
      if (resolvedAmount === undefined && (tariffId || serviceCode)) {
        const tRes = await pool.query(
          `SELECT id, amount_paise FROM d5_tariffs WHERE is_active = TRUE AND (id = $1 OR service_code = $2) AND effective_from <= CURRENT_DATE AND (effective_to IS NULL OR effective_to >= CURRENT_DATE) LIMIT 1`,
          [tariffId || null, serviceCode || null],
        );
        if (!tRes.rowCount) {
          return res.status(404).json({ ok: false, error: "Active tariff not found" });
        }
        resolvedTariffId = tRes.rows[0].id;
        resolvedAmount = tRes.rows[0].amount_paise;
      }
      if (resolvedAmount === undefined || resolvedAmount < 0) {
        return res.status(400).json({ ok: false, error: "Valid amountPaise or active tariff required" });
      }
      const id = `CHG-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_charge_events (id, encounter_id, source_id, source_type, patient_id, tariff_id, amount_paise)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, encounterId, sourceId, sourceType, patientId, resolvedTariffId, resolvedAmount],
      );
      res.json({ ok: true, id, amountPaise: resolvedAmount, tariffId: resolvedTariffId });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ ok: false, error: "Duplicate charge for sourceType + sourceId" });
      }
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 3. Invoices & Invoice Lines
  router.post("/invoices", requireAuth(["Cashier", "Finance"]), async (req, res) => {
    const { patientId, encounterId, chargeEventIds, discountPaise = 0, taxPaise = 0 } = req.body || {};
    if (!patientId || !encounterId || !Array.isArray(chargeEventIds) || chargeEventIds.length === 0) {
      return res.status(400).json({ ok: false, error: "patientId, encounterId, and chargeEventIds required" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const charges = await client.query(`SELECT id, source_type, amount_paise FROM d5_charge_events WHERE id = ANY($1::text[])`, [chargeEventIds]);
      const subtotal = charges.rows.reduce((s, c) => s + Number(c.amount_paise), 0);
      const total = Math.max(0, subtotal - Number(discountPaise) + Number(taxPaise));
      const invId = `INV-${Date.now()}`;
      await client.query(
        `INSERT INTO d5_invoices (id, patient_id, encounter_id, subtotal_paise, discount_paise, tax_paise, total_paise)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [invId, patientId, encounterId, subtotal, discountPaise, taxPaise, total],
      );
      for (const c of charges.rows) {
        await client.query(
          `INSERT INTO d5_invoice_lines (id, invoice_id, charge_event_id, description, amount_paise) VALUES ($1,$2,$3,$4,$5)`,
          [`INVL-${Date.now()}-${Math.floor(Math.random() * 1000)}`, invId, c.id, c.source_type, c.amount_paise],
        );
      }
      await client.query("COMMIT");
      res.json({ ok: true, id: invId, totalPaise: total });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // 4. Financial Clearance (independent of clinical disposition & bed status)
  router.post("/clearances", requireAuth(["Cashier", "Finance", "Insurance"]), async (req, res) => {
    const { encounterId, patientId, status, notes } = req.body || {};
    if (!encounterId || !patientId || !["Pending", "Partially Cleared", "Cleared", "Exception"].includes(status)) {
      return res.status(400).json({ ok: false, error: "Valid encounterId, patientId, and status required" });
    }
    const id = `CLR-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_financial_clearances (id, encounter_id, patient_id, status, notes)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (encounter_id) DO UPDATE SET status = EXCLUDED.status, notes = EXCLUDED.notes, updated_at = NOW()`,
      [id, encounterId, patientId, status, notes || null],
    );
    res.json({ ok: true, status });
  });

  // 5. Meal Contracts
  router.get("/meal-contracts", requireAuth(["Dietitian", "Kitchen", "Finance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_meal_contracts ORDER BY created_at DESC`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/meal-contracts", requireAuth(["Kitchen", "Finance"]), async (req, res) => {
    const { vendorName, mealPlan, unitPricePaise, validFrom, validTo } = req.body || {};
    if (!vendorName || !mealPlan || unitPricePaise === undefined || !validFrom || !validTo) {
      return res.status(400).json({ ok: false, error: "vendorName, mealPlan, unitPricePaise, validFrom, and validTo required" });
    }
    const id = `MCT-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_meal_contracts (id, vendor_name, meal_plan, unit_price_paise, valid_from, valid_to) VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, vendorName, mealPlan, unitPricePaise, validFrom, validTo],
    );
    res.json({ ok: true, id });
  });

  // 6. Unified Facility Work Orders
  router.get("/work-orders", requireAuth(["Housekeeping", "Laundry", "Maintenance", "Logistics"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_facility_work_orders ORDER BY created_at DESC`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/work-orders", requireAuth(["Housekeeping", "Laundry", "Maintenance", "Logistics", "Nurse"]), async (req, res) => {
    const { department, sourceModule, sourceId, title, priority, assignedTo } = req.body || {};
    if (!department || !sourceModule || !title) {
      return res.status(400).json({ ok: false, error: "department, sourceModule, and title required" });
    }
    const id = `WO-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_facility_work_orders (id, department, source_module, source_id, title, priority, assigned_to) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, department, sourceModule, sourceId || null, title, priority || "Normal", assignedTo || null],
    );
    res.json({ ok: true, id });
  });

  // 7. Payers CRUD
  router.get("/payers", requireAuth(["Finance", "Cashier", "Insurance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_payers ORDER BY created_at DESC`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/payers", requireAuth(["Finance", "Insurance"]), async (req, res) => {
    const { payerType, name, policyCode } = req.body || {};
    if (!payerType || !name) {
      return res.status(400).json({ ok: false, error: "payerType and name are required" });
    }
    const id = `PAYER-${Date.now()}`;
    await pool.query(`INSERT INTO d5_payers (id, payer_type, name, policy_code) VALUES ($1,$2,$3,$4)`, [
      id,
      payerType,
      name,
      policyCode || null,
    ]);
    res.json({ ok: true, id });
  });

  // 8. Invoice Retrieval & List
  router.get("/invoices", requireAuth(["Cashier", "Finance", "Insurance"]), async (_req, res) => {
    const inv = await pool.query(`SELECT * FROM d5_invoices ORDER BY created_at DESC LIMIT 50`);
    res.json({ ok: true, items: inv.rows });
  });

  router.get("/invoices/:id", requireAuth(["Cashier", "Finance", "Insurance"]), async (req, res) => {
    const inv = await pool.query(`SELECT * FROM d5_invoices WHERE id = $1`, [req.params.id]);
    if (!inv.rowCount) return res.status(404).json({ ok: false, error: "Invoice not found" });
    const lines = await pool.query(`SELECT * FROM d5_invoice_lines WHERE invoice_id = $1`, [req.params.id]);
    res.json({ ok: true, invoice: inv.rows[0], lines: lines.rows });
  });

  // 9. Payments & Balanced Double-Entry Ledger Posting (Integer Paise)
  router.post("/payments", requireAuth(["Cashier", "Finance"]), async (req, res) => {
    const { invoiceId, payerId, amountPaise, method, referenceNo } = req.body || {};
    if (!invoiceId || !amountPaise || amountPaise <= 0 || !method) {
      return res.status(400).json({ ok: false, error: "invoiceId, positive amountPaise, and method are required" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const invRes = await client.query(`SELECT id, total_paise, paid_paise FROM d5_invoices WHERE id = $1 FOR UPDATE`, [invoiceId]);
      if (!invRes.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Invoice not found" });
      }
      const inv = invRes.rows[0];
      const newPaid = Number(inv.paid_paise) + Number(amountPaise);
      if (newPaid > Number(inv.total_paise)) {
        await client.query("ROLLBACK");
        return res.status(400).json({ ok: false, error: "Payment exceeds invoice balance" });
      }
      const status = newPaid >= Number(inv.total_paise) ? "Paid" : "Partial";
      await client.query(`UPDATE d5_invoices SET paid_paise = $1, status = $2, payer_id = COALESCE($3, payer_id) WHERE id = $4`, [
        newPaid,
        status,
        payerId || null,
        invoiceId,
      ]);
      const payId = `PAY-${Date.now()}`;
      await client.query(
        `INSERT INTO d5_payments (id, invoice_id, payer_id, amount_paise, method, reference_no) VALUES ($1,$2,$3,$4,$5,$6)`,
        [payId, invoiceId, payerId || null, amountPaise, method, referenceNo || null],
      );
      const txGroup = `TXG-${Date.now()}`;
      await client.query(
        `INSERT INTO d5_ledger_entries (id, tx_group_id, entry_type, account_code, amount_paise, reference_type, reference_id, description)
         VALUES ($1,$2,'DEBIT','1010-CASH-BANK',$3,'PAYMENT',$4,$5),
                ($6,$2,'CREDIT','1200-AR',$3,'PAYMENT',$4,$5)`,
        [`LE-D-${Date.now()}`, txGroup, amountPaise, payId, `Payment for ${invoiceId}`, `LE-C-${Date.now()}`],
      );
      await client.query("COMMIT");
      res.json({ ok: true, paymentId: payId, txGroupId: txGroup, status, paidPaise: newPaid });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // 10. Charge Reversal (no deletion)
  router.post("/charges/:id/reverse", requireAuth(["Finance"]), async (req, res) => {
    const r = await pool.query(`UPDATE d5_charge_events SET status = 'Reversed' WHERE id = $1 AND status <> 'Reversed' RETURNING id`, [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ ok: false, error: "Charge not found or already reversed" });
    res.json({ ok: true, id: req.params.id, status: "Reversed" });
  });

  // 11. Ledger Summary (Debits vs Credits)
  router.get("/ledger", requireAuth(["Finance", "Cashier"]), async (_req, res) => {
    const entries = await pool.query(`SELECT * FROM d5_ledger_entries ORDER BY created_at DESC LIMIT 100`);
    const totals = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount_paise ELSE 0 END), 0)::int AS total_debits_paise,
         COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount_paise ELSE 0 END), 0)::int AS total_credits_paise
       FROM d5_ledger_entries`,
    );
    res.json({ ok: true, totals: totals.rows[0], entries: entries.rows });
  });

  return router;
}
