import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.join(__dirname, "../assets/nuclick-logo.png");
export const MAIL_LOGO_CID = "nuclick-logo@btt";

export function mailLogoAttachment() {
  if (!fs.existsSync(LOGO_PATH)) return null;
  return {
    filename: "nuclick-logo.png",
    path: LOGO_PATH,
    cid: MAIL_LOGO_CID,
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Branded NUCLICK HTML email shell.
 * Colors: navy #0B4F8C, blue #00529B, green #28B446, mist #E8F6EC, sky #E7F2FA.
 */
export function renderBrandedEmail({
  preheader = "",
  title,
  greeting,
  intro,
  rows = [],
  table = null,
  cta = null,
  note = "",
  footer = "NUCLICK by BTT",
}) {
  const rowHtml = (rows || [])
    .map(
      (row) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #d7e8f5;color:#64748b;font-size:13px;font-weight:700;width:38%;">${escapeHtml(row.label)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #d7e8f5;color:#0f172a;font-size:14px;font-weight:700;">${row.html ? row.value : escapeHtml(row.value)}</td>
        </tr>`
    )
    .join("");

  let tableHtml = "";
  if (table?.headers?.length) {
    const head = table.headers
      .map(
        (h) =>
          `<th style="padding:8px 10px;text-align:left;background:#0B4F8C;color:#ffffff;font-size:12px;">${escapeHtml(h)}</th>`
      )
      .join("");
    const body = (table.rows || [])
      .map(
        (cells, idx) =>
          `<tr style="background:${idx % 2 ? "#E7F2FA" : "#ffffff"};">${cells
            .map(
              (c) =>
                `<td style="padding:8px 10px;border-bottom:1px solid #d7e8f5;font-size:13px;color:#0f172a;">${escapeHtml(c)}</td>`
            )
            .join("")}</tr>`
      )
      .join("");
    tableHtml = `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;border:1px solid #cfe3f3;border-radius:10px;overflow:hidden;">
        <thead><tr>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>`;
  }

  const ctaHtml = cta?.href
    ? `<p style="margin:20px 0 8px;">
        <a href="${escapeHtml(cta.href)}" style="display:inline-block;background:#0B4F8C;color:#ffffff;text-decoration:none;font-weight:800;font-size:14px;padding:12px 18px;border-radius:10px;">
          ${escapeHtml(cta.label || "Open NUCLICK")}
        </a>
      </p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title || "NUCLICK")}</title>
</head>
<body style="margin:0;padding:0;background:#eef5f1;font-family:Segoe UI,Arial,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader || title || "")}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef5f1;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #dbe7f0;">
          <tr>
            <td style="background:#ffffff;padding:18px 22px 10px;border-bottom:3px solid #28B446;">
              <img src="cid:${MAIL_LOGO_CID}" alt="NUCLICK by BTT" width="220" style="display:block;width:220px;max-width:70%;height:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="background:linear-gradient(135deg,#0B4F8C 0%,#00529B 55%,#1E8B38 100%);padding:18px 22px;color:#ffffff;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#86efac;">NUCLICK</div>
              <div style="margin-top:4px;font-size:22px;font-weight:800;line-height:1.3;">${escapeHtml(title || "")}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px;">
              ${greeting ? `<p style="margin:0 0 12px;font-size:15px;font-weight:700;color:#0B4F8C;">${escapeHtml(greeting)}</p>` : ""}
              ${intro ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#334155;">${escapeHtml(intro)}</p>` : ""}
              ${
                rowHtml
                  ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#E7F2FA;border:1px solid #cfe3f3;border-radius:12px;overflow:hidden;">${rowHtml}</table>`
                  : ""
              }
              ${tableHtml}
              ${ctaHtml}
              ${note ? `<p style="margin:16px 0 0;padding:12px;background:#E8F6EC;border:1px solid #b6e4c2;border-radius:12px;color:#1E8B38;font-size:13px;font-weight:700;">${escapeHtml(note)}</p>` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 22px 18px;background:#0B4F8C;color:#ffffff;font-size:12px;font-weight:700;">
              ${escapeHtml(footer)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
