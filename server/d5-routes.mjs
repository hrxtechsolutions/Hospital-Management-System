import express from "express";

/**
 * D5 Backend Router: Finance, Insurance, Dietitian, Kitchen, Housekeeping,
 * Laundry, Maintenance, Security, Logistics, and Enhanced Cashier.
 */
export function createD5Router(pool, broadcast, verifySessionToken) {
  const router = express.Router();

  // Secure Role-based access control middleware (verifies signed HttpOnly hms_session cookie)
  function requireRole(allowedRoles) {
    return (req, res, next) => {
      const session = verifySessionToken ? verifySessionToken(req.headers.cookie) : null;
      if (!session || !session.role) {
        return res.status(401).json({ ok: false, error: "Authentication required (missing or invalid session)" });
      }
      const role = String(session.role).trim();
      if (role !== "Admin" && !allowedRoles.includes(role)) {
        return res.status(403).json({ ok: false, error: `Role '${role}' is not authorized for this resource` });
      }
      if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method)) {
        const csrfHeader = String(req.headers["x-csrf-token"] || "");
        const sessionCsrf = String(session.csrf || "");
        if (!csrfHeader || !sessionCsrf || csrfHeader !== sessionCsrf) {
          return res.status(403).json({ ok: false, error: "Invalid or missing CSRF token" });
        }
      }
      req.hmsRole = role;
      req.hmsEmail = session.email;
      next();
    };
  }

  async function logAudit(clientOrPool, role, event) {
    await clientOrPool.query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [role, event]);
  }

  // Idempotent D5 schema setup
  router.post("/setup", requireRole(["Admin"]), async (_req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`
        CREATE TABLE IF NOT EXISTS d5_finance_transactions (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          category TEXT NOT NULL,
          department TEXT NOT NULL,
          amount_cents INTEGER NOT NULL,
          payment_method TEXT,
          reference_id TEXT,
          description TEXT,
          tx_date TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Completed',
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_insurance_claims (
          id TEXT PRIMARY KEY,
          patient_id TEXT NOT NULL,
          provider_name TEXT NOT NULL,
          policy_number TEXT NOT NULL,
          bill_id TEXT,
          claim_amount_cents INTEGER NOT NULL,
          approved_amount_cents INTEGER DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'Pending',
          notes TEXT,
          submitted_at TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_diet_plans (
          id TEXT PRIMARY KEY,
          patient_id TEXT NOT NULL,
          diet_type TEXT NOT NULL,
          allergies TEXT,
          restrictions TEXT,
          meals_json TEXT NOT NULL,
          doctor_instructions TEXT,
          status TEXT NOT NULL DEFAULT 'Approved',
          updated_at TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_kitchen_inventory (
          id TEXT PRIMARY KEY,
          item_name TEXT NOT NULL,
          quantity INTEGER NOT NULL,
          unit TEXT NOT NULL,
          expiry_date TEXT NOT NULL,
          wastage_qty INTEGER DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'In Stock'
        );
        CREATE TABLE IF NOT EXISTS d5_housekeeping_tasks (
          id TEXT PRIMARY KEY,
          location TEXT NOT NULL,
          task_type TEXT NOT NULL,
          priority TEXT NOT NULL DEFAULT 'Normal',
          assigned_staff TEXT,
          patient_id TEXT,
          status TEXT NOT NULL DEFAULT 'Pending',
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_laundry_requests (
          id TEXT PRIMARY KEY,
          ward TEXT NOT NULL,
          item_type TEXT NOT NULL,
          quantity INTEGER NOT NULL,
          disinfection_status TEXT NOT NULL DEFAULT 'Pending',
          status TEXT NOT NULL DEFAULT 'Collected',
          damaged_qty INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_maintenance_requests (
          id TEXT PRIMARY KEY,
          asset_name TEXT NOT NULL,
          category TEXT NOT NULL,
          location TEXT NOT NULL,
          issue TEXT NOT NULL,
          technician TEXT,
          warranty_until TEXT,
          status TEXT NOT NULL DEFAULT 'Open',
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_security_logs (
          id TEXT PRIMARY KEY,
          log_type TEXT NOT NULL,
          subject_name TEXT NOT NULL,
          patient_id TEXT,
          ward TEXT,
          pass_code TEXT,
          status TEXT NOT NULL DEFAULT 'Active',
          notes TEXT,
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_logistics_requests (
          id TEXT PRIMARY KEY,
          req_type TEXT NOT NULL,
          department TEXT NOT NULL,
          item_or_vehicle TEXT NOT NULL,
          driver_name TEXT,
          quantity INTEGER DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'Requested',
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_waste_logs (
          id TEXT PRIMARY KEY,
          waste_type TEXT NOT NULL,
          category TEXT NOT NULL,
          quantity_kg NUMERIC(10,2) NOT NULL,
          department TEXT NOT NULL,
          storage_location TEXT,
          vendor_name TEXT,
          status TEXT NOT NULL DEFAULT 'Segregated',
          compliance_ref TEXT,
          created_at TIMESTAMP DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS d5_assets (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          purchase_date TEXT,
          purchase_cost_cents INTEGER DEFAULT 0,
          vendor TEXT,
          department TEXT NOT NULL,
          location TEXT NOT NULL,
          warranty_until TEXT,
          depreciation_rate NUMERIC(5,2) DEFAULT 0,
          lifecycle_status TEXT NOT NULL DEFAULT 'Active',
          maintenance_history TEXT DEFAULT '[]',
          created_at TIMESTAMP DEFAULT NOW()
        );
      `);
      await client.query("COMMIT");
      res.json({ ok: true, message: "D5 schema verified" });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // 1. Enhanced Cashier: Collect Payment (Full / Partial) + Sync Finance Transaction
  router.post("/cashier/payments", requireRole(["Cashier"]), async (req, res) => {
    const { billId, amountCents, method, patientId } = req.body || {};
    if (!billId || !amountCents || amountCents <= 0 || !method) {
      return res.status(400).json({ ok: false, error: "billId, positive amountCents, and method are required" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const billRes = await client.query(
        `SELECT id, total_cents, paid_cents FROM billing_records WHERE id = $1 FOR UPDATE`,
        [billId],
      );
      if (!billRes.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Bill not found" });
      }
      const bill = billRes.rows[0];
      const newPaid = Number(bill.paid_cents || 0) + Number(amountCents);
      if (newPaid > Number(bill.total_cents)) {
        await client.query("ROLLBACK");
        return res.status(400).json({ ok: false, error: "Payment exceeds outstanding balance" });
      }
      const status = newPaid >= Number(bill.total_cents) ? "Paid" : "Partial";
      await client.query(`UPDATE billing_records SET paid_cents = $1, method = $2, status = $3 WHERE id = $4`, [
        newPaid,
        method,
        status,
        billId,
      ]);
      const txId = `TX-${Date.now()}`;
      await client.query(
        `INSERT INTO d5_finance_transactions (id, kind, category, department, amount_cents, payment_method, reference_id, description, tx_date)
         VALUES ($1,'Revenue','Patient Billing','Cashier',$2,$3,$4,$5, CURRENT_DATE::text)`,
        [txId, amountCents, method, billId, `Payment for ${billId} (${patientId || "Patient"})`],
      );
      await logAudit(client, req.hmsRole, `Collected ${amountCents / 100} via ${method} for ${billId}`);
      await client.query("COMMIT");
      broadcast("update", { resource: "billing", id: billId });
      res.json({ ok: true, txId, status, paidCents: newPaid });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // 2. Finance: Transactions & Summary
  router.get("/finance/summary", requireRole(["Finance", "Cashier"]), async (_req, res) => {
    try {
      const txs = await pool.query(`SELECT * FROM d5_finance_transactions ORDER BY created_at DESC LIMIT 100`);
      res.json({ ok: true, transactions: txs.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/finance/transactions", requireRole(["Finance"]), async (req, res) => {
    const { id, kind, category, department, amountCents, paymentMethod, description, txDate } = req.body || {};
    if (!kind || !category || !amountCents) {
      return res.status(400).json({ ok: false, error: "kind, category, and amountCents are required" });
    }
    try {
      const txId = id || `TX-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_finance_transactions (id, kind, category, department, amount_cents, payment_method, description, tx_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [txId, kind, category, department || "Finance", amountCents, paymentMethod || "Bank Transfer", description || "", txDate || new Date().toISOString().slice(0, 10)],
      );
      await logAudit(pool, req.hmsRole, `Recorded ${kind}: ${category} (${amountCents / 100})`);
      broadcast("update", { resource: "finance", id: txId });
      res.json({ ok: true, id: txId });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 3. Insurance: Claims & Settlements (reflects in billing without double-counting)
  router.get("/insurance/claims", requireRole(["Insurance", "Cashier", "Finance"]), async (_req, res) => {
    try {
      const claims = await pool.query(`SELECT * FROM d5_insurance_claims ORDER BY created_at DESC LIMIT 100`);
      res.json({ ok: true, claims: claims.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/insurance/claims", requireRole(["Insurance"]), async (req, res) => {
    const { id, patientId, providerName, policyNumber, billId, claimAmountCents, notes } = req.body || {};
    if (!patientId || !providerName || !policyNumber || !claimAmountCents) {
      return res.status(400).json({ ok: false, error: "patientId, providerName, policyNumber, and claimAmountCents are required" });
    }
    try {
      const claimId = id || `CLM-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_insurance_claims (id, patient_id, provider_name, policy_number, bill_id, claim_amount_cents, status, notes, submitted_at)
         VALUES ($1,$2,$3,$4,$5,$6,'Pending',$7, CURRENT_DATE::text)`,
        [claimId, patientId, providerName, policyNumber, billId || null, claimAmountCents, notes || ""],
      );
      await logAudit(pool, req.hmsRole, `Submitted insurance claim ${claimId} for ${patientId}`);
      res.json({ ok: true, id: claimId });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 4. Dietitian & Kitchen
  router.get("/dietitian/plans", requireRole(["Dietitian", "Kitchen", "Doctor", "Nurse"]), async (_req, res) => {
    try {
      const plans = await pool.query(`SELECT * FROM d5_diet_plans ORDER BY created_at DESC LIMIT 100`);
      res.json({ ok: true, plans: plans.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/dietitian/plans", requireRole(["Dietitian", "Doctor"]), async (req, res) => {
    const { id, patientId, dietType, allergies, restrictions, mealsJson, doctorInstructions } = req.body || {};
    if (!patientId || !dietType) {
      return res.status(400).json({ ok: false, error: "patientId and dietType are required" });
    }
    try {
      const planId = id || `DIET-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_diet_plans (id, patient_id, diet_type, allergies, restrictions, meals_json, doctor_instructions, status, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Approved', CURRENT_DATE::text)`,
        [planId, patientId, dietType, allergies || "None", restrictions || "None", mealsJson || "{}", doctorInstructions || ""],
      );
      await logAudit(pool, req.hmsRole, `Approved diet plan ${planId} (${dietType}) for ${patientId}`);
      broadcast("update", { resource: "dietitian", id: planId });
      res.json({ ok: true, id: planId });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 5. Housekeeping, Laundry, Maintenance, Security, Logistics generic CRUD
  const opsResources = [
    { path: "housekeeping/tasks", table: "d5_housekeeping_tasks", roles: ["Housekeeping", "Nurse", "Reception"] },
    { path: "laundry/requests", table: "d5_laundry_requests", roles: ["Laundry", "Nurse"] },
    { path: "maintenance/requests", table: "d5_maintenance_requests", roles: ["Maintenance", "Nurse", "Lab"] },
    { path: "security/logs", table: "d5_security_logs", roles: ["Security", "Reception"] },
    { path: "logistics/requests", table: "d5_logistics_requests", roles: ["Logistics", "Pharmacy", "Lab", "Kitchen"] },
  ];

  for (const r of opsResources) {
    router.get(`/${r.path}`, requireRole(r.roles), async (_req, res) => {
      try {
        const result = await pool.query(`SELECT * FROM ${r.table} ORDER BY created_at DESC LIMIT 100`);
        res.json({ ok: true, items: result.rows });
      } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
      }
    });
  }

  // 6. Waste Management (no DELETE on compliance records)
  router.get("/waste/logs", requireRole(["Housekeeping", "Logistics"]), async (_req, res) => {
    try {
      const result = await pool.query(`SELECT * FROM d5_waste_logs ORDER BY created_at DESC LIMIT 100`);
      res.json({ ok: true, items: result.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/waste/logs", requireRole(["Housekeeping", "Nurse", "Lab"]), async (req, res) => {
    const { wasteType, category, quantityKg, department, storageLocation, vendorName, complianceRef } = req.body || {};
    if (!wasteType || !category || !quantityKg || !department) {
      return res.status(400).json({ ok: false, error: "wasteType, category, quantityKg, and department are required" });
    }
    try {
      const id = `WST-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_waste_logs (id, waste_type, category, quantity_kg, department, storage_location, vendor_name, status, compliance_ref)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Segregated',$8)`,
        [id, wasteType, category, quantityKg, department, storageLocation || "Bio-Storage A", vendorName || null, complianceRef || null],
      );
      await logAudit(pool, req.hmsRole, `Logged ${wasteType} waste (${quantityKg} kg) from ${department}`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/waste/logs/:id", requireRole(["Housekeeping", "Logistics"]), async (req, res) => {
    const { status, vendorName, complianceRef } = req.body || {};
    if (!status) return res.status(400).json({ ok: false, error: "status is required" });
    try {
      const r = await pool.query(
        `UPDATE d5_waste_logs SET status = $1, vendor_name = COALESCE($2, vendor_name), compliance_ref = COALESCE($3, compliance_ref) WHERE id = $4 RETURNING id`,
        [status, vendorName || null, complianceRef || null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Waste log not found" });
      await logAudit(pool, req.hmsRole, `Updated waste log ${req.params.id} to ${status}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 7. Asset Management
  router.get("/assets", requireRole(["Maintenance", "Finance", "Logistics"]), async (_req, res) => {
    try {
      const result = await pool.query(`SELECT * FROM d5_assets ORDER BY created_at DESC LIMIT 100`);
      res.json({ ok: true, items: result.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/assets", requireRole(["Maintenance", "Finance"]), async (req, res) => {
    const { id, name, category, purchaseDate, purchaseCostCents, vendor, department, location, warrantyUntil, depreciationRate } = req.body || {};
    if (!name || !category || !department || !location) {
      return res.status(400).json({ ok: false, error: "name, category, department, and location are required" });
    }
    try {
      const assetId = id || `AST-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_assets (id, name, category, purchase_date, purchase_cost_cents, vendor, department, location, warranty_until, depreciation_rate)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [assetId, name, category, purchaseDate || null, purchaseCostCents || 0, vendor || null, department, location, warrantyUntil || null, depreciationRate || 0],
      );
      await logAudit(pool, req.hmsRole, `Registered asset ${assetId} (${name}) in ${department}`);
      res.json({ ok: true, id: assetId });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/assets/:id", requireRole(["Maintenance", "Finance"]), async (req, res) => {
    const { department, location, lifecycleStatus } = req.body || {};
    try {
      const r = await pool.query(
        `UPDATE d5_assets SET department = COALESCE($1, department), location = COALESCE($2, location), lifecycle_status = COALESCE($3, lifecycle_status) WHERE id = $4 RETURNING id`,
        [department || null, location || null, lifecycleStatus || null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Asset not found" });
      await logAudit(pool, req.hmsRole, `Updated asset ${req.params.id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 8. Kitchen Inventory
  router.get("/kitchen/inventory", requireRole(["Kitchen", "Dietitian"]), async (_req, res) => {
    try {
      const result = await pool.query(`SELECT * FROM d5_kitchen_inventory ORDER BY expiry_date ASC LIMIT 100`);
      res.json({ ok: true, items: result.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/kitchen/inventory", requireRole(["Kitchen"]), async (req, res) => {
    const { itemName, quantity, unit, expiryDate } = req.body || {};
    if (!itemName || quantity === undefined || !unit || !expiryDate) {
      return res.status(400).json({ ok: false, error: "itemName, quantity, unit, and expiryDate are required" });
    }
    try {
      const id = `KIT-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_kitchen_inventory (id, item_name, quantity, unit, expiry_date) VALUES ($1,$2,$3,$4,$5)`,
        [id, itemName, quantity, unit, expiryDate],
      );
      await logAudit(pool, req.hmsRole, `Added kitchen stock ${itemName} (${quantity} ${unit})`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 9. Cashier Refunds (Transaction-safe, prevents over-refund, no DELETE)
  router.post("/cashier/refunds", requireRole(["Cashier"]), async (req, res) => {
    const { billId, amountCents, reason } = req.body || {};
    if (!billId || !amountCents || amountCents <= 0) {
      return res.status(400).json({ ok: false, error: "billId and positive amountCents are required" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const billRes = await client.query(`SELECT id, paid_cents FROM billing_records WHERE id = $1 FOR UPDATE`, [billId]);
      if (!billRes.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Bill not found" });
      }
      const paid = Number(billRes.rows[0].paid_cents || 0);
      if (amountCents > paid) {
        await client.query("ROLLBACK");
        return res.status(400).json({ ok: false, error: "Refund exceeds paid amount" });
      }
      const newPaid = paid - Number(amountCents);
      await client.query(`UPDATE billing_records SET paid_cents = $1, status = 'Refunded' WHERE id = $2`, [newPaid, billId]);
      const txId = `RFD-${Date.now()}`;
      await client.query(
        `INSERT INTO d5_finance_transactions (id, kind, category, department, amount_cents, payment_method, reference_id, description, tx_date)
         VALUES ($1,'Refund','Patient Refund','Cashier',$2,'Reversal',$3,$4, CURRENT_DATE::text)`,
        [txId, amountCents, billId, reason || `Refund for ${billId}`],
      );
      await client.query(
        `INSERT INTO d5_ledger_entries (id, tx_group_id, entry_type, account_code, amount_paise, reference_type, reference_id, description)
         VALUES ($1,$2,'DEBIT','1200-AR',$3,'REFUND',$4,$5),
                ($6,$2,'CREDIT','1010-CASH-BANK',$3,'REFUND',$4,$5)`,
        [`LE-RD-${Date.now()}`, txId, amountCents, billId, reason || `Refund for ${billId}`, `LE-RC-${Date.now()}`],
      );
      await logAudit(client, req.hmsRole, `Refunded ${amountCents / 100} for ${billId}`);
      await client.query("COMMIT");
      res.json({ ok: true, txId, paidCents: newPaid });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // 10. Insurance Claim Settlement (Transaction-safe, prevents double-settlement)
  router.patch("/insurance/claims/:id/settle", requireRole(["Insurance"]), async (req, res) => {
    const { approvedAmountCents, status } = req.body || {};
    if (!status || !["Approved", "Rejected", "Settled"].includes(status)) {
      return res.status(400).json({ ok: false, error: "Valid status (Approved, Rejected, Settled) is required" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const clmRes = await client.query(`SELECT * FROM d5_insurance_claims WHERE id = $1 FOR UPDATE`, [req.params.id]);
      if (!clmRes.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ ok: false, error: "Claim not found" });
      }
      if (clmRes.rows[0].status === "Settled") {
        await client.query("ROLLBACK");
        return res.status(409).json({ ok: false, error: "Claim already settled" });
      }
      await client.query(`UPDATE d5_insurance_claims SET status = $1, approved_amount_cents = $2 WHERE id = $3`, [
        status,
        approvedAmountCents || 0,
        req.params.id,
      ]);
      await logAudit(client, req.hmsRole, `Claim ${req.params.id} updated to ${status}`);
      await client.query("COMMIT");
      res.json({ ok: true });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ ok: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // 11. Complete POST / PATCH for Housekeeping, Laundry, Maintenance, Security, Logistics, Kitchen
  router.post("/housekeeping/tasks", requireRole(["Housekeeping", "Nurse", "Reception"]), async (req, res) => {
    const { location, taskType, priority, assignedStaff, patientId } = req.body || {};
    if (!location || !taskType) return res.status(400).json({ ok: false, error: "location and taskType are required" });
    try {
      const id = `HK-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_housekeeping_tasks (id, location, task_type, priority, assigned_staff, patient_id, status) VALUES ($1,$2,$3,$4,$5,$6,'Pending')`,
        [id, location, taskType, priority || "Normal", assignedStaff || null, patientId || null],
      );
      await logAudit(pool, req.hmsRole, `Created housekeeping task ${id} at ${location}`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/housekeeping/tasks/:id", requireRole(["Housekeeping"]), async (req, res) => {
    const { status, assignedStaff } = req.body || {};
    if (!status) return res.status(400).json({ ok: false, error: "status is required" });
    try {
      const r = await pool.query(
        `UPDATE d5_housekeeping_tasks SET status = $1, assigned_staff = COALESCE($2, assigned_staff) WHERE id = $3 RETURNING id`,
        [status, assignedStaff || null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Task not found" });
      await logAudit(pool, req.hmsRole, `Updated housekeeping task ${req.params.id} to ${status}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/laundry/requests", requireRole(["Laundry", "Nurse"]), async (req, res) => {
    const { ward, itemType, quantity } = req.body || {};
    if (!ward || !itemType || !quantity) return res.status(400).json({ ok: false, error: "ward, itemType, and quantity are required" });
    try {
      const id = `LND-${Date.now()}`;
      await pool.query(`INSERT INTO d5_laundry_requests (id, ward, item_type, quantity) VALUES ($1,$2,$3,$4)`, [id, ward, itemType, quantity]);
      await logAudit(pool, req.hmsRole, `Created laundry request ${id} for ${ward}`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/laundry/requests/:id", requireRole(["Laundry"]), async (req, res) => {
    const { status, disinfectionStatus, damagedQty } = req.body || {};
    try {
      const r = await pool.query(
        `UPDATE d5_laundry_requests SET status = COALESCE($1, status), disinfection_status = COALESCE($2, disinfection_status), damaged_qty = COALESCE($3, damaged_qty) WHERE id = $4 RETURNING id`,
        [status || null, disinfectionStatus || null, damagedQty ?? null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Laundry request not found" });
      await logAudit(pool, req.hmsRole, `Updated laundry request ${req.params.id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/maintenance/requests", requireRole(["Maintenance", "Nurse", "Lab"]), async (req, res) => {
    const { assetName, category, location, issue, technician } = req.body || {};
    if (!assetName || !category || !location || !issue) return res.status(400).json({ ok: false, error: "assetName, category, location, and issue are required" });
    try {
      const id = `MNT-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_maintenance_requests (id, asset_name, category, location, issue, technician) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, assetName, category, location, issue, technician || null],
      );
      await logAudit(pool, req.hmsRole, `Created maintenance request ${id} for ${assetName}`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/maintenance/requests/:id", requireRole(["Maintenance"]), async (req, res) => {
    const { status, technician } = req.body || {};
    try {
      const r = await pool.query(
        `UPDATE d5_maintenance_requests SET status = COALESCE($1, status), technician = COALESCE($2, technician) WHERE id = $3 RETURNING id`,
        [status || null, technician || null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Maintenance request not found" });
      await logAudit(pool, req.hmsRole, `Updated maintenance request ${req.params.id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/security/logs", requireRole(["Security", "Reception"]), async (req, res) => {
    const { logType, subjectName, patientId, ward, passCode, notes } = req.body || {};
    if (!logType || !subjectName) return res.status(400).json({ ok: false, error: "logType and subjectName are required" });
    try {
      const id = `SEC-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_security_logs (id, log_type, subject_name, patient_id, ward, pass_code, notes) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, logType, subjectName, patientId || null, ward || null, passCode || null, notes || null],
      );
      await logAudit(pool, req.hmsRole, `Logged security ${logType}: ${subjectName}`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/security/logs/:id", requireRole(["Security"]), async (req, res) => {
    const { status, notes } = req.body || {};
    try {
      const r = await pool.query(
        `UPDATE d5_security_logs SET status = COALESCE($1, status), notes = COALESCE($2, notes) WHERE id = $3 RETURNING id`,
        [status || null, notes || null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Security log not found" });
      await logAudit(pool, req.hmsRole, `Updated security log ${req.params.id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/logistics/requests", requireRole(["Logistics", "Pharmacy", "Lab", "Kitchen"]), async (req, res) => {
    const { reqType, department, itemOrVehicle, driverName, quantity } = req.body || {};
    if (!reqType || !department || !itemOrVehicle) return res.status(400).json({ ok: false, error: "reqType, department, and itemOrVehicle are required" });
    try {
      const id = `LOG-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_logistics_requests (id, req_type, department, item_or_vehicle, driver_name, quantity) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, reqType, department, itemOrVehicle, driverName || null, quantity || 1],
      );
      await logAudit(pool, req.hmsRole, `Created logistics request ${id} for ${department}`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/logistics/requests/:id", requireRole(["Logistics"]), async (req, res) => {
    const { status, driverName } = req.body || {};
    try {
      const r = await pool.query(
        `UPDATE d5_logistics_requests SET status = COALESCE($1, status), driver_name = COALESCE($2, driver_name) WHERE id = $3 RETURNING id`,
        [status || null, driverName || null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Logistics request not found" });
      await logAudit(pool, req.hmsRole, `Updated logistics request ${req.params.id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.patch("/kitchen/inventory/:id", requireRole(["Kitchen"]), async (req, res) => {
    const { quantity, wastageQty, status } = req.body || {};
    try {
      const r = await pool.query(
        `UPDATE d5_kitchen_inventory SET quantity = COALESCE($1, quantity), wastage_qty = COALESCE($2, wastage_qty), status = COALESCE($3, status) WHERE id = $4 RETURNING id`,
        [quantity ?? null, wastageQty ?? null, status || null, req.params.id],
      );
      if (!r.rowCount) return res.status(404).json({ ok: false, error: "Kitchen item not found" });
      await logAudit(pool, req.hmsRole, `Updated kitchen inventory ${req.params.id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 12. Cross-department workflows: D2 Clinical -> Dietitian & Discharge -> Housekeeping
  router.get("/dietitian/instructions", requireRole(["Dietitian", "Doctor", "Nurse"]), async (_req, res) => {
    try {
      const r = await pool.query(`SELECT * FROM d2_clinical_orders ORDER BY created_at DESC LIMIT 50`);
      res.json({ ok: true, instructions: r.rows });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.post("/workflows/discharge-housekeeping", requireRole(["Nurse", "Reception", "Doctor"]), async (req, res) => {
    const { patientId, location } = req.body || {};
    if (!patientId || !location) return res.status(400).json({ ok: false, error: "patientId and location are required" });
    try {
      const id = `HK-DIS-${Date.now()}`;
      await pool.query(
        `INSERT INTO d5_housekeeping_tasks (id, location, task_type, priority, patient_id, status) VALUES ($1,$2,'Discharge Sanitization','High',$3,'Pending')`,
        [id, location, patientId],
      );
      await logAudit(pool, req.hmsRole, `Auto-created discharge housekeeping task ${id} for ${patientId} at ${location}`);
      res.json({ ok: true, id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  return router;
}
