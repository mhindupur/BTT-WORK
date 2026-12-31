/**
 * Print DB health: users by role, sites, masters.
 * Usage: npm run db:status
 */
import "./loadEnv.js";
import { query, pool } from "./db.js";

async function count(sql) {
  try {
    const rows = await query(sql);
    return Number(rows[0]?.c || 0);
  } catch (e) {
    return `ERR:${e.message}`;
  }
}

async function main() {
  const tables = await query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`
  ).catch((e) => [{ name: `ERR ${e.message}` }]);

  console.log(`[db:status] tables (${tables.length}):`, tables.map((t) => t.name).join(", "));

  const users = await query(
    `SELECT id, email, role, full_name, is_active FROM users ORDER BY id`
  ).catch((e) => {
    console.error("[db:status] users query failed:", e.message);
    return [];
  });
  console.log(`[db:status] users (${users.length}):`);
  for (const u of users) {
    console.log(
      `  id=${u.id} role=${u.role} active=${u.is_active} email=${u.email} name=${u.full_name}`
    );
  }

  console.log("[db:status] counts:", {
    clients: await count("SELECT COUNT(*) c FROM clients"),
    site_managers: await count("SELECT COUNT(*) c FROM site_managers"),
    account_manager_links: await count("SELECT COUNT(*) c FROM client_account_managers"),
    vehicles: await count("SELECT COUNT(*) c FROM vehicles"),
    vehicle_types: await count("SELECT COUNT(*) c FROM vehicle_types"),
    gps_vendors: await count("SELECT COUNT(*) c FROM gps_vendors"),
    drivers: await count("SELECT COUNT(*) c FROM drivers"),
  });
}

main()
  .catch((e) => {
    console.error("[db:status] FAILED:", e.message || e);
    process.exit(1);
  })
  .finally(() => pool.end());
