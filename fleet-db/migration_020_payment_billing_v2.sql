-- Billing Format v2: multi-sheet settlement lines + HOLD / WhatsApp status
-- Apply: mysql … < fleet-db/migration_020_payment_billing_v2.sql

ALTER TABLE payment_lines
  ADD COLUMN sheet_name VARCHAR(128) NULL AFTER batch_id,
  ADD COLUMN remarks TEXT NULL AFTER raw_row,
  ADD COLUMN is_hold TINYINT(1) NOT NULL DEFAULT 0 AFTER remarks,
  ADD COLUMN line_details JSON NULL AFTER is_hold,
  ADD COLUMN whatsapp_status ENUM(
    'pending',
    'sent',
    'failed',
    'skipped_hold',
    'skipped_no_mobile'
  ) NOT NULL DEFAULT 'pending' AFTER whatsapp_sent_at,
  ADD COLUMN whatsapp_error VARCHAR(512) NULL AFTER whatsapp_status;

UPDATE payment_lines
SET whatsapp_status = 'sent'
WHERE whatsapp_sent_at IS NOT NULL AND whatsapp_status = 'pending';

ALTER TABLE payment_lines
  ADD KEY ix_pay_line_hold (is_hold),
  ADD KEY ix_pay_line_wa_status (whatsapp_status);
