import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

export const SEED_UNITS = [
  ["TAB", "Tablet", "count"],
  ["CAP", "Capsule", "count"],
  ["VIAL", "Vial", "volume"],
  ["BTL", "Bottle", "volume"],
  ["ML", "Milliliter", "volume"],
  ["UNIT", "Blood Unit", "count"],
  ["TEST", "Diagnostic Test", "service"],
  ["SCAN", "Imaging Study", "service"],
];

export const SEED_SUPPLIERS = [
  ["SUP-101", "Meridian Pharma Distributors", "Medicines", "Taylor Roy", "taylor@meridian.example", "9000100001", "active"],
  ["SUP-102", "BioCore Diagnostics Supply", "Reagents", "Anita Rao", "anita@biocore.example", "9000100002", "active"],
  ["SUP-103", "MedLine Consumables", "Consumables", "Rohan Kulkarni", "rohan@medline.example", "9000100003", "active"],
];

export const SEED_BINS = [
  ["BIN-OPD-01", "OPD Pharmacy", "BR-01", "A-01", "ambient"],
  ["BIN-OPD-02", "OPD Pharmacy", "BR-01", "COLD-01", "cold_chain"],
  ["BIN-IPD-01", "IPD Pharmacy", "BR-01", "B-01", "ambient"],
  ["BIN-LAB-01", "Central Laboratory", "BR-01", "REAG-01", "cold_chain"],
];

export const SEED_ITEMS = [
  ["ITM-101", "SKU-AMOX-500", "Amoxicillin 500mg", "Moxikind", "medicine", "CAP", 50, true],
  ["ITM-102", "SKU-PARA-650", "Paracetamol 650mg", "Dolo 650", "medicine", "TAB", 100, false],
  ["ITM-103", "SKU-INSU-10", "Insulin Glargine 100U/mL", "Lantus", "medicine", "VIAL", 15, true],
  ["ITM-104", "SKU-CBC-RG", "CBC Hematology Reagent Pack", "Sysmex-CBC", "reagent", "BTL", 10, false],
  ["ITM-105", "SKU-SYR-05", "Disposable Syringe 5mL", "Dispovan", "consumable", "TAB", 200, false],
];

export const SEED_SERVICES = [
  ["SRV-CBC", "Complete Blood Count (CBC)", "laboratory", 45, "TEST", "Whole Blood (EDTA)", "4.0–11.0 x10^9/L", 120],
  ["SRV-LIPID", "Lipid Panel", "laboratory", 47, "TEST", "Serum", "Total Cholesterol < 200 mg/dL", 180],
  ["SRV-XRAY-CHEST", "Chest X-Ray PA View", "radiology", 53, "SCAN", null, null, 60],
  ["SRV-CT-BRAIN", "CT Brain Plain", "radiology", 54, "SCAN", null, null, 90],
  ["SRV-XMATCH", "Blood Compatibility Crossmatch", "blood_bank", 60, "TEST", "Whole Blood", "Compatible / Incompatible", 45],
];

export const SEED_LOTS = [
  ["LOT-101", "ITM-101", "BIN-OPD-01", "SUP-101", "BR-01", "AMX-26A", "2027-08-31", 120, 450, "active"],
  ["LOT-102", "ITM-102", "BIN-OPD-01", "SUP-101", "BR-01", "PCM-26B", "2027-12-31", 250, 120, "active"],
  ["LOT-103", "ITM-103", "BIN-OPD-02", "SUP-101", "BR-01", "INS-26C", "2027-05-31", 25, 42000, "active"],
  ["LOT-104", "ITM-104", "BIN-LAB-01", "SUP-102", "BR-01", "RG-26D", "2027-04-30", 14, 150000, "active"],
];

export const SEED_OPENING_LEDGER = [
  ["LED-101", "SEED:LOT-101:OPENING", "BR-01", "BIN-OPD-01", "ITM-101", "LOT-101", "grn_receipt", 120, 120, "grn", "GRN-SEED-001", "USR-106"],
  ["LED-102", "SEED:LOT-102:OPENING", "BR-01", "BIN-OPD-01", "ITM-102", "LOT-102", "grn_receipt", 250, 250, "grn", "GRN-SEED-001", "USR-106"],
  ["LED-103", "SEED:LOT-103:OPENING", "BR-01", "BIN-OPD-02", "ITM-103", "LOT-103", "grn_receipt", 25, 25, "grn", "GRN-SEED-001", "USR-106"],
  ["LED-104", "SEED:LOT-104:OPENING", "BR-01", "BIN-LAB-01", "ITM-104", "LOT-104", "grn_receipt", 14, 14, "grn", "GRN-SEED-002", "USR-105"],
];

async function runSeed() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Configure .env before running seed.");
    process.exitCode = 1;
    return;
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const row of SEED_UNITS) {
      await client.query(`INSERT INTO measurement_units (code, name, category) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING`, row);
    }
    for (const row of SEED_SUPPLIERS) {
      await client.query(`INSERT INTO suppliers (id, name, category, contact_name, email, phone, status) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`, row);
    }
    for (const row of SEED_BINS) {
      await client.query(`INSERT INTO storage_bins (id, location_name, branch_id, bin_code, zone_type) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`, row);
    }
    for (const row of SEED_ITEMS) {
      await client.query(`INSERT INTO catalog_items (id, sku, generic_name, brand_name, category, unit_code, reorder_level, requires_prescription) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`, row);
    }
    for (const row of SEED_SERVICES) {
      await client.query(`INSERT INTO diagnostic_service_catalog (code, name, service_kind, department_id, unit_code, specimen_type, reference_range, turnaround_minutes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (code) DO NOTHING`, row);
    }
    for (const row of SEED_LOTS) {
      await client.query(`INSERT INTO inventory_lots (id, item_id, storage_bin_id, supplier_id, branch_id, batch_code, expiry_date, quantity_on_hand, unit_cost_minor, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`, row);
    }
    for (const row of SEED_OPENING_LEDGER) {
      await client.query(`INSERT INTO stock_ledger_entries (id, idempotency_key, branch_id, storage_bin_id, item_id, lot_id, movement_type, quantity_delta, balance_after, source_entity_type, source_entity_id, performed_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (idempotency_key) DO NOTHING`, row);
    }
    await client.query("COMMIT");
    console.log("Diagnostics & pharmacy catalog seed complete.");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Seed failed:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));
if (isDirectRun) {
  runSeed();
}
