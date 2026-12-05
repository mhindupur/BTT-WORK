-- Soft-disable sites (clients) without deleting history.
ALTER TABLE clients
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER sla_max_age_years;

UPDATE clients SET is_active = 1 WHERE is_active IS NULL;
