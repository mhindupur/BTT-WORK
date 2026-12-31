import { Router } from "express";
import bcrypt from "bcryptjs";
import { query, queryOne, execute } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { sendAccountManagerCredentialsEmail } from "../services/mail.js";

const r = Router();
r.use(requireAuth, requireAdmin);

async function loadAccountManager(userId) {
  const u = await queryOne(
    `SELECT id, email, full_name, phone, is_active, created_at
     FROM users WHERE id = ? AND role = 'account_manager'`,
    [userId]
  );
  if (!u) return null;
  const sites = await query(
    `SELECT c.id, c.name, c.site_code
     FROM client_account_managers cam
     JOIN clients c ON c.id = cam.client_id
     WHERE cam.user_id = ?
     ORDER BY c.name`,
    [userId]
  );
  return {
    ...u,
    client_ids: sites.map((s) => Number(s.id)),
    sites,
  };
}

r.get("/", async (_req, res) => {
  const users = await query(
    `SELECT id, email, full_name, phone, is_active, created_at
     FROM users WHERE role = 'account_manager' ORDER BY id DESC`
  );
  const out = [];
  for (const u of users) {
    try {
      const row = await loadAccountManager(u.id);
      if (row) out.push(row);
      else {
        // Still return the user row if site join fails for any reason
        out.push({ ...u, client_ids: [], sites: [] });
      }
    } catch (e) {
      out.push({ ...u, client_ids: [], sites: [], _sites_error: e.message });
    }
  }
  res.json(out);
});

function normalizePhone10(raw) {
  if (raw == null || raw === "") return null;
  const digits = String(raw).replace(/\D/g, "").slice(0, 10);
  if (!digits) return null;
  if (!/^\d{10}$/.test(digits)) {
    return { error: "Phone must be exactly 10 digits" };
  }
  return digits;
}

r.post("/", async (req, res) => {
  const { email, full_name, phone, password, client_ids } = req.body || {};
  if (!email || !full_name) {
    return res.status(400).json({ error: "email, full_name required" });
  }
  const plain = String(password || "").trim();
  if (plain.length < 6) {
    return res.status(400).json({ error: "password required (min 6 characters)" });
  }
  const phoneNorm = normalizePhone10(phone);
  if (phoneNorm && phoneNorm.error) return res.status(400).json({ error: phoneNorm.error });
  const loginEmail = email.trim().toLowerCase();
  const exists = await queryOne(
    "SELECT id, role, full_name, is_active FROM users WHERE email = ?",
    [loginEmail]
  );
  if (exists) {
    if (exists.role === "account_manager") {
      return res.status(409).json({
        error: `Account manager already exists for ${loginEmail} (id ${exists.id}${
          exists.is_active ? "" : ", inactive"
        }). Refresh the page. If the list stays empty, run: npm run lookup:user -- ${loginEmail}`,
        existing_user_id: exists.id,
        existing_role: exists.role,
        is_active: exists.is_active,
      });
    }
    return res.status(409).json({
      error: `Email ${loginEmail} is already used by a ${exists.role} login (${
        exists.full_name || "user"
      }, id ${exists.id}). Logins share one email namespace — use a different email, or remove that user (npm run lookup:user -- ${loginEmail}).`,
      existing_user_id: exists.id,
      existing_role: exists.role,
      is_active: exists.is_active,
    });
  }

  const ids = Array.isArray(client_ids)
    ? client_ids.map(Number).filter(Boolean)
    : req.body?.client_id
      ? [Number(req.body.client_id)]
      : [];

  for (const cid of ids) {
    const c = await queryOne("SELECT id, is_active FROM clients WHERE id = ?", [cid]);
    if (!c) return res.status(400).json({ error: `Invalid client_id ${cid}` });
    if (c.is_active === 0 || c.is_active === false) {
      return res.status(400).json({ error: `Site ${cid} is inactive` });
    }
  }

  const hash = await bcrypt.hash(plain, 10);
  const ures = await execute(
    "INSERT INTO users (email, password_hash, role, full_name, phone, is_active) VALUES (?,?,?,?,?,1)",
    [loginEmail, hash, "account_manager", full_name, phoneNorm]
  );
  for (const cid of ids) {
    await execute(
      "INSERT IGNORE INTO client_account_managers (client_id, user_id) VALUES (?,?)",
      [cid, ures.insertId]
    );
  }

  const loginUrl = (process.env.PUBLIC_WEB_ORIGIN || "").split(",")[0]?.trim() || null;
  const mailRes = await sendAccountManagerCredentialsEmail({
    to: loginEmail,
    fullName: full_name,
    email: loginEmail,
    password: plain,
    loginUrl,
  });

  res.status(201).json({
    ...(await loadAccountManager(ures.insertId)),
    password_set: true,
    credentials_email: {
      ok: Boolean(mailRes.ok),
      channel: mailRes.channel || null,
      error: mailRes.error || null,
      to: loginEmail,
    },
  });
});

r.patch("/:id", async (req, res) => {
  const existing = await queryOne(
    "SELECT id, email FROM users WHERE id = ? AND role = 'account_manager'",
    [req.params.id]
  );
  if (!existing) return res.status(404).json({ error: "Not found" });

  const { email, full_name, phone, is_active, client_ids } = req.body || {};
  let phoneNorm = null;
  if (phone != null) {
    phoneNorm = normalizePhone10(phone);
    if (phoneNorm && phoneNorm.error) return res.status(400).json({ error: phoneNorm.error });
  }

  let nextEmail = null;
  if (email != null) {
    nextEmail = String(email).trim().toLowerCase();
    if (!nextEmail) return res.status(400).json({ error: "email required" });
    if (nextEmail !== String(existing.email || "").toLowerCase()) {
      const clash = await queryOne(
        "SELECT id, role, full_name, is_active FROM users WHERE email = ? AND id <> ?",
        [nextEmail, existing.id]
      );
      if (clash) {
        return res.status(409).json({
          error: `Email ${nextEmail} is already used by a ${clash.role} login (${
            clash.full_name || "user"
          }, id ${clash.id}). Use a different email.`,
          existing_user_id: clash.id,
          existing_role: clash.role,
          is_active: clash.is_active,
        });
      }
    }
  }

  if (nextEmail != null || full_name != null || phone != null || is_active != null) {
    await execute(
      `UPDATE users SET
        email = COALESCE(?, email),
        full_name = COALESCE(?, full_name),
        phone = CASE WHEN ? THEN ? ELSE phone END,
        is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        nextEmail,
        full_name ?? null,
        phone != null ? 1 : 0,
        phone != null ? phoneNorm : null,
        is_active == null ? null : is_active ? 1 : 0,
        existing.id,
      ]
    );
  }

  if (Array.isArray(client_ids)) {
    const ids = client_ids.map(Number).filter(Boolean);
    for (const cid of ids) {
      const c = await queryOne("SELECT id FROM clients WHERE id = ?", [cid]);
      if (!c) return res.status(400).json({ error: `Invalid client_id ${cid}` });
    }
    await execute("DELETE FROM client_account_managers WHERE user_id = ?", [existing.id]);
    for (const cid of ids) {
      await execute("INSERT INTO client_account_managers (client_id, user_id) VALUES (?,?)", [
        cid,
        existing.id,
      ]);
    }
  }

  res.json(await loadAccountManager(existing.id));
});

r.post("/:id/reset-password", async (req, res) => {
  const existing = await queryOne(
    "SELECT id FROM users WHERE id = ? AND role = 'account_manager'",
    [req.params.id]
  );
  if (!existing) return res.status(404).json({ error: "Not found" });
  const newPassword = String(req.body?.new_password || "").trim();
  if (newPassword.length < 6) {
    return res.status(400).json({ error: "new_password required (min 6 characters)" });
  }
  const hash = await bcrypt.hash(newPassword, 10);
  await execute("UPDATE users SET password_hash = ? WHERE id = ?", [hash, existing.id]);
  res.json({ ok: true, password_set: true });
});

r.delete("/:id", async (req, res) => {
  const existing = await queryOne(
    "SELECT id FROM users WHERE id = ? AND role = 'account_manager'",
    [req.params.id]
  );
  if (!existing) return res.status(404).json({ error: "Not found" });
  await execute("DELETE FROM users WHERE id = ?", [existing.id]);
  res.status(204).end();
});

export default r;
