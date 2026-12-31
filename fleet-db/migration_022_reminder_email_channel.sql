-- Allow email channel and unique reminders per channel
ALTER TABLE document_expiry_reminders
  MODIFY COLUMN channel ENUM('whatsapp','in_app','stub','email') NOT NULL DEFAULT 'whatsapp';

ALTER TABLE document_expiry_reminders
  DROP INDEX uq_reminder_once;

ALTER TABLE document_expiry_reminders
  ADD UNIQUE KEY uq_reminder_once (
    entity_type, entity_id, doc_type, expiry_date, days_before, recipient_role, channel
  );
