-- Allow same vehicle type name with different passenger counts
-- (e.g. SUV 5-seater and SUV 3-seater). Block exact name + passengers duplicates.
SET @db := DATABASE();

-- Drop legacy name-only uniqueness when present
SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'vehicle_types' AND INDEX_NAME = 'uq_vehicle_types_name'
);
SET @sql := IF(@idx > 0, 'ALTER TABLE vehicle_types DROP INDEX uq_vehicle_types_name', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- Add composite uniqueness (name + passenger_count) when missing
SET @idx2 := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'vehicle_types' AND INDEX_NAME = 'uq_vehicle_types_name_pax'
);
SET @sql2 := IF(
  @idx2 = 0,
  'ALTER TABLE vehicle_types ADD UNIQUE KEY uq_vehicle_types_name_pax (name, passenger_count)',
  'SELECT 1'
);
PREPARE s2 FROM @sql2; EXECUTE s2; DEALLOCATE PREPARE s2;
