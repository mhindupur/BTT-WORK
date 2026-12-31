/**
 * Email delivery for login credentials and site-manager expiry notices.
 *
 * SMTP_HOST, SMTP_PORT (default 587), SMTP_USER, SMTP_PASS, SMTP_FROM
 * SMTP_SECURE=1 for port 465
 *
 * When SMTP is not configured, messages are logged (stub) and treated as sent
 * so admin flows can continue in lab/dev.
 */

import { mailLogoAttachment, renderBrandedEmail } from "./mailTemplate.js";

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

export function mailStatus() {
  return {
    configured: smtpConfigured(),
    host: process.env.SMTP_HOST || null,
    from: process.env.SMTP_FROM || null,
  };
}

async function sendViaSmtp({ to, subject, text, html }) {
  const nodemailer = await import("nodemailer");
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    String(process.env.SMTP_SECURE || "").trim() === "1" || port === 465;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth:
      process.env.SMTP_USER || process.env.SMTP_PASS
        ? {
            user: process.env.SMTP_USER || "",
            pass: process.env.SMTP_PASS || "",
          }
        : undefined,
  });
  const logo = mailLogoAttachment();
  const info = await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject,
    text,
    html: html || undefined,
    attachments: html && logo ? [logo] : undefined,
  });
  return { ok: true, channel: "smtp", id: info.messageId || null };
}

export async function sendMail({ to, subject, text, html }) {
  const recipient = String(to || "").trim();
  if (!recipient || !recipient.includes("@")) {
    return { ok: false, error: "invalid_recipient" };
  }
  if (!smtpConfigured()) {
    console.log(
      `[mail stub] to=${recipient} subject=${subject}\n${String(text || "").slice(0, 500)}`
    );
    return { ok: true, channel: "stub" };
  }
  try {
    return await sendViaSmtp({ to: recipient, subject, text, html });
  } catch (e) {
    console.error("[mail] send failed:", e.message);
    return { ok: false, error: e.message || "send_failed" };
  }
}

export async function sendSiteManagerCredentialsEmail({
  to,
  fullName,
  siteName,
  siteCode,
  password,
  loginUrl,
}) {
  const subject = `NUCLICK site manager login — ${siteName || siteCode}`;
  const text =
    `Hello ${fullName || "Site Manager"},\n\n` +
    `Your NUCLICK site manager account is ready for ${siteName || "your site"}.\n\n` +
    `Login (Site code): ${siteCode}\n` +
    `Password: ${password}\n` +
    (loginUrl ? `Sign in: ${loginUrl}\n` : "") +
    `\nPlease change your password after first login if required.\n\n— NUCLICK by BTT\n`;
  const html = renderBrandedEmail({
    preheader: `Your NUCLICK site manager login for ${siteName || siteCode}`,
    title: "Site manager login",
    greeting: `Hello ${fullName || "Site Manager"},`,
    intro: `Your NUCLICK site manager account is ready for ${siteName || "your site"}.`,
    rows: [
      { label: "Login (Site code)", value: siteCode || "—" },
      { label: "Password", value: password || "—" },
      ...(loginUrl ? [{ label: "Sign in", value: loginUrl }] : []),
    ],
    cta: loginUrl ? { href: loginUrl, label: "Sign in to NUCLICK" } : null,
    note: "Please change your password after first login if required.",
  });
  return sendMail({ to, subject, text, html });
}

export async function sendAccountManagerCredentialsEmail({
  to,
  fullName,
  email,
  password,
  loginUrl,
}) {
  const subject = "NUCLICK account manager login";
  const text =
    `Hello ${fullName || "Account Manager"},\n\n` +
    `Your NUCLICK account manager login is ready.\n\n` +
    `Email: ${email}\n` +
    `Password: ${password}\n` +
    (loginUrl ? `Sign in: ${loginUrl}\n` : "") +
    `\nYou have view-only access to assigned sites.\n\n— NUCLICK by BTT\n`;
  const html = renderBrandedEmail({
    preheader: "Your NUCLICK account manager login is ready",
    title: "Account manager login",
    greeting: `Hello ${fullName || "Account Manager"},`,
    intro: "Your NUCLICK account manager login is ready. You have view-only access to assigned sites.",
    rows: [
      { label: "Email", value: email || "—" },
      { label: "Password", value: password || "—" },
      ...(loginUrl ? [{ label: "Sign in", value: loginUrl }] : []),
    ],
    cta: loginUrl ? { href: loginUrl, label: "Sign in to NUCLICK" } : null,
    note: "Keep these credentials private. Contact admin if you need a password reset.",
  });
  return sendMail({ to, subject, text, html });
}

function moneyInr(n) {
  if (n == null || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return String(n);
  return `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export async function sendAccountsAmountMismatchEmail({
  to,
  siteName,
  batchId,
  periodLabel,
  filename,
  mismatches,
}) {
  const list = Array.isArray(mismatches) ? mismatches : [];
  const subject = `NUCLICK payment hold — amount mismatch (${list.length}) — ${siteName || "site"}`;
  const textLines = list.map((m) => {
    const check = m.amount_check || {};
    return (
      `${m.vehicle_registration}: calculated ${moneyInr(check.calculated_amount)} ` +
      `(trips ${moneyInr(check.trip_sum)} + toll ${moneyInr(check.toll)} + adhoc ${moneyInr(check.adhoc)}) ` +
      `vs Excel AMOUNT ${moneyInr(check.sheet_amount)} · difference ${moneyInr(check.difference)}`
    );
  });
  const text =
    `Accounts team,\n\n` +
    `${list.length} vehicle payment line(s) were held because the calculated amount does not match Excel column AMOUNT.\n\n` +
    `Site: ${siteName || "—"}\n` +
    `Report: #${batchId || "—"}\n` +
    `Period: ${periodLabel || "—"}\n` +
    `File: ${filename || "—"}\n\n` +
    textLines.join("\n") +
    `\n\nWhatsApp was not sent for these held lines. Review them in Admin → Payments → On Hold.\n\n— NUCLICK by BTT\n`;
  const html = renderBrandedEmail({
    preheader: `${list.length} payment line(s) held for amount mismatch`,
    title: "Payment amount mismatch",
    greeting: "Accounts team,",
    intro: `${list.length} vehicle payment line(s) were held because the calculated trip amount does not match Excel column AMOUNT. WhatsApp was not sent for these lines.`,
    rows: [
      { label: "Site", value: siteName || "—" },
      { label: "Report", value: batchId ? `#${batchId}` : "—" },
      { label: "Period", value: periodLabel || "—" },
      { label: "File", value: filename || "—" },
    ],
    table: {
      headers: ["Vehicle", "Calculated", "Excel AMOUNT", "Difference"],
      rows: list.map((m) => {
        const check = m.amount_check || {};
        return [
          m.vehicle_registration || "—",
          moneyInr(check.calculated_amount),
          moneyInr(check.sheet_amount),
          moneyInr(check.difference),
        ];
      }),
    },
    note: "Review held lines in Admin → Payments → On Hold before releasing WhatsApp.",
  });
  return sendMail({ to, subject, text, html });
}

export async function sendAccountsOwnerQueryEmail({
  to,
  vehicle,
  ownerName,
  ownerMobile,
  siteName,
  batchId,
  periodLabel,
  message,
  payUrl,
}) {
  const subject = `NUCLICK payment query — ${vehicle || "vehicle"}`;
  const text =
    `Accounts team,\n\n` +
    `A vehicle owner raised a query from the payment advice link.\n\n` +
    `Vehicle: ${vehicle || "—"}\n` +
    `Owner: ${ownerName || "—"}\n` +
    `Mobile: ${ownerMobile || "—"}\n` +
    `Site: ${siteName || "—"}\n` +
    `Report: #${batchId || "—"}\n` +
    `Period: ${periodLabel || "—"}\n` +
    (payUrl ? `Payment link: ${payUrl}\n` : "") +
    `\nQuery:\n${message || ""}\n\n— NUCLICK by BTT\n`;
  const html = renderBrandedEmail({
    preheader: `Owner query for ${vehicle || "a vehicle"}`,
    title: "Payment query",
    greeting: "Accounts team,",
    intro: "A vehicle owner raised a query from the payment advice link.",
    rows: [
      { label: "Vehicle", value: vehicle || "—" },
      { label: "Owner", value: ownerName || "—" },
      { label: "Mobile", value: ownerMobile || "—" },
      { label: "Site", value: siteName || "—" },
      { label: "Report", value: batchId ? `#${batchId}` : "—" },
      { label: "Period", value: periodLabel || "—" },
      { label: "Query", value: message || "—" },
    ],
    cta: payUrl ? { href: payUrl, label: "Open payment advice" } : null,
    note: "The same query is also listed in Admin → Payments → Owner queries.",
  });
  return sendMail({ to, subject, text, html });
}

export async function sendSiteManagerExpiryEmail({
  to,
  fullName,
  siteName,
  rows,
  loginUrl,
}) {
  const list = Array.isArray(rows) ? rows : [];
  const subject = `NUCLICK document expiry reminder${siteName ? ` — ${siteName}` : ""}`;
  const textLines = list.map(
    (r) =>
      `${r.registration_number || r.entity_label} · ${r.doc_label} · expires ${r.expiry_date} · ${r.days_before} day(s)`
  );
  const text =
    `Hello ${fullName || "Site Manager"},\n\n` +
    `The following documents for vehicles associated with ${siteName || "your site"} expire soon or today:\n\n` +
    textLines.join("\n") +
    `\n\nPlease renew and upload updated documents for admin approval.\n\n— NUCLICK by BTT\n`;
  const html = renderBrandedEmail({
    preheader: "Document expiry reminder for your associated vehicles",
    title: "Document expiry reminder",
    greeting: `Hello ${fullName || "Site Manager"},`,
    intro: `These documents for vehicles associated with ${siteName || "your site"} expire from 3 days before through the expiry date. Please renew and upload updated documents for admin approval.`,
    table: {
      headers: ["Vehicle / entity", "Document", "Expiry", "Days left"],
      rows: list.map((r) => [
        r.registration_number || r.entity_label || "—",
        r.doc_label || "—",
        r.expiry_date || "—",
        r.days_before === 0 ? "Today" : String(r.days_before ?? "—"),
      ]),
    },
    cta: loginUrl ? { href: loginUrl, label: "Open NUCLICK" } : null,
    note: "This reminder is sent daily from 3 days before expiry until the last day of expiry.",
  });
  return sendMail({ to, subject, text, html });
}
