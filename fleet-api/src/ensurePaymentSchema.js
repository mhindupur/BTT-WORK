/**
 * Ensure payment_lines columns from migration_020 exist.
 * Safe to run on every boot (idempotent).
 */
import { pool } from "./db.js";
import { PAYMENT_RATE_SEED, PAYMENT_SITE_SEED } from "./services/paymentCatalog.js";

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

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS payment_line_queries (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      line_id BIGINT UNSIGNED NOT NULL,
      message TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ix_plq_line (line_id),
      CONSTRAINT fk_plq_line FOREIGN KEY (line_id) REFERENCES payment_lines (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS payment_sites (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_payment_sites_name (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS payment_rate_cards (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      slab VARCHAR(64) NOT NULL,
      trip_type VARCHAR(64) NOT NULL,
      rate_per_trip DECIMAL(12,2) NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_payment_rate_slab (slab)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  if (!(await columnExists("payment_batches", "payment_site_id"))) {
    await pool.execute(
      "ALTER TABLE payment_batches ADD COLUMN payment_site_id BIGINT UNSIGNED NULL AFTER client_id"
    );
    console.log("[schema] payment_batches.+payment_site_id");
  }

  const [siteCount] = await pool.execute("SELECT COUNT(*) AS c FROM payment_sites");
  if (Number(siteCount[0]?.c || 0) === 0) {
    for (const name of PAYMENT_SITE_SEED) {
      await pool.execute("INSERT IGNORE INTO payment_sites (name) VALUES (?)", [name]);
    }
    console.log("[schema] payment_sites seeded");
  }

  const [rateCount] = await pool.execute("SELECT COUNT(*) AS c FROM payment_rate_cards");
  if (Number(rateCount[0]?.c || 0) === 0) {
    for (const [slab, tripType, rate] of PAYMENT_RATE_SEED) {
      await pool.execute(
        "INSERT IGNORE INTO payment_rate_cards (slab, trip_type, rate_per_trip) VALUES (?,?,?)",
        [slab, tripType, rate]
      );
    }
    console.log("[schema] payment_rate_cards seeded");
  }

  // Backfill older rows that already sent WhatsApp
  await pool.execute(
    `UPDATE payment_lines SET whatsapp_status = 'sent'
     WHERE whatsapp_sent_at IS NOT NULL AND whatsapp_status = 'pending'`
  );
}
