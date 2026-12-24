/**
 * Ensure payment_lines columns from migration_020 exist.
 * Safe to run on every boot (idempotent).
 */
import { pool } from "./db.js";

const ALTERS = [
  {
    column: "sheet_name",
    sql: "ALTER TABLE payment_lines ADD COLUMN sheet_name VARCHAR(128) NULL AFTER batch_id",
  },
  {
    column: "remarks",
    sql: "ALTER TABLE payment_lines ADD COLUMN remarks TEXT NULL AFTER raw_row",
  },
  {
    column: "is_hold",
    sql: "ALTER TABLE payment_lines ADD COLUMN is_hold TINYINT(1) NOT NULL DEFAULT 0 AFTER remarks",
  },
  {
    column: "line_details",
    sql: "ALTER TABLE payment_lines ADD COLUMN line_details JSON NULL AFTER is_hold",
  },
  {
    column: "whatsapp_status",
    sql: `ALTER TABLE payment_lines ADD COLUMN whatsapp_status ENUM(
      'pending','sent','failed','skipped_hold','skipped_no_mobile'
    ) NOT NULL DEFAULT 'pending' AFTER whatsapp_sent_at`,
  },
  {
    column: "whatsapp_error",
    sql: "ALTER TABLE payment_lines ADD COLUMN whatsapp_error VARCHAR(512) NULL AFTER whatsapp_status",
  },
];

async function columnExists(table, column) {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return Number(rows[0]?.c || 0) > 0;
}

async function indexExists(table, indexName) {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  return Number(rows[0]?.c || 0) > 0;
}

export async function ensurePaymentSchema() {
  for (const a of ALTERS) {
    if (await columnExists("payment_lines", a.column)) continue;
    await pool.execute(a.sql);
    console.log(`[schema] payment_lines.+${a.column}`);
  }

  if (!(await indexExists("payment_lines", "ix_pay_line_hold"))) {
    await pool.execute("ALTER TABLE payment_lines ADD KEY ix_pay_line_hold (is_hold)");
  }
  if (!(await indexExists("payment_lines", "ix_pay_line_wa_status"))) {
    await pool.execute("ALTER TABLE payment_lines ADD KEY ix_pay_line_wa_status (whatsapp_status)");
  }

  if (!(await columnExists("payment_batches", "client_id"))) {
    await pool.execute(
      "ALTER TABLE payment_batches ADD COLUMN client_id BIGINT UNSIGNED NULL AFTER uploaded_by"
    );
    console.log("[schema] payment_batches.+client_id");
  }
  if (!(await indexExists("payment_batches", "ix_pay_batch_client"))) {
    await pool.execute("ALTER TABLE payment_batches ADD KEY ix_pay_batch_client (client_id)");
  }

  // Backfill older rows that already sent WhatsApp
  await pool.execute(
    `UPDATE payment_lines SET whatsapp_status = 'sent'
     WHERE whatsapp_sent_at IS NOT NULL AND whatsapp_status = 'pending'`
  );
}
