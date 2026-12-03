/**
 * Simple email delivery for login credentials.
 *
 * SMTP_HOST, SMTP_PORT (default 587), SMTP_USER, SMTP_PASS, SMTP_FROM
 * SMTP_SECURE=1 for port 465
 *
 * When SMTP is not configured, messages are logged (stub) and treated as sent
 * so admin flows can continue in lab/dev.
 */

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
  const info = await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject,
    text,
    html: html || undefined,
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
  return sendMail({ to, subject, text });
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
  return sendMail({ to, subject, text });
}
