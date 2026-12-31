/**
 * Diagnose login email conflicts.
 * Usage: node src/lookupUser.js guruprasad@bttcabs.com
 */
import "./loadEnv.js";
import { query, pool } from "./db.js";

async function main() {
  const email = String(process.argv[2] || "")
    .trim()
    .toLowerCase();
  if (!email) {
    console.error("Usage: node src/lookupUser.js <email-or-login>");
    process.exit(1);
  }
  const rows = await query(
    `SELECT id, email, role, full_name, phone, is_active, created_at
     FROM users WHERE email = ? OR email LIKE ? ORDER BY id`,
    [email, `%${email}%`]
  );
  if (!rows.length) {
    console.log(`[lookup] No users matching ${email}`);
  } else {
    console.log(`[lookup] ${rows.length} user(s):`);
    for (const r of rows) {
      console.log(
        `  id=${r.id} role=${r.role} active=${r.is_active} email=${r.email} name=${r.full_name} phone=${r.phone || "—"}`
      );
    }
  }
  const all = await query(
    `SELECT role, COUNT(*) AS c FROM users GROUP BY role ORDER BY role`
  );
  console.log("[lookup] users by role:", all);
}

main()
  .catch((e) => {
    console.error("[lookup] FAILED:", e.message || e);
    process.exit(1);
  })
  .finally(() => pool.end());
