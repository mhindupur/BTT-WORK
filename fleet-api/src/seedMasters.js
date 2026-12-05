/**
 * Insert default Vehicle Types + GPS systems (idempotent).
 * Does not touch users, sites, or vehicles.
 *
 * Usage:
 *   npm run seed:masters
 *   node src/seedMasters.js
 */
import "./loadEnv.js";
import { query, pool } from "./db.js";
import { ensureDefaultVehicleTypes } from "./routes/vehicleTypes.js";
import { ensureDefaultGpsVendors } from "./routes/gpsVendors.js";

async function assertTables() {
  const need = ["vehicle_types", "gps_vendors"];
  for (const table of need) {
    const rows = await query(
      `SELECT COUNT(*) AS c FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
      [table]
    );
    if (!Number(rows[0]?.c || 0)) {
      throw new Error(
        `Table '${table}' is missing. Apply schema first:\n` +
          `  cd /opt/btt/BTT-WORK\n` +
          `  mysql -ubtt -p -h 127.0.0.1 btt_fleet < fleet-db/schema.sql\n` +
          `  npm --prefix fleet-api run ensure:admin\n` +
          `  npm --prefix fleet-api run seed:masters`
      );
    }
  }
}

async function main() {
  await assertTables();
  await ensureDefaultVehicleTypes();
  await ensureDefaultGpsVendors();

  const types = await query(
    `SELECT id, name, code, passenger_count, is_active
     FROM vehicle_types ORDER BY sort_order ASC, name ASC`
  );
  const gps = await query(
    `SELECT id, name, code, is_active
     FROM gps_vendors ORDER BY sort_order ASC, name ASC`
  );

  console.log(`[seed:masters] Vehicle types (${types.length}):`);
  for (const t of types) {
    console.log(
      `  - ${t.name}${t.passenger_count != null ? ` (${t.passenger_count} pax)` : ""} [${t.code || "—"}] ${
        t.is_active ? "Active" : "Inactive"
      }`
    );
  }
  console.log(`[seed:masters] GPS systems (${gps.length}):`);
  for (const g of gps) {
    console.log(`  - ${g.name} [${g.code || "—"}] ${g.is_active ? "Active" : "Inactive"}`);
  }
  console.log("[seed:masters] Done.");
}

main()
  .catch((e) => {
    console.error("[seed:masters] FAILED:", e.message || e);
    process.exit(1);
  })
  .finally(() => pool.end());
