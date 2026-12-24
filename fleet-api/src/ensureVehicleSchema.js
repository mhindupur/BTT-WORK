/**
 * Ensure vehicles columns from migrations 015–016 exist.
 * Safe to run on every boot (idempotent). Covers DBs reset from an older schema.sql
 * that omitted driver_same_as_owner / passbook / lifetime_tax / bank branch fields.
 */
import { pool } from "./db.js";

const ALTERS = [
  {
    column: "driver_same_as_owner",
    sql: "ALTER TABLE vehicles ADD COLUMN driver_same_as_owner TINYINT(1) NOT NULL DEFAULT 0 AFTER driver_phone",
  },
  {
    column: "driver_aadhaar_number",
    sql: "ALTER TABLE vehicles ADD COLUMN driver_aadhaar_number VARCHAR(12) NULL AFTER driver_blood_group",
  },
  {
    column: "driver_police_verification_expiry",
    sql: "ALTER TABLE vehicles ADD COLUMN driver_police_verification_expiry DATE NULL AFTER driver_aadhaar_number",
  },
  {
    column: "driver_badge_expiry",
    sql: "ALTER TABLE vehicles ADD COLUMN driver_badge_expiry DATE NULL AFTER driver_police_verification_expiry",
  },
  {
    column: "passbook_category",
    sql: "ALTER TABLE vehicles ADD COLUMN passbook_category VARCHAR(32) NULL DEFAULT 'OWNER' AFTER account_bank_name",
  },
  {
    column: "pan_number",
    sql: "ALTER TABLE vehicles ADD COLUMN pan_number VARCHAR(16) NULL AFTER passbook_category",
  },
  {
    column: "party_aadhaar_number",
    sql: "ALTER TABLE vehicles ADD COLUMN party_aadhaar_number VARCHAR(12) NULL AFTER pan_number",
  },
  {
    column: "sub_vendor_code",
    sql: "ALTER TABLE vehicles ADD COLUMN sub_vendor_code VARCHAR(8) NULL AFTER party_aadhaar_number",
  },
  {
    column: "lifetime_tax",
    sql: "ALTER TABLE vehicles ADD COLUMN lifetime_tax TINYINT(1) NOT NULL DEFAULT 0 AFTER tax_expiry",
  },
  {
    column: "owner_aadhaar_number",
    sql: "ALTER TABLE vehicles ADD COLUMN owner_aadhaar_number VARCHAR(12) NULL AFTER owner_phone",
  },
  {
    column: "account_branch",
    sql: "ALTER TABLE vehicles ADD COLUMN account_branch VARCHAR(128) NULL AFTER account_bank_name",
  },
  {
    column: "account_city",
    sql: "ALTER TABLE vehicles ADD COLUMN account_city VARCHAR(128) NULL AFTER account_branch",
  },
];

async function columnExists(database, column) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'vehicles' AND COLUMN_NAME = ?`,
    [database, column]
  );
  return Number(rows[0]?.c || 0) > 0;
}

function databaseName() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  return new URL(url).pathname.replace(/^\//, "");
}

export async function ensureVehicleSchema() {
  const database = databaseName();
  const added = [];
  for (const a of ALTERS) {
    if (await columnExists(database, a.column)) continue;
    await pool.query(a.sql);
    added.push(a.column);
  }
  if (added.length) {
    console.log(`[schema] vehicles: added missing columns: ${added.join(", ")}`);
  } else {
    console.log("[schema] vehicles: driver/bank extra columns OK");
  }

  const [docCols] = await pool.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'vehicle_documents' AND COLUMN_NAME = 'doc_type'`,
    [database]
  );
  const docType = String(docCols[0]?.t || "");
  if (docType && (!docType.includes("'DL'") || !docType.includes("'DPHOTO'"))) {
    await pool.query(
      `ALTER TABLE vehicle_documents MODIFY COLUMN doc_type ENUM(
        'RC','INS','FC','PUC','TAX','PERMIT','VP','OTHER',
        'DL','POLICE','DPHOTO','DAADHAAR'
      ) NOT NULL`
    );
    console.log("[schema] vehicle_documents.doc_type includes driver files");
  }
  return added;
}
