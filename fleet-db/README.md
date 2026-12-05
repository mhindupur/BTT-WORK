# fleet-db

1. **Fresh database:** `mysql … < schema.sql`
2. **Existing database:** apply unread `migration_0XX_*.sql` files in numeric order
3. `init-database.sql` only creates the `btt_fleet` database
4. **Clean reset (admin only):** from repo root  
   `CONFIRM=YES npm --prefix fleet-api run reset:clean`  
   or `./fleet-db/reset-clean.sh`  
   Optional dump first: `CONFIRM=YES BACKUP=1 npm --prefix fleet-api run reset:clean`  
   Uses `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `fleet-api/.env`. Do **not** run `npm run seed` after this if you want admin-only.  
   Masters only (vehicle types + GPS): `npm --prefix fleet-api run seed:masters`

Latest notable migration: `migration_018_vehicle_types_name_pax_unique.sql` (vehicle type uniqueness = name + passengers).
