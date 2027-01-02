import {
  adaptD1DepartmentRef,
  adaptD2ClinicalOrderToCharge,
  adaptD3InventoryIssueToCharge,
  adaptD4PayrollToFinanceTx,
} from "./d5-adapters.mjs";

const BILLABLE_CLINICAL_TYPES = new Set([
  "D2_OPD_CONSULTATION",
  "D2_IPD_ADMISSION",
  "D2_LAB_ORDER",
  "D2_RADIOLOGY_ORDER",
  "D2_OT_PROCEDURE",
]);

/**
 * Idempotent cross-department Finance event dispatcher.
 * Reuses D5 adapters and enforces duplicate-source protection.
 */
export async function dispatchFinanceEvent(pool, event) {
  if (!event || !event.eventType) {
    return { ok: false, action: "skipped", reason: "Missing eventType" };
  }

  const { eventType, payload = {} } = event;

  if (eventType === "D3_STOCK_TRANSFER" || payload.isInternalTransfer === true) {
    return { ok: true, action: "skipped", reason: "Internal stock transfer is non-billable" };
  }

  if (eventType === "D1_DEPT_REF") {
    const mapped = adaptD1DepartmentRef(payload);
    return { ok: true, action: "mapped", department: mapped };
  }

  if (eventType === "D4_PAYROLL_FINALIZED") {
    const tx = adaptD4PayrollToFinanceTx(payload);
    const refId = payload.id || payload.payrollRunId;
    if (!refId || !Number.isInteger(tx.amountCents) || tx.amountCents <= 0) {
      return { ok: false, action: "skipped", reason: "Invalid payroll reference or amount" };
    }
    const existing = await pool.query(
      `SELECT id FROM d5_finance_transactions WHERE reference_id = $1 LIMIT 1`,
      [refId],
    );
    if (existing.rows.length) {
      return { ok: true, action: "duplicate", id: existing.rows[0].id };
    }
    const id = `FIN-PR-${Date.now()}`;
    await pool.query(
      `INSERT INTO d5_finance_transactions (id, kind, category, department, amount_cents, payment_method, reference_id, description, tx_date, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, tx.kind, tx.category, tx.department, tx.amountCents, "Bank", refId, tx.description, new Date().toISOString().slice(0, 10), "Posted"],
    );
    return { ok: true, action: "created", id };
  }

  if (BILLABLE_CLINICAL_TYPES.has(eventType) || eventType === "D3_PHARMACY_DISPENSE") {
    const adapted =
      eventType === "D3_PHARMACY_DISPENSE"
        ? adaptD3InventoryIssueToCharge(payload)
        : adaptD2ClinicalOrderToCharge(payload);

    if (!adapted.encounterId || !adapted.sourceId || !adapted.patientId) {
      return { ok: false, action: "skipped", reason: "Missing encounterId, sourceId, or patientId" };
    }

    const id = `CHG-EVT-${Date.now()}`;
    try {
      await pool.query(
        `INSERT INTO d5_charge_events (id, encounter_id, source_id, source_type, patient_id, service_code, billing_type, amount_paise, original_amount_paise, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,'Posted')`,
        [
          id,
          adapted.encounterId,
          adapted.sourceId,
          adapted.sourceType || eventType,
          adapted.patientId,
          adapted.serviceCode || null,
          eventType === "D2_IPD_ADMISSION" ? "IPD" : "OPD",
          adapted.amountPaise || 0,
        ],
      );
      return { ok: true, action: "created", id };
    } catch (err) {
      if (err.code === "23505") {
        return { ok: true, action: "duplicate", sourceId: adapted.sourceId };
      }
      throw err;
    }
  }

  return { ok: true, action: "skipped", reason: `Unhandled eventType: ${eventType}` };
}
