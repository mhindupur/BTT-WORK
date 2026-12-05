# fleet-db

1. **Fresh database:** `mysql … < schema.sql`
2. **Existing database:** apply unread `migration_0XX_*.sql` files in numeric order
3. `init-database.sql` only creates the `btt_fleet` database

Latest notable migration: `migration_018_vehicle_types_name_pax_unique.sql` (vehicle type uniqueness = name + passengers).
