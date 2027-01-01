import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  SEED_UNITS,
  SEED_SUPPLIERS,
  SEED_BINS,
  SEED_ITEMS,
  SEED_SERVICES,
  SEED_LOTS,
  SEED_OPENING_LEDGER,
} from "../scripts/seed-diagnostics-pharmacy.mjs";

const migrationPath = path.resolve("db/migrations/007_diagnostics_pharmacy_catalog.sql");
const sql = fs.readFileSync(migrationPath, "utf8");

test("Migration 007 defines all 8 normalized diagnostics & pharmacy catalog tables", () => {
  for (const table of [
    "measurement_units",
    "suppliers",
    "storage_bins",
    "catalog_items",
    "diagnostic_service_catalog",
    "inventory_lots",
    "diagnostic_medication_orders",
    "stock_ledger_entries",
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`), `Missing table: ${table}`);
  }
});

test("Migration 007 enforces foreign keys, safety CHECK constraints, and idempotency", () => {
  assert.match(sql, /REFERENCES locations\(name\)/);
  assert.match(sql, /REFERENCES measurement_units\(code\)/);
  assert.match(sql, /REFERENCES departments\(id\)/);
  assert.match(sql, /REFERENCES catalog_items\(id\)/);
  assert.match(sql, /REFERENCES storage_bins\(id\)/);
  assert.match(sql, /REFERENCES suppliers\(id\)/);
  assert.match(sql, /REFERENCES diagnostic_service_catalog\(code\)/);
  assert.match(sql, /REFERENCES inventory_lots\(id\)/);
  assert.match(sql, /REFERENCES patients\(id\)/);
  assert.match(sql, /REFERENCES users\(id\)/);
  assert.match(sql, /CHECK \(quantity_on_hand >= 0\)/);
  assert.match(sql, /CHECK \(unit_cost_minor >= 0\)/);
  assert.match(sql, /CHECK \(reorder_level >= 0\)/);
  assert.match(sql, /CHECK \(quantity_delta <> 0\)/);
  assert.match(sql, /CHECK \(balance_after >= 0\)/);
  assert.match(sql, /idempotency_key TEXT NOT NULL UNIQUE/);
  assert.match(sql, /chk_order_target_matches_type/);
});

test("Migration 007 defines required lookup indexes", () => {
  for (const idx of [
    "idx_catalog_items_category",
    "idx_diagnostic_services_kind",
    "idx_inventory_lots_item_expiry",
    "idx_inventory_lots_status",
    "idx_diag_med_orders_patient",
    "idx_stock_ledger_lot_time",
  ]) {
    assert.match(sql, new RegExp(`CREATE INDEX IF NOT EXISTS ${idx}\\b`));
  }
});

test("Seed catalog satisfies all FK relationships and rejects invalid item/lot data", () => {
  const unitCodes = new Set(SEED_UNITS.map((u) => u[0]));
  const supplierIds = new Set(SEED_SUPPLIERS.map((s) => s[0]));
  const binIds = new Set(SEED_BINS.map((b) => b[0]));
  const itemIds = new Set(SEED_ITEMS.map((i) => i[0]));
  const skus = new Set();
  const lotIds = new Set();
  const idempotencyKeys = new Set();

  for (const [id, sku, , , , unitCode, reorderLevel] of SEED_ITEMS) {
    assert.match(id, /^ITM-(?:[A-Z0-9]+-)?[0-9]{3,}$/);
    assert.equal(skus.has(sku), false);
    skus.add(sku);
    assert.equal(unitCodes.has(unitCode), true);
    assert.ok(reorderLevel >= 0);
  }
  for (const [code, , , , unitCode, , , tat] of SEED_SERVICES) {
    assert.ok(code.startsWith("SRV-"));
    assert.equal(unitCodes.has(unitCode), true);
    assert.ok(tat === null || tat > 0);
  }
  for (const [id, itemId, binId, supplierId, , , , qty, costMinor] of SEED_LOTS) {
    assert.match(id, /^LOT-(?:[A-Z0-9]+-)?[0-9]{3,}$/);
    assert.equal(lotIds.has(id), false);
    lotIds.add(id);
    assert.equal(itemIds.has(itemId), true);
    assert.equal(binIds.has(binId), true);
    assert.equal(supplierIds.has(supplierId), true);
    assert.ok(qty >= 0 && costMinor >= 0);
  }
  for (const [id, key, , binId, itemId, lotId, , delta, balanceAfter] of SEED_OPENING_LEDGER) {
    assert.match(id, /^LED-(?:[A-Z0-9]+-)?[0-9]{3,}$/);
    assert.equal(idempotencyKeys.has(key), false);
    idempotencyKeys.add(key);
    assert.equal(binIds.has(binId), true);
    assert.equal(itemIds.has(itemId), true);
    assert.equal(lotIds.has(lotId), true);
    assert.notEqual(delta, 0);
    assert.ok(balanceAfter >= 0);
  }

  assert.equal(/^ITM-(?:[A-Z0-9]+-)?[0-9]{3,}$/.test("BAD-ITEM"), false);
  assert.equal(/^LOT-(?:[A-Z0-9]+-)?[0-9]{3,}$/.test("LOT-12"), false);
  assert.equal(unitCodes.has("INVALID_UNIT"), false);
  assert.equal(itemIds.has("ITM-999"), false);
});
