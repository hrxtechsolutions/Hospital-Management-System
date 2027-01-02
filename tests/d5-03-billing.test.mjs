import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  calculateLineAmountPaise,
  calculateDiscountPaise,
  calculateInvoiceReconciliation,
} from "../server/d5-03-routes.mjs";

test("D5-03: calculateLineAmountPaise computes exact integer paise and rejects invalid inputs", () => {
  assert.equal(calculateLineAmountPaise(3, 25000), 75000);
  assert.equal(calculateLineAmountPaise(1, 0), 0);
  assert.throws(() => calculateLineAmountPaise(0, 1000));
  assert.throws(() => calculateLineAmountPaise(1.5, 1000));
  assert.throws(() => calculateLineAmountPaise(1, -10));
});

test("D5-03: calculateDiscountPaise handles PERCENTAGE and FIXED discounts safely", () => {
  assert.equal(calculateDiscountPaise(100000, "PERCENTAGE", 15), 15000);
  assert.equal(calculateDiscountPaise(100000, "FIXED", 25000), 25000);
  assert.equal(calculateDiscountPaise(10000, "FIXED", 25000), 10000);
  assert.throws(() => calculateDiscountPaise(10000, "PERCENTAGE", 101));
});

test("D5-03: calculateInvoiceReconciliation reconciles subtotal, package, discount, tax, payments, and refunds", () => {
  const rec = calculateInvoiceReconciliation({
    lines: [
      { quantity: 2, unitPricePaise: 50000 },
      { quantity: 1, unitPricePaise: 25000 },
    ],
    packageAdjustmentPaise: 15000,
    discountPaise: 10000,
    taxPaise: 5000,
    paidPaise: 60000,
    refundedPaise: 10000,
  });
  assert.equal(rec.subtotalPaise, 125000);
  assert.equal(rec.netPayablePaise, 105000);
  assert.equal(rec.netPaidPaise, 50000);
  assert.equal(rec.outstandingPaise, 55000);
});

test("D5-03: migration 009_d5_03_billing_extensions.sql defines estimates, packages, and discount approvals", () => {
  const sql = fs.readFileSync(path.resolve("db/migrations/009_d5_03_billing_extensions.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS d5_estimates/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS d5_packages/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS d5_discount_approvals/);
  assert.match(sql, /ALTER TABLE d5_tariffs/);
  assert.match(sql, /ALTER TABLE d5_charge_events/);
  assert.match(sql, /ALTER TABLE d5_invoices/);
});
