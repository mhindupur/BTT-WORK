/**
 * Nuclear clean reset of btt_fleet:
 *   - optional backup
 *   - DROP every table in the database (handles leftovers from failed schema loads)
 *   - apply fleet-db/schema.sql
 *   - create ONLY admin login
 *   - ensure Vehicle Types + GPS systems masters
 *
 * Result: clean DB with admin + master dropdowns only (no sites / AM / SM / vehicles).
 *
 * Usage (from fleet-api/):
 *   CONFIRM=YES npm run reset:clean
 *   CONFIRM=YES BACKUP=1 npm run reset:clean
 */
import "./loadEnv.js";
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(apiRoot, "..");
const schemaPath = path.join(repoRoot, "fleet-db", "schema.sql");

function parseDatabaseUrl(url) {
  if (!url) throw new Error("DATABASE_URL is required in fleet-api/.env");
  const u = new URL(url);
  return {
    host: u.hostname,
    port: String(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ""),
  };
}

function requireConfirm() {
  const ok =
    String(process.env.CONFIRM || "").trim().toUpperCase() === "YES" ||
    process.argv.includes("--yes");
  if (!ok) {
    console.error(`
DANGER: Wipes ALL data in the fleet database.
Keeps only: admin login + Vehicle Types + GPS systems.

  CONFIRM=YES npm run reset:clean
  CONFIRM=YES BACKUP=1 npm run reset:clean
`);
    process.exit(1);
  }
}

function mysqlArgs(cfg, extra = []) {
  return [
    `-h${cfg.host}`,
    `-P${cfg.port}`,
    `-u${cfg.user}`,
    cfg.password ? `-p${cfg.password}` : "",
    ...extra,
  ].filter(Boolean);
}

function runMysql(cfg, extraArgs, { stdin, stdinFile } = {}) {
  const args = mysqlArgs(cfg, extraArgs);
  const opts = {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 1024 * 1024 * 50,
  };
  if (stdinFile) opts.input = fs.readFileSync(stdinFile);
  else if (stdin != null) opts.input = stdin;
  const r = spawnSync("mysql", args, opts);
  if (r.status !== 0) {
    throw new Error((r.stderr || r.stdout || `mysql exited ${r.status}`).toString().trim());
  }
  return r;
}

function backup(cfg) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out = path.join(process.env.HOME || "/tmp", `btt_fleet_backup_${stamp}.sql`);
  console.log(`[reset] Backup → ${out}`);
  const r = spawnSync(
    "mysqldump",
    mysqlArgs(cfg, ["--single-transaction", "--routines", "--triggers", cfg.database]),
    { encoding: "utf8", maxBuffer: 1024 * 1024 * 200 }
  );
  if (r.status !== 0) {
    throw new Error((r.stderr || `mysqldump exited ${r.status}`).toString().trim());
  }
  fs.writeFileSync(out, r.stdout || "");
  console.log(`[reset] Backup done (${fs.statSync(out).size} bytes)`);
  return out;
}

async function connect(cfg) {
  return mysql.createConnection({
    host: cfg.host,
    port: Number(cfg.port),
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    multipleStatements: true,
  });
}

/** Drop every base table so a half-applied schema cannot leave orphans. */
async function dropAllTables(cfg) {
  const conn = await connect(cfg);
  try {
    const [tables] = await conn.query(
      `SELECT TABLE_NAME AS name FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
      [cfg.database]
    );
    console.log(`[reset] Dropping ${tables.length} existing table(s)…`);
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const t of tables) {
      await conn.query(`DROP TABLE IF EXISTS \`${t.name}\``);
    }
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  } finally {
    await conn.end();
  }
}

async function createAdmin(cfg) {
  const email = (process.env.ADMIN_EMAIL || "admin@btt.fleet").trim().toLowerCase();
  const pass = process.env.ADMIN_PASSWORD || "Admin@123";
  // Empty ADMIN_PHONE → password-only admin login (no WhatsApp OTP)
  const phoneRaw = String(process.env.ADMIN_PHONE || "").trim();
  const phone = phoneRaw || null;
  const hash = await bcrypt.hash(pass, 10);

  const conn = await connect(cfg);
  try {
    const [existing] = await conn.execute("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.length) {
      await conn.execute(
        `UPDATE users SET password_hash=?, role='admin', full_name='BTT Administrator',
         phone=?, is_active=1 WHERE id=?`,
        [hash, phone, existing[0].id]
      );
    } else {
      await conn.execute(
        `INSERT INTO users (email, password_hash, role, full_name, phone, is_active)
         VALUES (?,?,?,?,?,1)`,
        [email, hash, "admin", "BTT Administrator", phone]
      );
    }
  } finally {
    await conn.end();
  }
  return { email, pass, phone };
}

async function verify(cfg) {
  const conn = await connect(cfg);
  try {
    const q = async (sql) => {
      const [rows] = await conn.query(sql);
      return rows;
    };
    const users = await q(
      "SELECT id, email, role, full_name, is_active FROM users ORDER BY id"
    );
    const byRole = await q("SELECT role, COUNT(*) AS c FROM users GROUP BY role");
    const clients = await q("SELECT COUNT(*) AS c FROM clients");
    const amLinks = await q("SELECT COUNT(*) AS c FROM client_account_managers");
    const vehicles = await q("SELECT COUNT(*) AS c FROM vehicles");
    const types = await q(
      "SELECT name, passenger_count, code, is_active FROM vehicle_types ORDER BY sort_order, name"
    );
    const gps = await q(
      "SELECT name, code, is_active FROM gps_vendors ORDER BY sort_order, name"
    );
    return {
      users,
      byRole,
      clients: Number(clients[0]?.c || 0),
      amLinks: Number(amLinks[0]?.c || 0),
      vehicles: Number(vehicles[0]?.c || 0),
      types,
      gps,
    };
  } finally {
    await conn.end();
  }
}

async function main() {
  requireConfirm();
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`schema not found: ${schemaPath}`);
  }
  const cfg = parseDatabaseUrl(process.env.DATABASE_URL);
  console.log(`[reset] Target ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database}`);

  if (String(process.env.BACKUP || "").trim() === "1") {
    backup(cfg);
  }

  await dropAllTables(cfg);

  console.log(`[reset] Applying ${schemaPath}`);
  runMysql(cfg, [cfg.database], { stdinFile: schemaPath });
  console.log("[reset] Schema applied");

  const admin = await createAdmin(cfg);
  console.log("[reset] Admin login:");
  console.log(`         email:    ${admin.email}`);
  console.log(`         password: ${admin.pass}`);
  console.log(
    admin.phone
      ? `         phone:    ${admin.phone} (OTP required on login)`
      : "         phone:    (none — password-only admin login)"
  );

  // Import after schema exists; close shared pool when finished so the process exits.
  const { pool } = await import("./db.js");
  const { ensureDefaultVehicleTypes } = await import("./routes/vehicleTypes.js");
  const { ensureDefaultGpsVendors } = await import("./routes/gpsVendors.js");
  try {
    await ensureDefaultVehicleTypes();
    await ensureDefaultGpsVendors();
  } finally {
    await pool.end().catch(() => {});
  }

  const v = await verify(cfg);
  console.log("[reset] Verification:");
  console.log(`         users:          ${v.users.length} → ${JSON.stringify(v.byRole)}`);
  for (const u of v.users) {
    console.log(`           - [${u.role}] ${u.email} (${u.full_name}) active=${u.is_active}`);
  }
  console.log(`         sites:          ${v.clients}`);
  console.log(`         AM links:       ${v.amLinks}`);
  console.log(`         vehicles:       ${v.vehicles}`);
  console.log(`         vehicle types:  ${v.types.length}`);
  for (const t of v.types) {
    console.log(
      `           - ${t.name}${t.passenger_count != null ? ` (${t.passenger_count}p)` : ""} [${t.code || "—"}]`
    );
  }
  console.log(`         GPS systems:    ${v.gps.length}`);
  for (const g of v.gps) {
    console.log(`           - ${g.name} [${g.code || "—"}]`);
  }

  if (v.users.length !== 1 || v.users[0]?.role !== "admin") {
    throw new Error("Expected exactly one admin user after reset");
  }
  if (v.clients !== 0 || v.amLinks !== 0 || v.vehicles !== 0) {
    throw new Error("Expected zero sites/AM-links/vehicles after reset");
  }
  if (!v.types.length || !v.gps.length) {
    throw new Error("Master vehicle types / GPS systems missing after reset");
  }

  console.log("[reset] Clean. Next:");
  console.log("  1) unset DATABASE_URL && pm2 delete btt-fleet-api && pm2 start …");
  console.log("  2) Create Account Manager (no sites) → then create Site");
  console.log("  Do NOT run: npm run seed   (that adds demo SM/AM/site)");
}

main().catch((e) => {
  console.error("[reset] FAILED:", e.message || e);
  process.exit(1);
});
