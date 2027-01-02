import express from "express";
import { dispatchFinanceEvent } from "./d5-event-hooks.mjs";

/** Integer-paise line total: quantity * unitPricePaise */
export function calculateLineAmountPaise(quantity, unitPricePaise) {
  const q = Number(quantity);
  const p = Number(unitPricePaise);
  if (!Number.isInteger(q) || q <= 0 || !Number.isInteger(p) || p < 0) {
    throw new Error("Invalid integer quantity or unitPricePaise");
  }
  return q * p;
}

/** Integer-paise discount calculation (PERCENTAGE or FIXED) */
export function calculateDiscountPaise(originalPaise, discountType, discountValue) {
  const orig = Number(originalPaise);
  const val = Number(discountValue);
  if (!Number.isInteger(orig) || orig < 0 || !Number.isInteger(val) || val < 0) {
    throw new Error("Invalid integer discount inputs");
  }
  if (discountType === "PERCENTAGE") {
    if (val > 100) throw new Error("Percentage discount cannot exceed 100");
    return Math.round((orig * val) / 100);
  }
  if (discountType === "FIXED") {
    return Math.min(orig, val);
  }
  throw new Error("Unsupported discountType");
}

/** Integer-paise invoice reconciliation */
export function calculateInvoiceReconciliation({
  lines = [],
  packageAdjustmentPaise = 0,
  discountPaise = 0,
  taxPaise = 0,
  paidPaise = 0,
  refundedPaise = 0,
}) {
  const subtotalPaise = lines.reduce(
    (sum, l) => sum + calculateLineAmountPaise(l.quantity ?? 1, l.unitPricePaise ?? l.amountPaise ?? 0),
    0,
  );
  const netPayablePaise = Math.max(0, subtotalPaise - packageAdjustmentPaise - discountPaise + taxPaise);
  const netPaidPaise = Math.max(0, paidPaise - refundedPaise);
  const outstandingPaise = Math.max(0, netPayablePaise - netPaidPaise);
  return {
    subtotalPaise,
    packageAdjustmentPaise,
    discountPaise,
    taxPaise,
    netPayablePaise,
    paidPaise,
    refundedPaise,
    netPaidPaise,
    outstandingPaise,
  };
}

const DISCOUNT_APPROVAL_LIMITS_PAISE = {
  Cashier: 50000,    // Rs 500
  Finance: 500000,   // Rs 5,000
  Admin: Infinity,   // Unlimited
};

export function createD503Router(pool, verifySessionToken) {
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
      req.hmsUser = session.email || session.userId || role;
      next();
    };
  }

  // 1. Tariff Categories, History & Activation
  router.get("/tariffs/categories", requireAuth(["Finance", "Cashier", "Insurance"]), async (_req, res) => {
    const r = await pool.query(
      `SELECT DISTINCT COALESCE(category, 'General') AS category, COALESCE(subcategory, 'Standard') AS subcategory FROM d5_tariffs ORDER BY category, subcategory`,
    );
    res.json({ ok: true, items: r.rows });
  });

  router.get("/tariffs/:serviceCode/history", requireAuth(["Finance", "Cashier", "Insurance"]), async (req, res) => {
    const r = await pool.query(
      `SELECT * FROM d5_tariffs WHERE service_code = $1 ORDER BY version DESC, effective_from DESC`,
      [req.params.serviceCode],
    );
    res.json({ ok: true, items: r.rows });
  });

  router.patch("/tariffs/:id/status", requireAuth(["Finance"]), async (req, res) => {
    const { isActive } = req.body || {};
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ ok: false, error: "isActive boolean required" });
    }
    const r = await pool.query(
      `UPDATE d5_tariffs SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING id, is_active`,
      [isActive, req.params.id],
    );
    if (!r.rows.length) return res.status(404).json({ ok: false, error: "Tariff not found" });
    res.json({ ok: true, item: r.rows[0] });
  });

  // 2. OPD & IPD Charge Capture (idempotent via source_type + source_id)
  router.post("/opd/charges", requireAuth(["Finance", "Cashier", "Doctor", "Nurse"]), async (req, res) => {
    const { encounterId, sourceId, sourceType, patientId, serviceCode, serviceDate } = req.body || {};
    if (!encounterId || !sourceId || !sourceType || !patientId || !serviceCode) {
      return res.status(400).json({ ok: false, error: "encounterId, sourceId, sourceType, patientId, serviceCode required" });
    }
    const effDate = serviceDate || new Date().toISOString().slice(0, 10);
    const tRes = await pool.query(
      `SELECT id, version, amount_paise FROM d5_tariffs WHERE service_code = $1 AND is_active = TRUE AND effective_from <= $2::date AND (effective_to IS NULL OR effective_to >= $2::date) ORDER BY version DESC LIMIT 1`,
      [serviceCode, effDate],
    );
    if (!tRes.rows.length) return res.status(404).json({ ok: false, error: `No active tariff for ${serviceCode} on ${effDate}` });
    const tariff = tRes.rows[0];
    const id = `CHG-OPD-${Date.now()}`;
    try {
      await pool.query(
        `INSERT INTO d5_charge_events (id, encounter_id, source_id, source_type, patient_id, tariff_id, tariff_version, service_code, billing_type, amount_paise, original_amount_paise, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'OPD',$9,$9,'Posted')`,
        [id, encounterId, sourceId, sourceType, patientId, tariff.id, tariff.version || 1, serviceCode, tariff.amount_paise],
      );
      res.json({ ok: true, id, tariffId: tariff.id, tariffVersion: tariff.version || 1, amountPaise: tariff.amount_paise });
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ ok: false, error: "Duplicate OPD charge for source" });
      throw err;
    }
  });

  router.post("/ipd/charges", requireAuth(["Finance", "Cashier", "Nurse"]), async (req, res) => {
    const { encounterId, sourceId, sourceType, patientId, serviceCode, roomBedRef, periodStart, periodEnd } = req.body || {};
    if (!encounterId || !sourceId || !sourceType || !patientId || !serviceCode) {
      return res.status(400).json({ ok: false, error: "encounterId, sourceId, sourceType, patientId, serviceCode required" });
    }
    const effDate = periodStart || new Date().toISOString().slice(0, 10);
    const tRes = await pool.query(
      `SELECT id, version, amount_paise FROM d5_tariffs WHERE service_code = $1 AND is_active = TRUE AND effective_from <= $2::date AND (effective_to IS NULL OR effective_to >= $2::date) ORDER BY version DESC LIMIT 1`,
      [serviceCode, effDate],
    );
    if (!tRes.rows.length) return res.status(404).json({ ok: false, error: `No active tariff for ${serviceCode}` });
    const tariff = tRes.rows[0];
    const id = `CHG-IPD-${Date.now()}`;
    try {
      await pool.query(
        `INSERT INTO d5_charge_events (id, encounter_id, source_id, source_type, patient_id, tariff_id, tariff_version, service_code, billing_type, room_bed_ref, period_start, period_end, amount_paise, original_amount_paise, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IPD',$9,$10,$11,$12,$12,'Posted')`,
        [id, encounterId, sourceId, sourceType, patientId, tariff.id, tariff.version || 1, serviceCode, roomBedRef || null, periodStart || null, periodEnd || null, tariff.amount_paise],
      );
      res.json({ ok: true, id, tariffId: tariff.id, tariffVersion: tariff.version || 1, amountPaise: tariff.amount_paise });
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ ok: false, error: "Duplicate IPD charge for source/period" });
      throw err;
    }
  });

  // 3. Billing Estimates
  router.get("/estimates", requireAuth(["Finance", "Cashier", "Insurance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_estimates ORDER BY created_at DESC LIMIT 100`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/estimates", requireAuth(["Finance", "Cashier"]), async (req, res) => {
    const { estimateType, patientId, encounterId, packageId, items = [], discountPaise = 0, taxPaise = 0, validUntil } = req.body || {};
    if (!estimateType || !patientId) {
      return res.status(400).json({ ok: false, error: "estimateType and patientId required" });
    }
    const subtotalPaise = items.reduce((s, it) => s + calculateLineAmountPaise(it.quantity ?? 1, it.unitPricePaise ?? 0), 0);
    const totalPaise = Math.max(0, subtotalPaise - Number(discountPaise) + Number(taxPaise));
    const id = `EST-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_estimates (id, estimate_type, patient_id, encounter_id, package_id, items_json, subtotal_paise, discount_paise, tax_paise, total_paise, valid_until, status, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'Pending Approval',$12)`,
      [id, estimateType, patientId, encounterId || null, packageId || null, JSON.stringify(items), subtotalPaise, discountPaise, taxPaise, totalPaise, validUntil || null, req.hmsUser],
    );
    res.json({ ok: true, id, subtotalPaise, totalPaise, status: "Pending Approval" });
  });

  router.post("/estimates/:id/approve", requireAuth(["Finance", "Admin"]), async (req, res) => {
    const r = await pool.query(
      `UPDATE d5_estimates SET status = 'Approved', approved_by = $1 WHERE id = $2 AND status = 'Pending Approval' RETURNING *`,
      [req.hmsUser, req.params.id],
    );
    if (!r.rows.length) return res.status(404).json({ ok: false, error: "Estimate not found or not pending" });
    res.json({ ok: true, item: r.rows[0] });
  });

  router.post("/estimates/:id/convert", requireAuth(["Finance", "Cashier"]), async (req, res) => {
    const estRes = await pool.query(`SELECT * FROM d5_estimates WHERE id = $1`, [req.params.id]);
    if (!estRes.rows.length) return res.status(404).json({ ok: false, error: "Estimate not found" });
    const est = estRes.rows[0];
    if (est.status !== "Approved") return res.status(400).json({ ok: false, error: "Estimate must be Approved before conversion" });
    if (est.converted_invoice_id) return res.status(409).json({ ok: false, error: "Estimate already converted", invoiceId: est.converted_invoice_id });
    const invId = `INV-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_invoices (id, patient_id, encounter_id, subtotal_paise, discount_paise, tax_paise, total_paise, paid_paise, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,0,'Unpaid')`,
      [invId, est.patient_id, est.encounter_id || `ENC-${est.id}`, est.subtotal_paise, est.discount_paise, est.tax_paise, est.total_paise],
    );
    await pool.query(`UPDATE d5_estimates SET status = 'Converted', converted_invoice_id = $1 WHERE id = $2`, [invId, est.id]);
    res.json({ ok: true, invoiceId: invId });
  });

  // 4. Packages & Package-based Invoices
  router.get("/packages", requireAuth(["Finance", "Cashier", "Insurance"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_packages ORDER BY package_code, version DESC`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/packages", requireAuth(["Finance"]), async (req, res) => {
    const { packageCode, name, applicability = "BOTH", pricePaise, includedServices = [], excludedServices = [], effectiveFrom } = req.body || {};
    if (!packageCode || !name || !Number.isInteger(pricePaise) || pricePaise < 0) {
      return res.status(400).json({ ok: false, error: "packageCode, name, and integer pricePaise required" });
    }
    const verRes = await pool.query(`SELECT COALESCE(MAX(version), 0) + 1 AS next_ver FROM d5_packages WHERE package_code = $1`, [packageCode]);
    const version = verRes.rows[0].next_ver;
    const id = `PKG-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_packages (id, package_code, name, applicability, version, price_paise, included_services_json, excluded_services_json, effective_from, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)`,
      [id, packageCode, name, applicability, version, pricePaise, JSON.stringify(includedServices), JSON.stringify(excludedServices), effectiveFrom || new Date().toISOString().slice(0, 10)],
    );
    res.json({ ok: true, id, version });
  });

  // 5. Discounts & Overrides (RBAC limits + mandatory reason)
  router.get("/discounts", requireAuth(["Finance", "Cashier", "Admin"]), async (_req, res) => {
    const r = await pool.query(`SELECT * FROM d5_discount_approvals ORDER BY created_at DESC LIMIT 100`);
    res.json({ ok: true, items: r.rows });
  });

  router.post("/discounts", requireAuth(["Finance", "Cashier"]), async (req, res) => {
    const { targetType, targetId, discountType, discountValue, originalAmountPaise, reason } = req.body || {};
    if (!targetType || !targetId || !discountType || !reason) {
      return res.status(400).json({ ok: false, error: "targetType, targetId, discountType, and reason required" });
    }
    const discountPaise = calculateDiscountPaise(originalAmountPaise, discountType, discountValue);
    const finalAmountPaise = Math.max(0, Number(originalAmountPaise) - discountPaise);
    const id = `DISC-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_discount_approvals (id, target_type, target_id, discount_type, discount_value, original_amount_paise, discount_paise, final_amount_paise, reason, requested_by, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Pending')`,
      [id, targetType, targetId, discountType, discountValue, originalAmountPaise, discountPaise, finalAmountPaise, reason, req.hmsUser],
    );
    res.json({ ok: true, id, discountPaise, finalAmountPaise, status: "Pending" });
  });

  router.post("/discounts/:id/decision", requireAuth(["Cashier", "Finance", "Admin"]), async (req, res) => {
    const { decision } = req.body || {};
    if (!["Approved", "Rejected"].includes(decision)) {
      return res.status(400).json({ ok: false, error: "decision must be Approved or Rejected" });
    }
    const cur = await pool.query(`SELECT * FROM d5_discount_approvals WHERE id = $1`, [req.params.id]);
    if (!cur.rows.length) return res.status(404).json({ ok: false, error: "Discount request not found" });
    const row = cur.rows[0];
    const limit = DISCOUNT_APPROVAL_LIMITS_PAISE[req.hmsRole] ?? 0;
    if (decision === "Approved" && row.discount_paise > limit) {
      return res.status(403).json({ ok: false, error: `Role '${req.hmsRole}' approval limit (${limit} paise) exceeded` });
    }
    const upd = await pool.query(
      `UPDATE d5_discount_approvals SET status = $1, approved_by = $2, decided_at = NOW() WHERE id = $3 RETURNING *`,
      [decision, req.hmsUser, req.params.id],
    );
    res.json({ ok: true, item: upd.rows[0] });
  });

  // 6. Invoice Reconciliation
  router.get("/invoices/:id/reconciliation", requireAuth(["Finance", "Cashier", "Insurance"]), async (req, res) => {
    const invRes = await pool.query(`SELECT * FROM d5_invoices WHERE id = $1`, [req.params.id]);
    if (!invRes.rows.length) return res.status(404).json({ ok: false, error: "Invoice not found" });
    const inv = invRes.rows[0];
    const linesRes = await pool.query(`SELECT * FROM d5_invoice_lines WHERE invoice_id = $1`, [inv.id]);
    const rec = calculateInvoiceReconciliation({
      lines: linesRes.rows.map((l) => ({ quantity: l.quantity || 1, unitPricePaise: l.unit_price_paise || l.amount_paise })),
      packageAdjustmentPaise: inv.package_adjustment_paise || 0,
      discountPaise: inv.discount_paise || 0,
      taxPaise: inv.tax_paise || 0,
      paidPaise: inv.paid_paise || 0,
    });
    res.json({ ok: true, invoiceId: inv.id, reconciliation: rec });
  });

  // 7. Department-Scoped Finance Summary (for Lab, OPD, IPD, Radiology, Pharmacy, OT, Emergency, Nursing)
  router.get(
    "/department-finance",
    requireAuth(["Finance", "Cashier", "Admin", "Lab", "Doctor", "Nurse", "Pharmacy", "Radiology"]),
    async (req, res) => {
      const department = String(req.query.department || "Lab").trim();
      const chargesRes = await pool.query(
        `SELECT * FROM d5_charge_events WHERE LOWER(source_type) LIKE LOWER($1) OR LOWER(COALESCE(billing_type, '')) = LOWER($2) ORDER BY created_at DESC LIMIT 100`,
        [`%${department}%`, department],
      );
      const tariffsRes = await pool.query(
        `SELECT * FROM d5_tariffs WHERE is_active = TRUE AND (LOWER(COALESCE(category, '')) LIKE LOWER($1) OR LOWER(service_name) LIKE LOWER($1)) ORDER BY service_code LIMIT 50`,
        [`%${department}%`],
      );
      const totalChargesPaise = chargesRes.rows.reduce((s, r) => s + Number(r.amount_paise || 0), 0);
      const paidPaise = chargesRes.rows.filter((r) => r.status === "Paid").reduce((s, r) => s + Number(r.amount_paise || 0), 0);
      res.json({
        ok: true,
        department,
        totalChargesPaise,
        paidPaise,
        pendingPaise: Math.max(0, totalChargesPaise - paidPaise),
        charges: chargesRes.rows,
        tariffs: tariffsRes.rows,
      });
    },
  );

  // 8. D4 External Payroll Finalization Integration Webhook/Endpoint
  router.post("/integrations/d4/payroll-finalized", requireAuth(["Finance", "Admin"]), async (req, res) => {
    const { id, payrollRunId, department, totalPaise } = req.body || {};
    const refId = id || payrollRunId;
    if (!refId || !department || !Number.isInteger(totalPaise) || totalPaise <= 0) {
      return res.status(400).json({ ok: false, error: "id, department, and positive integer totalPaise are required." });
    }
    const result = await dispatchFinanceEvent(pool, {
      eventType: "D4_PAYROLL_FINALIZED",
      payload: { id: refId, department, totalPaise },
    });
    res.json({ ok: true, ...result });
  });

  return router;
}
