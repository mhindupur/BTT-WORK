/**
 * Canonical vehicle number: CAPS, no hyphen/space. Example: KA01MM1234
 * Accepts pasted values with dashes or spaces and strips them.
 */

function padNum(numStr) {
  const d = String(numStr || "").replace(/\D/g, "");
  if (!d) return null;
  return d.padStart(4, "0").slice(-4);
}

export function normalizeVehicleRegistration(input) {
  if (input == null) return null;
  const compact = String(input)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!compact) return null;
  const m = compact.match(/^([A-Z]{2})(\d{2})([A-Z]{0,3})(\d{1,4})$/);
  if (!m) return null;
  const n = padNum(m[4]);
  if (!n) return null;
  return `${m[1]}${m[2]}${m[3]}${n}`;
}

/** Site code: alphanumeric only, 8–10 characters (also used as Site Manager login). */
export function normalizeSiteCode(input) {
  const c = String(input || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10);
  return c.length >= 8 && c.length <= 10 ? c : null;
}

/** Registered Date + N years − 1 day. */
export function addYearsMinusOneDay(isoDate, years) {
  const s = String(isoDate || "").slice(0, 10);
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y + Number(years), m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function todayIso(asOf = new Date()) {
  const y = asOf.getFullYear();
  const m = String(asOf.getMonth() + 1).padStart(2, "0");
  const d = String(asOf.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** RC covers Fitness while today <= Registered Date + 2 years − 1 day. */
export function rcCoversFitness(registeredDate, asOf = new Date()) {
  const until = addYearsMinusOneDay(registeredDate, 2);
  if (!until) return false;
  return todayIso(asOf) <= until;
}

/** RC covers PUC while today <= Registered Date + 1 year − 1 day. */
export function rcCoversPuc(registeredDate, asOf = new Date()) {
  const until = addYearsMinusOneDay(registeredDate, 1);
  if (!until) return false;
  return todayIso(asOf) <= until;
}
