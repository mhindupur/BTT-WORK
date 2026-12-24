-- Driver fields on vehicles + document version history (keep superseded files)

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_license_number');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_license_number VARCHAR(64) NULL AFTER driver_phone',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_license_expiry');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_license_expiry DATE NULL AFTER driver_license_number',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_emergency_phone');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_emergency_phone VARCHAR(20) NULL AFTER driver_license_expiry',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_blood_group');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_blood_group VARCHAR(16) NULL AFTER driver_emergency_phone',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_license_path');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_license_path VARCHAR(512) NULL AFTER driver_blood_group',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicles' AND COLUMN_NAME='driver_license_original_filename');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicles ADD COLUMN driver_license_original_filename VARCHAR(512) NULL AFTER driver_license_path',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicle_documents' AND COLUMN_NAME='is_current');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicle_documents ADD COLUMN is_current TINYINT(1) NOT NULL DEFAULT 1 AFTER status',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='vehicle_documents' AND COLUMN_NAME='superseded_at');
SET @sql := IF(@c=0,
  'ALTER TABLE vehicle_documents ADD COLUMN superseded_at DATETIME NULL AFTER is_current',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

UPDATE vehicle_documents SET is_current = 1 WHERE superseded_at IS NULL;
