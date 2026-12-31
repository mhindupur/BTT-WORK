import axios from "axios";

/**
 * API host resolution (first match wins):
 * 1. Runtime  window.__NUCLICK_CONFIG__.apiOrigin  (/config.js — auto-maps nuclick → apinuclick)
 * 2. Build-time VITE_API_ORIGIN
 * 3. Relative "/api" (local Vite proxy or same-host Nginx)
 */
function resolveApiOrigin() {
  const runtime = globalThis.__NUCLICK_CONFIG__?.apiOrigin;
  const fromRuntime = runtime == null ? "" : String(runtime).trim();
  const fromEnv = String(import.meta.env.VITE_API_ORIGIN || "").trim();
  const raw = fromRuntime || fromEnv || "";
  return raw.replace(/\/$/, "");
}

const API_ORIGIN = resolveApiOrigin();

export const apiOrigin = API_ORIGIN;
export const apiBaseURL = API_ORIGIN ? `${API_ORIGIN}/api` : "/api";

/** Resolve API-hosted media paths (/uploads/...) for <img>/<iframe>/links. */
export function mediaUrl(path) {
  if (!path) return "";
  const p = String(path);
  if (/^(https?:|blob:|data:)/i.test(p)) return p;
  if (API_ORIGIN && p.startsWith("/uploads")) return `${API_ORIGIN}${p}`;
  return p;
}

if (typeof console !== "undefined" && API_ORIGIN) {
  console.info("[nuclick] API base:", apiBaseURL);
}

const api = axios.create({ baseURL: apiBaseURL });

api.interceptors.request.use((config) => {
  const t = localStorage.getItem("fleet_token");
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

export default api;
