-- Site inactive effective date
-- Apply: mysql … < fleet-db/migration_021_clients_inactive_date.sql

ALTER TABLE clients
  ADD COLUMN inactive_date DATE NULL AFTER is_active;

UPDATE clients
SET inactive_date = NULL
WHERE is_active = 1 AND inactive_date IS NOT NULL;
