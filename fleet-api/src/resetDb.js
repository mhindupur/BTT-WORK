/**
 * Wipe btt_fleet to a clean schema and create ONLY the admin login.
 *
 * Usage (from fleet-api/):
 *   CONFIRM=YES npm run reset:clean
 *   CONFIRM=YES node src/resetDb.js
 *   CONFIRM=YES BACKUP=1 node src/resetDb.js   # optional mysqldump first
 *
 * Reads DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PHONE from .env
 * Does NOT run the demo seed (no site manager / account manager / demo site).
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
DANGER: This DROPS all fleet tables and recreates an empty schema with admin only.

Re-run with confirmation:
  CONFIRM=YES npm run reset:clean

Optional backup first:
  CONFIRM=YES BACKUP=1 npm run reset:clean
`);
    process.exit(1);
  }
}

function mysqlArgs(cfg, extra = []) {
  const args = [
    `-h${cfg.host}`,
    `-P${cfg.port}`,
    `-u${cfg.user}`,
    cfg.password ? `-p${cfg.password}` : "",
    ...extra,
  ].filter(Boolean);
  return args;
}

function runMysql(cfg, sqlFileOrArgs, { stdinFile } = {}) {
  const args = Array.isArray(sqlFileOrArgs)
    ? mysqlArgs(cfg, sqlFileOrArgs)
    : mysqlArgs(cfg, [cfg.database]);
  const opts = {
    encoding: "utf8",
    env: process.env,
    input: stdinFile ? fs.readFileSync(stdinFile) : undefined,
  };
  const r = spawnSync("mysql", args, opts);
  if (r.status !== 0) {
    throw new Error((r.stderr || r.stdout || `mysql exited ${r.status}`).toString().trim());
  }
  return r;
}

function backup(cfg) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out = path.join(
    process.env.HOME || "/tmp",
    `btt_fleet_backup_${stamp}.sql`
  );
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

async function createAdmin(cfg) {
  const email = (process.env.ADMIN_EMAIL || "admin@btt.fleet").trim().toLowerCase();
  const pass = process.env.ADMIN_PASSWORD || "Admin@123";
  const phone = process.env.ADMIN_PHONE || "+919999000001";
  const hash = await bcrypt.hash(pass, 10);

  const conn = await mysql.createConnection({
    host: cfg.host,
    port: Number(cfg.port),
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
  });
  try {
    await conn.execute(
      `INSERT INTO users (email, password_hash, role, full_name, phone, is_active)
       VALUES (?,?,?,?,?,1)`,
      [email, hash, "admin", "BTT Administrator", phone]
    );
  } finally {
    await conn.end();
  }
  return { email, pass, phone };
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

  console.log(`[reset] Applying ${schemaPath}`);
  runMysql(cfg, [cfg.database], { stdinFile: schemaPath });
  console.log("[reset] Schema applied (all operational data cleared)");

  const admin = await createAdmin(cfg);
  console.log("[reset] Admin login created:");
  console.log(`         email:    ${admin.email}`);
  console.log(`         password: ${admin.pass}`);
  console.log(`         phone:    ${admin.phone}`);

  // Re-ensure masters (schema already inserts them; safe if indexes differ)
  const { ensureDefaultVehicleTypes } = await import("./routes/vehicleTypes.js");
  const { ensureDefaultGpsVendors } = await import("./routes/gpsVendors.js");
  await ensureDefaultVehicleTypes();
  await ensureDefaultGpsVendors();
  console.log("[reset] Default vehicle types + GPS systems ensured");
  console.log("[reset] Done. Restart API if needed: pm2 restart btt-fleet-api");
}

main().catch((e) => {
  console.error("[reset] FAILED:", e.message || e);
  process.exit(1);
});
