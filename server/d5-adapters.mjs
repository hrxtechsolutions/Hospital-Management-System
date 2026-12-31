/**
 * Provisional Internal Integration Adapters (D1, D2, D3, D4 -> D5).
 * Replace these adapter mappers when upstream domain contracts are finalized.
 */

export function adaptD2ClinicalOrderToCharge(order) {
  return {
    encounterId: String(order.encounterId || order.encounter_id || "ENC-DEFAULT"),
    sourceType: "D2_CLINICAL_ORDER",
    sourceId: String(order.id),
    patientId: String(order.patientId || order.patient_id),
    tariffCode: String(order.serviceCode || "CLIN-CONSULT"),
    amountPaise: Number(order.amountPaise ?? 50000),
    eventApproved: order.status === "Approved" || order.approved === true,
  };
}

export function adaptD3InventoryIssueToCharge(issue) {
  return {
    encounterId: String(issue.encounterId || issue.encounter_id || "ENC-DEFAULT"),
    sourceType: "D3_INVENTORY_ISSUE",
    sourceId: String(issue.id),
    patientId: String(issue.patientId || issue.patient_id),
    tariffCode: String(issue.itemCode || "PHARM-ISSUE"),
    amountPaise: Number(issue.totalPaise ?? 0),
    eventApproved: issue.status === "Dispensed" || issue.approved === true,
  };
}

export function adaptD4PayrollToFinanceTx(payrollRun) {
  return {
    kind: "Expense",
    category: "Payroll",
    department: String(payrollRun.department || "HR"),
    amountCents: Number(payrollRun.totalPaise ?? 0),
    description: `Provisional D4 Payroll Run ${payrollRun.id}`,
  };
}

export function adaptD1DepartmentRef(dept) {
  return {
    departmentId: String(dept.id),
    code: String(dept.code || `DEPT-${dept.id}`),
    name: String(dept.name || "Unknown Department"),
  };
}
