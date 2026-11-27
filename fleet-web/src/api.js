import axios from "axios";

/**
 * Production split-host setup:
 *   Web:  https://nuclick.bttcabs.com
 *   API:  https://apinuclick.bttcabs.com
 * Build with: VITE_API_ORIGIN=https://apinuclick.bttcabs.com
 *
 * Local/dev (or same-host Nginx proxy): leave unset → relative /api + /uploads.
 */
const API_ORIGIN = String(import.meta.env.VITE_API_ORIGIN || "")
  .trim()
  .replace(/\/$/, "");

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

const api = axios.create({ baseURL: apiBaseURL });

api.interceptors.request.use((config) => {
  const t = localStorage.getItem("fleet_token");
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

export default api;
