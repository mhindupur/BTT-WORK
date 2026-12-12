-- Same-as-owner toggle, passbook category, and extra driver/bank scalar fields

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_same_as_owner');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_same_as_owner TINYINT(1) NOT NULL DEFAULT 0 AFTER driver_phone',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_aadhaar_number');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_aadhaar_number VARCHAR(12) NULL AFTER driver_blood_group',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_police_verification_expiry');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_police_verification_expiry DATE NULL AFTER driver_aadhaar_number',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_badge_expiry');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_badge_expiry DATE NULL AFTER driver_police_verification_expiry',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='passbook_category');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN passbook_category VARCHAR(32) NULL DEFAULT ''OWNER'' AFTER account_bank_name',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='pan_number');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN pan_number VARCHAR(16) NULL AFTER passbook_category',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='party_aadhaar_number');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN party_aadhaar_number VARCHAR(12) NULL AFTER pan_number',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='sub_vendor_code');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN sub_vendor_code VARCHAR(8) NULL AFTER party_aadhaar_number',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- Legacy DRIVER_OWNER → OWN + same-as-owner
UPDATE vehicles
SET ownership = 'OWN', driver_same_as_owner = 1
WHERE ownership = 'DRIVER_OWNER';
