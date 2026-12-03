import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";

const r = Router();

function cleanEnv(v) {
  return String(v || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
}

function ifscConfig() {
  const key = cleanEnv(process.env.INDIANAPI_IFSC_KEY || process.env.IFSC_API_KEY || "");
  const base = cleanEnv(process.env.INDIANAPI_IFSC_URL || "https://ifsc.indianapi.in/ifsc").replace(
    /\/$/,
    ""
  );
  return { key, base };
}

/** Startup-safe status (no secret values). */
export function ifscProviderStatus() {
  const { key, base } = ifscConfig();
  return {
    configured: Boolean(key),
    key_length: key.length,
    url: base,
  };
}

/**
 * Proxy IFSC lookup so the API key stays server-side.
 * GET /api/ifsc/:code
 * Upstream: https://ifsc.indianapi.in/ifsc?bank_code=XXXX  (header x-api-key)
 */
r.get("/:code", requireAuth, async (req, res) => {
  const code = String(req.params.code || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) {
    return res.status(400).json({ error: "Invalid IFSC code" });
  }

  const { key, base } = ifscConfig();

  if (!key) {
    return res.status(503).json({
      error:
        "IFSC API key not configured. Add INDIANAPI_IFSC_KEY to fleet-api/.env (no quotes), then restart: pm2 restart btt-fleet-api --update-env",
    });
  }

  try {
    // IndianAPI docs: GET /ifsc?bank_code=IFSC with header x-api-key
    const url = `${base}?bank_code=${encodeURIComponent(code)}`;
    const upstream = await fetch(url, {
      headers: {
        Accept: "application/json",
        "x-api-key": key,
        "X-API-Key": key,
      },
    });
    const text = await upstream.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
    if (!upstream.ok) {
      console.error(
        `[ifsc] upstream ${upstream.status} for ${code} url=${base}?bank_code=… body=${String(text).slice(0, 200)}`
      );
      const msg = data?.message || data?.error || data?.raw || "IFSC lookup failed";
      const msgStr = String(msg);
      return res.status(upstream.status === 404 ? 404 : 502).json({
        error:
          msgStr.toLowerCase().includes("api key") || upstream.status === 401 || upstream.status === 403
            ? "IFSC API key rejected. Check INDIANAPI_IFSC_KEY in fleet-api/.env, then: pm2 restart btt-fleet-api --update-env"
            : msgStr,
        status: upstream.status,
      });
    }
    return res.json(data);
  } catch (e) {
    console.error("[ifsc] fetch failed:", e.message);
    return res.status(502).json({
      error:
        e.message ||
        "IFSC lookup failed (network). Ensure the server can reach ifsc.indianapi.in, then retry.",
    });
  }
});

export default r;
