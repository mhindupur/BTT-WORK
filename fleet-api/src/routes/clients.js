import { Router } from "express";
import bcrypt from "bcryptjs";
import { query, queryOne, execute } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { normalizeSiteCode } from "../utils/vehicleReg.js";
import { DEFAULT_SLA_MAX_AGE_YEARS, clampSlaYears } from "../utils/vehicleSla.js";
import { sendSiteManagerCredentialsEmail } from "../services/mail.js";

const r = Router();
r.use(requireAuth, requireAdmin);

const CLIENT_COLS = `c.id, c.name, c.site_code, c.email, c.phone, c.address, c.latitude, c.longitude,
  c.start_date, c.vendor_type, c.sla_max_age_years, c.is_active, c.inactive_date, c.created_at,
  TIMESTAMPDIFF(YEAR, c.start_date, CURDATE()) AS site_age_years,
  TIMESTAMPDIFF(MONTH, c.start_date, CURDATE()) AS site_age_months,
  (SELECT GROUP_CONCAT(u.full_name ORDER BY u.full_name SEPARATOR ', ')
     FROM client_account_managers cam
     JOIN users u ON u.id = cam.user_id
    WHERE cam.client_id = c.id) AS account_manager_names,
  (SELECT GROUP_CONCAT(cam.user_id ORDER BY cam.user_id)
     FROM client_account_managers cam
    WHERE cam.client_id = c.id) AS account_manager_user_ids,
  (SELECT sm.id FROM site_managers sm WHERE sm.client_id = c.id ORDER BY sm.id ASC LIMIT 1) AS site_manager_id,
  (SELECT u.full_name FROM site_managers sm JOIN users u ON u.id = sm.user_id
    WHERE sm.client_id = c.id ORDER BY sm.id ASC LIMIT 1) AS site_manager_name,
  (SELECT sm.notification_email FROM site_managers sm
    WHERE sm.client_id = c.id ORDER BY sm.id ASC LIMIT 1) AS site_manager_email,
  (SELECT u.phone FROM site_managers sm JOIN users u ON u.id = sm.user_id
    WHERE sm.client_id = c.id ORDER BY sm.id ASC LIMIT 1) AS site_manager_phone,
  (SELECT sm.location_label FROM site_managers sm
    WHERE sm.client_id = c.id ORDER BY sm.id ASC LIMIT 1) AS site_manager_location`;

function pickClientFields(body, existing = {}) {
  const out = {
    name: existing.name ?? null,
    site_code: existing.site_code ?? null,
    email: existing.email ?? null,
    phone: existing.phone ?? null,
    address: existing.address ?? null,
    latitude: existing.latitude ?? null,
    longitude: existing.longitude ?? null,
    start_date: existing.start_date ? toYmd(existing.start_date) : null,
    vendor_type: existing.vendor_type ?? null,
    sla_max_age_years: existing.sla_max_age_years ?? null,
    is_active: existing.is_active == null ? 1 : existing.is_active ? 1 : 0,
    inactive_date: existing.inactive_date ? toYmd(existing.inactive_date) : null,
  };
  if (Object.prototype.hasOwnProperty.call(body, "name")) {
    out.name = body.name ? String(body.name).trim() : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "site_code") || (!existing.id && body.site_code != null)) {
    const code = normalizeSiteCode(body.site_code);
    out.site_code = code;
  }
  for (const k of ["email", "phone", "address", "start_date"]) {
    if (Object.prototype.hasOwnProperty.call(body, k)) {
      const v = body[k];
      out[k] = v === "" || v == null ? null : String(v);
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, "vendor_type")) {
    const v = String(body.vendor_type || "").toUpperCase();
    out.vendor_type = v === "SINGLE" || v === "MULTIPLE" ? v : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "latitude")) {
    const n = body.latitude === "" || body.latitude == null ? null : Number(body.latitude);
    out.latitude = Number.isFinite(n) ? n : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "longitude")) {
    const n = body.longitude === "" || body.longitude == null ? null : Number(body.longitude);
    out.longitude = Number.isFinite(n) ? n : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "sla_max_age_years")) {
    if (body.sla_max_age_years === "" || body.sla_max_age_years == null) {
      out.sla_max_age_years = DEFAULT_SLA_MAX_AGE_YEARS;
    } else {
      out.sla_max_age_years = clampSlaYears(body.sla_max_age_years, DEFAULT_SLA_MAX_AGE_YEARS);
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, "is_active")) {
    out.is_active = body.is_active === false || body.is_active === 0 || body.is_active === "0" ? 0 : 1;
  }
  if (Object.prototype.hasOwnProperty.call(body, "inactive_date")) {
    const v = body.inactive_date;
    out.inactive_date = v === "" || v == null ? null : String(v).slice(0, 10);
  }
  // Active sites must not keep an inactive date; inactive sites require one.
  if (out.is_active) {
    out.inactive_date = null;
  } else if (
    Object.prototype.hasOwnProperty.call(body, "is_active") ||
    Object.prototype.hasOwnProperty.call(body, "inactive_date")
  ) {
    if (!out.inactive_date) {
      // default to today when deactivating without an explicit date
      out.inactive_date = new Date().toISOString().slice(0, 10);
    }
  }
  return out;
}

function toYmd(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(value).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const mo = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${mo}-${d}`;
  }
  return s.slice(0, 10);
}

function assertInactiveDateRules(f) {
  if (!f.is_active && !f.inactive_date) {
    return { error: "inactive_date required when site is inactive", status: 400 };
  }
  const inactive = toYmd(f.inactive_date);
  if (inactive && !/^\d{4}-\d{2}-\d{2}$/.test(inactive)) {
    return { error: "inactive_date must be YYYY-MM-DD", status: 400 };
  }
  f.inactive_date = inactive;
  f.start_date = toYmd(f.start_date) || f.start_date;
  // Effective inactive date may be today even when a site start date is later
  // or stored as a Date object. Do not block deactivation on start_date.
  return null;
}

function parseAmUserIds(body) {
  if (Array.isArray(body.account_manager_user_ids)) {
    return body.account_manager_user_ids.map(Number).filter(Boolean);
  }
  if (Object.prototype.hasOwnProperty.call(body, "account_manager_user_id")) {
    const v = body.account_manager_user_id;
    if (v === "" || v == null) return [];
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? [n] : [];
  }
  return null;
}

function pickSiteManager(body) {
  const sm = body.site_manager || null;
  if (!sm || typeof sm !== "object") return null;
  return {
    email: sm.email ? String(sm.email).trim().toLowerCase() : "",
    full_name: sm.full_name ? String(sm.full_name).trim() : "",
    phone: sm.phone ? String(sm.phone).trim() : null,
    password: sm.password != null ? String(sm.password) : "",
    location_label: sm.location_label ? String(sm.location_label).trim() : null,
  };
}

async function assertAccountManagers(ids) {
  for (const uid of ids) {
    const u = await queryOne(
      "SELECT id FROM users WHERE id = ? AND role = 'account_manager' AND is_active = 1",
      [uid]
    );
    if (!u) return { error: `Invalid account manager user_id ${uid}`, status: 400 };
  }
  return null;
}

async function syncAccountManagers(clientId, userIds) {
  await execute("DELETE FROM client_account_managers WHERE client_id = ?", [clientId]);
  for (const uid of userIds) {
    await execute("INSERT INTO client_account_managers (client_id, user_id) VALUES (?,?)", [
      clientId,
      uid,
    ]);
  }
}

async function createSiteManagerForClient(clientId, sm, siteCode) {
  const loginCode = String(siteCode || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!loginCode || loginCode.length < 8) {
    return { error: "site_code required for Site Manager login (8–10 alphanumeric)", status: 400 };
  }
  if (!sm.full_name) {
    return { error: "site_manager.full_name required", status: 400 };
  }
  if (!sm.password || sm.password.length < 6) {
    return { error: "site_manager.password required (min 6 characters)", status: 400 };
  }
  // Optional notification email; login is site_code (stored lowercase in users.email for uniqueness)
  const notifyEmail = sm.email ? String(sm.email).trim().toLowerCase() : null;
  if (notifyEmail) {
    const exists = await queryOne("SELECT id FROM users WHERE email = ?", [notifyEmail]);
    if (exists) return { error: "Site manager email already in use", status: 409 };
  }
  const loginKey = loginCode.toLowerCase();
  const loginTaken = await queryOne("SELECT id FROM users WHERE email = ?", [loginKey]);
  if (loginTaken) return { error: "Site code already used as a login", status: 409 };

  const hash = await bcrypt.hash(sm.password, 10);
  // users.email holds site_code login (lowercase). Optional notify email on site_managers.notification_email.
  const ures = await execute(
    "INSERT INTO users (email, password_hash, role, full_name, phone) VALUES (?,?,?,?,?)",
    [loginKey, hash, "site_manager", sm.full_name, sm.phone]
  );
  await execute(
    "INSERT INTO site_managers (user_id, client_id, location_label, notification_email) VALUES (?,?,?,?)",
    [ures.insertId, clientId, sm.location_label, notifyEmail]
  );
  return { ok: true, user_id: ures.insertId };
}

async function updatePrimarySiteManager(clientId, sm, siteCode) {
  const existing = await queryOne(
    "SELECT sm.id, sm.user_id FROM site_managers sm WHERE sm.client_id = ? ORDER BY sm.id ASC LIMIT 1",
    [clientId]
  );
  if (!existing) {
    if (!sm) return null;
    return createSiteManagerForClient(clientId, sm, siteCode);
  }
  if (!sm) return null;
  if (sm.full_name || sm.phone != null) {
    await execute(
      "UPDATE users SET full_name = COALESCE(?, full_name), phone = COALESCE(?, phone) WHERE id = ?",
      [sm.full_name || null, sm.phone, existing.user_id]
    );
  }
  if (sm.location_label != null) {
    await execute("UPDATE site_managers SET location_label = ? WHERE id = ?", [
      sm.location_label,
      existing.id,
    ]);
  }
  // Optional notification email (login remains site_code)
  await execute("UPDATE site_managers SET notification_email = ? WHERE id = ?", [
    sm.email ? String(sm.email).trim().toLowerCase() : null,
    existing.id,
  ]);
  if (sm.password && sm.password.length >= 6) {
    const hash = await bcrypt.hash(sm.password, 10);
    await execute("UPDATE users SET password_hash = ? WHERE id = ?", [hash, existing.user_id]);
  }
  return { ok: true, user_id: existing.user_id };
}

function enrichClientRow(row) {
  if (!row) return row;
  const ids = String(row.account_manager_user_ids || "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter(Boolean);
  return { ...row, account_manager_user_ids: ids };
}

r.get("/", async (_req, res) => {
  const rows = await query(`SELECT ${CLIENT_COLS} FROM clients c ORDER BY c.id DESC`);
  res.json(rows.map(enrichClientRow));
});

r.post("/", async (req, res) => {
  const body = req.body || {};
  const f = pickClientFields(body);
  if (!f.name) return res.status(400).json({ error: "name required" });
  if (!f.site_code) {
    return res.status(400).json({
      error: "site_code required — 8 to 10 letters/digits (alphanumeric), used as Site Manager login",
    });
  }
  const clash = await queryOne("SELECT id FROM clients WHERE site_code = ?", [f.site_code]);
  if (clash) return res.status(409).json({ error: "Site code already in use" });

  const amIds = parseAmUserIds(body) || [];
  if (!amIds.length) {
    return res.status(400).json({ error: "Account manager is required when creating a site" });
  }
  const amErr = await assertAccountManagers(amIds);
  if (amErr) return res.status(amErr.status).json({ error: amErr.error });

  const sm = pickSiteManager(body);
  if (!sm) {
    return res.status(400).json({
      error: "site_manager required — full_name, email, password (min 6)",
    });
  }
  if (!sm.email) {
    return res.status(400).json({
      error: "site_manager.email required — login credentials are emailed to the site manager",
    });
  }

  if (f.sla_max_age_years == null) f.sla_max_age_years = DEFAULT_SLA_MAX_AGE_YEARS;
  else f.sla_max_age_years = clampSlaYears(f.sla_max_age_years, DEFAULT_SLA_MAX_AGE_YEARS);

  const inactiveErr = assertInactiveDateRules(f);
  if (inactiveErr) return res.status(inactiveErr.status).json({ error: inactiveErr.error });

  const isActive = f.is_active === 0 || f.is_active === false ? 0 : 1;
  const result = await execute(
    `INSERT INTO clients (name, site_code, email, phone, address, latitude, longitude, start_date, vendor_type, sla_max_age_years, is_active, inactive_date)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      f.name,
      f.site_code,
      f.email || sm.email || null,
      f.phone,
      f.address,
      f.latitude,
      f.longitude,
      f.start_date,
      f.vendor_type,
      f.sla_max_age_years,
      isActive,
      isActive ? null : f.inactive_date,
    ]
  );
  const clientId = result.insertId;
  await syncAccountManagers(clientId, amIds);

  const smRes = await createSiteManagerForClient(clientId, sm, f.site_code);
  if (smRes.error) {
    await execute("DELETE FROM clients WHERE id = ?", [clientId]);
    return res.status(smRes.status).json({ error: smRes.error });
  }

  const loginUrl = (process.env.PUBLIC_WEB_ORIGIN || "").split(",")[0]?.trim() || null;
  const mailRes = await sendSiteManagerCredentialsEmail({
    to: sm.email,
    fullName: sm.full_name,
    siteName: f.name,
    siteCode: f.site_code,
    password: sm.password,
    loginUrl,
  });

  res.status(201).json({
    ...enrichClientRow(await queryOne(`SELECT ${CLIENT_COLS} FROM clients c WHERE c.id = ?`, [clientId])),
    credentials_email: {
      ok: Boolean(mailRes.ok),
      channel: mailRes.channel || null,
      error: mailRes.error || null,
      to: sm.email,
    },
  });
});

r.patch("/:id", async (req, res) => {
  const existing = await queryOne("SELECT * FROM clients WHERE id = ?", [req.params.id]);
  if (!existing) return res.status(404).json({ error: "Not found" });
  const body = req.body || {};
  const f = pickClientFields(body, existing);
  if (!f.name) return res.status(400).json({ error: "name required" });
  if (!f.site_code) {
    return res.status(400).json({
      error: "site_code required — 8 to 10 letters/digits (alphanumeric), used as Site Manager login",
    });
  }
  const clash = await queryOne("SELECT id FROM clients WHERE site_code = ? AND id <> ?", [
    f.site_code,
    existing.id,
  ]);
  if (clash) return res.status(409).json({ error: "Site code already in use" });

  const amIds = parseAmUserIds(body);
  if (amIds) {
    if (!amIds.length) {
      return res.status(400).json({ error: "Account manager is required" });
    }
    const amErr = await assertAccountManagers(amIds);
    if (amErr) return res.status(amErr.status).json({ error: amErr.error });
  }

  const nextActive = Object.prototype.hasOwnProperty.call(body, "is_active")
    ? f.is_active
    : existing.is_active == null
      ? 1
      : existing.is_active
        ? 1
        : 0;
  f.is_active = nextActive;
  if (nextActive) {
    f.inactive_date = null;
  } else if (!Object.prototype.hasOwnProperty.call(body, "inactive_date") && existing.inactive_date) {
    f.inactive_date = String(existing.inactive_date).slice(0, 10);
  } else if (!f.inactive_date) {
    f.inactive_date = new Date().toISOString().slice(0, 10);
  }

  const inactiveErr = assertInactiveDateRules(f);
  if (inactiveErr) return res.status(inactiveErr.status).json({ error: inactiveErr.error });

  await execute(
    `UPDATE clients SET name=?, site_code=?, email=?, phone=?, address=?, latitude=?, longitude=?,
      start_date=?, vendor_type=?, sla_max_age_years=?, is_active=?, inactive_date=? WHERE id=?`,
    [
      f.name,
      f.site_code,
      f.email,
      f.phone,
      f.address,
      f.latitude,
      f.longitude,
      f.start_date,
      f.vendor_type,
      clampSlaYears(
        f.sla_max_age_years ?? existing.sla_max_age_years,
        DEFAULT_SLA_MAX_AGE_YEARS
      ),
      nextActive,
      nextActive ? null : f.inactive_date,
      existing.id,
    ]
  );
  if (amIds) await syncAccountManagers(existing.id, amIds);

  // Keep Site Manager login in sync with site_code
  if (f.site_code && f.site_code !== existing.site_code) {
    const smRow = await queryOne(
      "SELECT user_id FROM site_managers WHERE client_id = ? ORDER BY id ASC LIMIT 1",
      [existing.id]
    );
    if (smRow) {
      const loginKey = String(f.site_code).toLowerCase();
      const taken = await queryOne("SELECT id FROM users WHERE email = ? AND id <> ?", [
        loginKey,
        smRow.user_id,
      ]);
      if (taken) return res.status(409).json({ error: "Site code already used as a login" });
      await execute("UPDATE users SET email = ? WHERE id = ?", [loginKey, smRow.user_id]);
    }
  }

  const sm = pickSiteManager(body);
  if (sm) {
    const smRes = await updatePrimarySiteManager(existing.id, sm, f.site_code);
    if (smRes?.error) return res.status(smRes.status).json({ error: smRes.error });
  }

  res.json(
    enrichClientRow(await queryOne(`SELECT ${CLIENT_COLS} FROM clients c WHERE c.id = ?`, [existing.id]))
  );
});

r.delete("/:id", async (req, res) => {
  await execute("DELETE FROM clients WHERE id = ?", [req.params.id]);
  res.status(204).end();
});

export default r;
