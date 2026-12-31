import { Router } from "express";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { query, queryOne, execute, pool } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { parseBillingWorkbook } from "../services/excel.js";
import { sendPaymentLinkWhatsApp } from "../services/whatsapp.js";
import { getPaymentLinkBase } from "../config/publicUrls.js";
import { accountsTeamEmail } from "../config/accountsTeam.js";
import {
  mailStatus,
  sendAccountsAmountMismatchEmail,
  sendAccountsOwnerQueryEmail,
  sendMail,
} from "../services/mail.js";

const upload = multer({ storage: multer.memoryStorage() });

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function parseLineDetails(raw) {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === "object") return parsed;
      return [];
    } catch {
      return [];
    }
  }
  return [];
}

function isHoldRemarks(remarks) {
  return !!(remarks && /\bhold\b/i.test(String(remarks)));
}

function publicPayload(line, batchPeriod) {
  const parsed = parseLineDetails(line.line_details);
  let details = Array.isArray(parsed)
    ? parsed.filter((d) => {
        if (!d || d.value == null || d.value === "") return false;
        if (typeof d.value === "number" && d.value === 0) return false;
        return true;
      })
    : parsed;
  if (details && typeof details === "object" && !Array.isArray(details) && details.amount_check) {
    const { amount_check, ...publicDetails } = details;
    details = publicDetails;
  }
  return {
    vehicle_registration: line.vehicle_registration,
    owner_name: line.owner_name,
    owner_mobile: line.owner_mobile || null,
    sheet_name: line.sheet_name || null,
    period_label: line.period_label_override || line.sheet_period || batchPeriod || line.period_label || null,
    remarks: line.remarks || null,
    is_hold: !!line.is_hold,
    trip_count: line.trip_count,
    fuel_advance_rs: line.fuel_advance_rs,
    other_deductions_rs: line.other_deductions_rs,
    total_paid_rs: line.total_paid_rs,
    net_payable: line.total_paid_rs,
    line_details: details,
    already_viewed: !!line.owner_viewed_at,
  };
}

async function sendWhatsAppForLine(line) {
  const base = getPaymentLinkBase();
  const payUrl = `${base}/pay/${line.public_token}`;
  const result = await sendPaymentLinkWhatsApp(line.owner_mobile, payUrl, {
    vehicle: line.vehicle_registration,
  });
  if (result.ok) {
    await execute(
      `UPDATE payment_lines
       SET whatsapp_sent_at = NOW(), whatsapp_status = 'sent', whatsapp_error = NULL
       WHERE id = ?`,
      [line.id]
    );
    return { ok: true };
  }
  await execute(
    `UPDATE payment_lines
     SET whatsapp_status = 'failed', whatsapp_error = ?
     WHERE id = ?`,
    [String(result.error || "send_failed").slice(0, 500), line.id]
  );
  return { ok: false, error: result.error || "send_failed" };
}

const admin = Router();
admin.use(requireAuth, requireAdmin);

/** Non-secret WhatsApp config for admin UI */
admin.get("/whatsapp-config", (_req, res) => {
  const provider = (process.env.WHATSAPP_PROVIDER || "stub").toLowerCase();
  const interakt = {
    configured: !!(
      (process.env.INTERAKT_API_KEY || process.env.INTERAKT_AUTHORIZATION) &&
      process.env.INTERAKT_TEMPLATE_NAME
    ),
    template: process.env.INTERAKT_TEMPLATE_NAME || null,
    api_url: process.env.INTERAKT_API_URL || "https://api.interakt.ai/v1/public/message/",
  };
  const meta = {
    configured: !!(
      process.env.META_WHATSAPP_PHONE_NUMBER_ID &&
      process.env.META_WHATSAPP_ACCESS_TOKEN &&
      process.env.META_WHATSAPP_TEMPLATE_NAME
    ),
    template: process.env.META_WHATSAPP_TEMPLATE_NAME || null,
    phone_number_id_set: !!process.env.META_WHATSAPP_PHONE_NUMBER_ID,
  };
  const paymentLinkBase = getPaymentLinkBase();
  res.json({
    provider,
    public_web_origin: (process.env.PUBLIC_WEB_ORIGIN || "http://localhost:5174")
      .split(",")[0]
      .trim()
      .replace(/\/$/, ""),
    payment_link_base: paymentLinkBase,
    payment_link_example: `${paymentLinkBase}/pay/00000000-0000-0000-0000-000000000000`,
    accounts_email_configured: !!accountsTeamEmail(),
    smtp_configured: mailStatus().configured,
    interakt,
    meta,
  });
});

function accountsDeliveryResult(sent) {
  if (!sent) return { ok: false, skipped: false, channel: null, error: "send_failed" };
  if (sent.channel === "stub") {
    return { ok: false, skipped: false, channel: "stub", error: "smtp_not_configured" };
  }
  return {
    ok: !!sent.ok,
    skipped: false,
    channel: sent.channel || null,
    error: sent.error || null,
  };
}

admin.post(
  "/uploads",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "file required" });

    const siteId = Number(req.body?.payment_site_id || req.body?.client_id);
    if (!siteId || Number.isNaN(siteId)) {
      return res.status(400).json({ error: "Select a site before uploading the payment Excel." });
    }
    const site = await queryOne("SELECT id, name FROM payment_sites WHERE id = ?", [siteId]);
    if (!site) return res.status(400).json({ error: "Selected site was not found." });

    const storedRates = await query(
      "SELECT slab, trip_type, rate_per_trip AS rate FROM payment_rate_cards ORDER BY id"
    );
    const parsed = parseBillingWorkbook(req.file.buffer, {
      siteName: site.name,
      storedRates,
    });
    if (parsed.rate_card?.length) {
      for (const row of parsed.rate_card) {
        await execute(
          `INSERT INTO payment_rate_cards (slab, trip_type, rate_per_trip) VALUES (?,?,?)
           ON DUPLICATE KEY UPDATE trip_type = VALUES(trip_type), rate_per_trip = VALUES(rate_per_trip)`,
          [row.slab, row.trip_type, row.rate]
        );
      }
    }
    if (parsed.site_names?.length) {
      for (const name of parsed.site_names) {
        await execute("INSERT IGNORE INTO payment_sites (name) VALUES (?)", [name]);
      }
    }
    if (!parsed.lines.length) {
      return res.status(400).json({
        error: "No payment rows found. Upload the selected site's billing workbook.",
      });
    }

    const period_label = (req.body?.period_label || "").trim() || parsed.period_hint || null;
    const provider = (process.env.WHATSAPP_PROVIDER || "stub").toLowerCase();

    // Phase 1 — persist batch + all lines in one transaction (crash-safe before WhatsApp)
    const conn = await pool.getConnection();
    let batchId;
    /** @type {{ id: number, public_token: string, vehicle_registration: string, owner_mobile: string|null, is_hold: boolean }[]} */
    const inserted = [];
    try {
      await conn.beginTransaction();
      const [bres] = await conn.execute(
        "INSERT INTO payment_batches (uploaded_by, payment_site_id, period_label, original_filename) VALUES (?,?,?,?)",
        [req.user.id, siteId, period_label, req.file.originalname]
      );
      batchId = bres.insertId;

      for (const m of parsed.lines) {
        const token = uuidv4();
        let waStatus = "pending";
        if (m.is_hold) waStatus = "skipped_hold";
        else if (!m.owner_mobile) waStatus = "skipped_no_mobile";

        const [ins] = await conn.execute(
          `INSERT INTO payment_lines (
            batch_id, sheet_name, vehicle_registration, owner_name, owner_mobile, trip_count,
            fuel_advance_rs, other_deductions_rs, total_paid_rs, public_token, raw_row,
            remarks, is_hold, line_details, whatsapp_status
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [
            batchId,
            m.sheet_name || null,
            m.vehicle_registration,
            m.owner_name || null,
            m.owner_mobile || null,
            m.trip_count,
            m.fuel_advance_rs,
            m.other_deductions_rs,
            m.total_paid_rs,
            token,
            JSON.stringify(m.raw_row || {}),
            m.remarks || null,
            m.is_hold ? 1 : 0,
            JSON.stringify(m.line_details || []),
            waStatus,
          ]
        );
        inserted.push({
          id: ins.insertId,
          public_token: token,
          vehicle_registration: m.vehicle_registration,
          owner_mobile: m.owner_mobile,
          is_hold: !!m.is_hold,
          whatsapp_status: waStatus,
        });
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }

    // Phase 2 — WhatsApp (idempotent per line status)
    let whatsapp_sent = 0;
    let whatsapp_failed = 0;
    let whatsapp_held = 0;
    let whatsapp_no_mobile = 0;
    /** @type {{ mobile?: string, vehicle?: string, error?: string }[]} */
    const whatsapp_errors = [];

    for (const line of inserted) {
      if (line.is_hold || line.whatsapp_status === "skipped_hold") {
        whatsapp_held++;
        continue;
      }
      if (!line.owner_mobile || line.whatsapp_status === "skipped_no_mobile") {
        whatsapp_no_mobile++;
        continue;
      }
      const result = await sendWhatsAppForLine(line);
      if (result.ok) {
        whatsapp_sent++;
      } else {
        whatsapp_failed++;
        if (whatsapp_errors.length < 20) {
          whatsapp_errors.push({
            mobile: line.owner_mobile,
            vehicle: line.vehicle_registration,
            error: result.error || "send_failed",
          });
        }
      }
    }

    const mismatches = parsed.lines
      .filter((m) => m.line_details?.amount_check && m.line_details.amount_check.matched === false)
      .map((m) => ({
        vehicle_registration: m.vehicle_registration,
        amount_check: m.line_details.amount_check,
      }));
    const accountsEmail = accountsTeamEmail();
    let amount_mismatch_email = { ok: false, skipped: true, error: null };
    if (mismatches.length) {
      if (!accountsEmail) {
        amount_mismatch_email = {
          ok: false,
          skipped: true,
          error: "accounts_email_not_set",
        };
        console.warn(
          "[accounts] amount mismatch hold, but ACCOUNTS_TEAM_EMAIL is not set",
          mismatches.map((m) => m.vehicle_registration).join(", ")
        );
      } else {
        const sent = await sendAccountsAmountMismatchEmail({
          to: accountsEmail,
          siteName: site.name,
          batchId,
          periodLabel: period_label,
          filename: req.file.originalname,
          mismatches,
        });
        amount_mismatch_email = accountsDeliveryResult(sent);
        if (!amount_mismatch_email.ok) {
          console.error("[accounts] amount mismatch email not delivered", amount_mismatch_email.error);
        }
      }
    }

    res.status(201).json({
      batch_id: batchId,
      payment_site_id: siteId,
      client_name: site.name,
      lines: inserted.length,
      sheet_count: parsed.sheet_count,
      period_label,
      whatsapp_provider: provider,
      whatsapp_sent,
      whatsapp_failed,
      amount_mismatch_count: mismatches.length,
      accounts_email_configured: !!accountsEmail,
      amount_mismatch_email,
      whatsapp_held,
      whatsapp_no_mobile,
      whatsapp_errors,
      whatsapp_stub_sent: whatsapp_sent,
    });
  })
);

admin.post(
  "/test-accounts-email",
  asyncHandler(async (_req, res) => {
    const to = accountsTeamEmail();
    if (!to) {
      return res.status(400).json({ error: "ACCOUNTS_TEAM_EMAIL is not set in fleet-api/.env" });
    }
    if (!mailStatus().configured) {
      return res.status(400).json({
        error: "SMTP is not configured. Set SMTP_HOST, SMTP_FROM, SMTP_USER and SMTP_PASS in fleet-api/.env, then restart the API.",
      });
    }
    const sent = await sendMail({
      to,
      subject: "NUCLICK accounts email test",
      text: "This is a test email from NUCLICK. Accounts alerts for payment mismatches and owner queries will use this inbox.\n",
    });
    const result = accountsDeliveryResult(sent);
    if (!result.ok) {
      return res.status(502).json({ error: result.error || "Test email failed", result });
    }
    res.json({ ok: true, to, channel: result.channel });
  })
);

admin.get(
  "/sites",
  asyncHandler(async (_req, res) => {
    const rows = await query("SELECT id, name FROM payment_sites ORDER BY name");
    res.json(rows);
  })
);

admin.post(
  "/sites",
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || "").trim().replace(/\s+/g, " ");
    if (!name) return res.status(400).json({ error: "Site name required" });
    await execute("INSERT IGNORE INTO payment_sites (name) VALUES (?)", [name]);
    const row = await queryOne("SELECT id, name FROM payment_sites WHERE name = ?", [name]);
    res.status(201).json(row);
  })
);

admin.get(
  "/batches",
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT b.*, u.full_name AS uploaded_by_name,
        COALESCE(ps.name, c.name) AS client_name, c.site_code AS client_site_code,
        (SELECT COUNT(*) FROM payment_lines pl WHERE pl.batch_id = b.id) AS line_count,
        (SELECT COUNT(*) FROM payment_lines pl WHERE pl.batch_id = b.id AND pl.whatsapp_status = 'sent') AS sent_count,
        (SELECT COUNT(*) FROM payment_lines pl WHERE pl.batch_id = b.id AND pl.is_hold = 1) AS hold_count,
        (SELECT COUNT(*) FROM payment_lines pl WHERE pl.batch_id = b.id AND pl.whatsapp_status = 'failed') AS failed_count,
        (SELECT COUNT(*) FROM payment_lines pl WHERE pl.batch_id = b.id AND pl.whatsapp_status = 'skipped_no_mobile') AS no_mobile_count
       FROM payment_batches b
       JOIN users u ON u.id = b.uploaded_by
       LEFT JOIN payment_sites ps ON ps.id = b.payment_site_id
       LEFT JOIN clients c ON c.id = b.client_id
       ORDER BY b.id DESC`
    );
    res.json(rows);
  })
);

admin.get(
  "/lines",
  asyncHandler(async (req, res) => {
    const batchId = req.query.batch_id;
    if (!batchId) return res.status(400).json({ error: "batch_id query required" });
    const status = String(req.query.status || "all").toLowerCase();

    let where = "batch_id = ?";
    const params = [batchId];
    if (status === "hold" || status === "on_hold") {
      where += " AND is_hold = 1";
    } else if (status === "sent" || status === "delivered") {
      where += " AND whatsapp_status = 'sent'";
    } else if (status === "failed") {
      where += " AND whatsapp_status = 'failed'";
    } else if (status === "no_mobile" || status === "skipped_no_mobile") {
      where += " AND whatsapp_status = 'skipped_no_mobile'";
    } else if (status === "pending") {
      where += " AND whatsapp_status = 'pending'";
    }

    const rows = await query(
      `SELECT id, batch_id, sheet_name, vehicle_registration, owner_name, owner_mobile, trip_count,
              fuel_advance_rs, other_deductions_rs, total_paid_rs, public_token, owner_viewed_at,
              whatsapp_sent_at, whatsapp_status, whatsapp_error, remarks, is_hold, line_details,
              (SELECT COUNT(*) FROM payment_line_queries q WHERE q.line_id = payment_lines.id) AS query_count
       FROM payment_lines WHERE ${where} ORDER BY sheet_name, id`,
      params
    );
    res.json(
      rows.map((r) => ({
        ...r,
        is_hold: !!r.is_hold,
        query_count: Number(r.query_count || 0),
        line_details: parseLineDetails(r.line_details),
      }))
    );
  })
);

admin.get(
  "/queries",
  asyncHandler(async (req, res) => {
    const batchId = req.query.batch_id ? Number(req.query.batch_id) : null;
    const params = [];
    let where = "1=1";
    if (batchId) {
      where += " AND pl.batch_id = ?";
      params.push(batchId);
    }
    const rows = await query(
      `SELECT q.id, q.line_id, q.message, q.created_at,
              pl.batch_id, pl.vehicle_registration, pl.owner_name, pl.owner_mobile,
              pl.public_token, pl.total_paid_rs, pl.sheet_name,
              COALESCE(ps.name, c.name) AS site_name
       FROM payment_line_queries q
       JOIN payment_lines pl ON pl.id = q.line_id
       JOIN payment_batches b ON b.id = pl.batch_id
       LEFT JOIN payment_sites ps ON ps.id = b.payment_site_id
       LEFT JOIN clients c ON c.id = b.client_id
       WHERE ${where}
       ORDER BY q.id DESC
       LIMIT 300`,
      params
    );
    res.json(rows);
  })
);

admin.patch(
  "/lines/:id",
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const line = await queryOne("SELECT * FROM payment_lines WHERE id = ?", [id]);
    if (!line) return res.status(404).json({ error: "Not found" });

    const body = req.body || {};
    const owner_name = body.owner_name !== undefined ? String(body.owner_name || "").trim() || null : line.owner_name;
    let owner_mobile =
      body.owner_mobile !== undefined
        ? String(body.owner_mobile || "")
            .replace(/[\s\-()]/g, "")
            .replace(/^\+91/, "")
            .replace(/^91(?=\d{10}$)/, "")
        : line.owner_mobile;
    if (owner_mobile === "") owner_mobile = null;

    const remarks =
      body.remarks !== undefined ? (String(body.remarks || "").trim() || null) : line.remarks;
    const is_hold = isHoldRemarks(remarks) ? 1 : body.is_hold === true || body.is_hold === 1 ? 1 : 0;

    const total_paid_rs =
      body.total_paid_rs !== undefined && body.total_paid_rs !== "" && body.total_paid_rs != null
        ? Number(body.total_paid_rs)
        : line.total_paid_rs;
    const fuel_advance_rs =
      body.fuel_advance_rs !== undefined && body.fuel_advance_rs !== "" && body.fuel_advance_rs != null
        ? Number(body.fuel_advance_rs)
        : line.fuel_advance_rs;

    let line_details = parseLineDetails(line.line_details);
    if (Array.isArray(body.line_details)) {
      line_details = body.line_details;
    } else if (body.total_paid_rs !== undefined && Array.isArray(line_details)) {
      // Keep Net Payable detail in sync when editing amount
      const idx = line_details.findIndex((d) => /net\s*pay/i.test(String(d.label || "")));
      if (idx >= 0) {
        line_details[idx] = { ...line_details[idx], value: total_paid_rs, highlight: "payable" };
      }
    } else if (body.total_paid_rs !== undefined && line_details?.format === "hsbc_v1") {
      line_details = { ...line_details, net_payable: total_paid_rs };
    }
    if (body.remarks !== undefined && Array.isArray(line_details)) {
      const ridx = line_details.findIndex((d) => /remark/i.test(String(d.label || "")));
      if (remarks) {
        const entry = { label: "Remarks", value: remarks, highlight: "remark" };
        if (ridx >= 0) line_details[ridx] = entry;
        else line_details.push(entry);
      } else if (ridx >= 0) {
        line_details.splice(ridx, 1);
      }
    }

    let whatsapp_status = line.whatsapp_status;
    if (is_hold) {
      whatsapp_status = "skipped_hold";
    } else if (line.whatsapp_status === "skipped_hold") {
      whatsapp_status = owner_mobile ? "pending" : "skipped_no_mobile";
    } else if (!owner_mobile && line.whatsapp_status !== "sent") {
      whatsapp_status = "skipped_no_mobile";
    } else if (owner_mobile && line.whatsapp_status === "skipped_no_mobile") {
      whatsapp_status = "pending";
    }

    await execute(
      `UPDATE payment_lines SET
        owner_name = ?, owner_mobile = ?, remarks = ?, is_hold = ?,
        total_paid_rs = ?, fuel_advance_rs = ?, line_details = ?, whatsapp_status = ?
       WHERE id = ?`,
      [
        owner_name,
        owner_mobile,
        remarks,
        is_hold,
        total_paid_rs,
        fuel_advance_rs,
        JSON.stringify(line_details),
        whatsapp_status,
        id,
      ]
    );

    const updated = await queryOne(
      `SELECT id, batch_id, sheet_name, vehicle_registration, owner_name, owner_mobile, trip_count,
              fuel_advance_rs, other_deductions_rs, total_paid_rs, public_token, owner_viewed_at,
              whatsapp_sent_at, whatsapp_status, whatsapp_error, remarks, is_hold, line_details,
              (SELECT COUNT(*) FROM payment_line_queries q WHERE q.line_id = payment_lines.id) AS query_count
       FROM payment_lines WHERE id = ?`,
      [id]
    );
    res.json({
      ...updated,
      is_hold: !!updated.is_hold,
      query_count: Number(updated.query_count || 0),
      line_details: parseLineDetails(updated.line_details),
    });
  })
);

admin.post(
  "/lines/:id/resend-whatsapp",
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const line = await queryOne("SELECT * FROM payment_lines WHERE id = ?", [id]);
    if (!line) return res.status(404).json({ error: "Not found" });

    if (line.is_hold || isHoldRemarks(line.remarks)) {
      return res.status(400).json({
        error: "Line is on HOLD. Clear HOLD from remarks before sending WhatsApp.",
      });
    }
    if (!line.owner_mobile) {
      return res.status(400).json({ error: "Mobile number required to send WhatsApp" });
    }

    const result = await sendWhatsAppForLine(line);
    const updated = await queryOne(
      `SELECT id, whatsapp_status, whatsapp_sent_at, whatsapp_error, public_token, owner_mobile
       FROM payment_lines WHERE id = ?`,
      [id]
    );
    if (!result.ok) {
      return res.status(502).json({
        error: result.error || "WhatsApp send failed",
        line: updated,
      });
    }
    res.json({ ok: true, line: updated });
  })
);

const publicR = Router();

publicR.get(
  "/:token",
  asyncHandler(async (req, res) => {
    const line = await queryOne(
      `SELECT pl.*, b.period_label AS batch_period
       FROM payment_lines pl
       JOIN payment_batches b ON b.id = pl.batch_id
       WHERE pl.public_token = ?`,
      [req.params.token]
    );
    if (!line) return res.status(404).json({ error: "Not found" });

    // Prefer sheet period embedded in raw_row when batch label is generic
    let sheetPeriod = null;
    try {
      const raw = typeof line.raw_row === "string" ? JSON.parse(line.raw_row) : line.raw_row;
      sheetPeriod = raw?.period_label || null;
    } catch {
      /* ignore */
    }

    res.json(
      publicPayload(
        { ...line, sheet_period: sheetPeriod, period_label: sheetPeriod || line.batch_period },
        line.batch_period
      )
    );
  })
);

publicR.post(
  "/:token/viewed",
  asyncHandler(async (req, res) => {
    await execute(
      "UPDATE payment_lines SET owner_viewed_at = COALESCE(owner_viewed_at, NOW()) WHERE public_token = ?",
      [req.params.token]
    );
    const line = await queryOne("SELECT owner_viewed_at FROM payment_lines WHERE public_token = ?", [
      req.params.token,
    ]);
    if (!line) return res.status(404).json({ error: "Not found" });
    res.json({
      viewed_at: line.owner_viewed_at,
      message: "Payment Received. This page has been viewed and recorded.",
    });
  })
);

publicR.post(
  "/:token/query",
  asyncHandler(async (req, res) => {
    const { message } = req.body || {};
    if (!message) return res.status(400).json({ error: "message required" });
    const line = await queryOne(
      `SELECT pl.id, pl.batch_id, pl.vehicle_registration, pl.owner_name, pl.owner_mobile,
              pl.public_token, pl.sheet_name, b.period_label,
              COALESCE(ps.name, c.name, pl.sheet_name) AS site_name
       FROM payment_lines pl
       JOIN payment_batches b ON b.id = pl.batch_id
       LEFT JOIN payment_sites ps ON ps.id = b.payment_site_id
       LEFT JOIN clients c ON c.id = b.client_id
       WHERE pl.public_token = ?`,
      [req.params.token]
    );
    if (!line) return res.status(404).json({ error: "Not found" });
    const text = String(message).trim();
    if (!text) return res.status(400).json({ error: "message required" });
    await execute("INSERT INTO payment_line_queries (line_id, message) VALUES (?,?)", [line.id, text]);
    console.log("[Accounts team] payment query", line.id, text);

    const accountsEmail = accountsTeamEmail();
    let email = { ok: false, skipped: true, error: "accounts_email_not_set" };
    if (accountsEmail) {
      const sent = await sendAccountsOwnerQueryEmail({
        to: accountsEmail,
        vehicle: line.vehicle_registration,
        ownerName: line.owner_name,
        ownerMobile: line.owner_mobile,
        siteName: line.site_name,
        batchId: line.batch_id,
        periodLabel: line.period_label,
        message: text,
        payUrl: `${getPaymentLinkBase()}/pay/${line.public_token}`,
      });
      email = accountsDeliveryResult(sent);
      if (!email.ok) console.error("[accounts] query email not delivered", email.error);
    } else {
      console.warn("[accounts] owner query saved, but ACCOUNTS_TEAM_EMAIL is not set");
    }
    res.json({ ok: true, email_sent: !!email.ok });
  })
);

export { admin as paymentsAdmin, publicR as paymentsPublic };
