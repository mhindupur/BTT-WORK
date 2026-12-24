/**
 * Create or reset the admin login from fleet-api/.env
 * (ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PHONE). Does not wipe other data.
 *
 * Usage:
 *   npm run ensure:admin
 *   node src/ensureAdmin.js
 */
import "./loadEnv.js";
import bcrypt from "bcryptjs";
import { execute, queryOne, pool } from "./db.js";

async function main() {
  const email = (process.env.ADMIN_EMAIL || "admin@btt.fleet").trim().toLowerCase();
  const pass = process.env.ADMIN_PASSWORD || "Admin@123";
  const phone = process.env.ADMIN_PHONE || null;
  const hash = await bcrypt.hash(pass, 10);

  const existing = await queryOne("SELECT id, role, is_active, phone FROM users WHERE email = ?", [
    email,
  ]);

  if (!existing) {
    await execute(
      `INSERT INTO users (email, password_hash, role, full_name, phone, is_active)
       VALUES (?,?,?,?,?,1)`,
      [email, hash, "admin", "BTT Administrator", phone]
    );
    console.log(`[ensure-admin] Created admin ${email}`);
  } else {
    if (existing.role !== "admin") {
      throw new Error(
        `User ${email} exists with role=${existing.role}. Refusing to overwrite non-admin.`
      );
    }
    await execute(
      `UPDATE users SET password_hash = ?, is_active = 1,
        phone = COALESCE(?, phone), full_name = COALESCE(full_name, 'BTT Administrator')
       WHERE id = ?`,
      [hash, phone, existing.id]
    );
    console.log(`[ensure-admin] Reset password for admin ${email} (id=${existing.id})`);
  }

  console.log(`[ensure-admin] Login: ${email} / ${pass}`);
  if (phone) {
    console.log(
      `[ensure-admin] Phone set (${phone}). After password OK, login asks for WhatsApp OTP (or stub OTP in API logs if WHATSAPP_PROVIDER=stub).`
    );
  } else {
    console.log("[ensure-admin] No ADMIN_PHONE — password-only admin login.");
  }
}

main()
  .catch((e) => {
    console.error("[ensure-admin] FAILED:", e.message || e);
    process.exit(1);
  })
  .finally(() => pool.end());
