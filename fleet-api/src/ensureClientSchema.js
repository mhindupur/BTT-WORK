/**
 * Ensure clients columns from migration_021 exist.
 * Safe to run on every boot (idempotent).
 */
import { pool } from "./db.js";

async function columnExists(table, column) {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return Number(rows[0]?.c || 0) > 0;
}

export async function ensureClientSchema() {
  if (!(await columnExists("clients", "inactive_date"))) {
    await pool.execute("ALTER TABLE clients ADD COLUMN inactive_date DATE NULL AFTER is_active");
    console.log("[schema] clients.+inactive_date");
  }
}
