/**
 * Allow email channel on document expiry reminder logs.
 * Safe to run on every boot (idempotent).
 */
import { pool } from "./db.js";

export async function ensureExpirySchema() {
  const [cols] = await pool.execute(
    `SELECT COLUMN_TYPE AS t FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'document_expiry_reminders' AND COLUMN_NAME = 'channel'`
  );
  const type = String(cols[0]?.t || "");
  if (type && !type.includes("'email'")) {
    await pool.execute(
      "ALTER TABLE document_expiry_reminders MODIFY COLUMN channel ENUM('whatsapp','in_app','stub','email') NOT NULL DEFAULT 'whatsapp'"
    );
    console.log("[schema] document_expiry_reminders.channel +email");
  }

  const [idx] = await pool.execute(
    `SELECT INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'document_expiry_reminders' AND INDEX_NAME = 'uq_reminder_once'
     GROUP BY INDEX_NAME`
  );
  const colsList = String(idx[0]?.cols || "");
  if (colsList && !colsList.includes("channel")) {
    await pool.execute("ALTER TABLE document_expiry_reminders DROP INDEX uq_reminder_once");
    await pool.execute(
      `ALTER TABLE document_expiry_reminders
       ADD UNIQUE KEY uq_reminder_once (
         entity_type, entity_id, doc_type, expiry_date, days_before, recipient_role, channel
       )`
    );
    console.log("[schema] document_expiry_reminders unique key includes channel");
  }
}
