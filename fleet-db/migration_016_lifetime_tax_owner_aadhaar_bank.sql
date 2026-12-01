-- Lifetime tax, owner Aadhaar, IFSC bank branch/city

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='lifetime_tax');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN lifetime_tax TINYINT(1) NOT NULL DEFAULT 0 AFTER tax_expiry',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='owner_aadhaar_number');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN owner_aadhaar_number VARCHAR(12) NULL AFTER owner_phone',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='account_branch');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN account_branch VARCHAR(128) NULL AFTER account_bank_name',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='account_city');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN account_city VARCHAR(128) NULL AFTER account_branch',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
