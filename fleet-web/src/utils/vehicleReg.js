/**
 * Canonical vehicle number: CAPS, no hyphen/space. Example: KA01MM1234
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

export function formatRegInput(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 11);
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

export function formatSiteCodeInput(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10);
}

export function clientLabel(c) {
  if (!c) return "";
  return c.site_code ? `${c.name} (${c.site_code})` : c.name;
}

export function vehicleAgeYears(registrationDate, manufactureYear, asOf = new Date()) {
  let start = null;
  if (registrationDate) {
    const s = String(registrationDate).slice(0, 10);
    const [y, m, d] = s.split("-").map(Number);
    if (!y || !m || !d) return null;
    start = new Date(y, m - 1, d);
  } else if (manufactureYear) {
    start = new Date(Number(manufactureYear), 0, 1);
  }
  if (!start || Number.isNaN(start.getTime())) return null;
  let years = asOf.getFullYear() - start.getFullYear();
  const m = asOf.getMonth() - start.getMonth();
  if (m < 0 || (m === 0 && asOf.getDate() < start.getDate())) years -= 1;
  return years;
}

/** Registered Date + N years − 1 day (local calendar). Ex: 2026-01-02 + 2y − 1d → 2028-01-01 */
export function addYearsMinusOneDay(isoDate, years) {
  const s = String(isoDate || "").slice(0, 10);
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(y + Number(years), m - 1, d);
  dt.setDate(dt.getDate() - 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function todayISOLocal(asOf = new Date()) {
  const y = asOf.getFullYear();
  const m = String(asOf.getMonth() + 1).padStart(2, "0");
  const d = String(asOf.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * RC Book covers Fitness (FC) while today is on/before Registered Date + 2 years − 1 day.
 * Outside that window a separate FC upload is required.
 */
export function rcCoversFitness(registeredDate, asOf = new Date()) {
  const until = addYearsMinusOneDay(registeredDate, 2);
  if (!until) return false;
  return todayISOLocal(asOf) <= until;
}

/**
 * RC Book covers PUC while today is on/before Registered Date + 1 year − 1 day.
 * Outside that window a separate PUC upload is required.
 */
export function rcCoversPuc(registeredDate, asOf = new Date()) {
  const until = addYearsMinusOneDay(registeredDate, 1);
  if (!until) return false;
  return todayISOLocal(asOf) <= until;
}

/** True when a separate FC document upload is required. */
export function fitnessUploadRequired(registeredDate, asOf = new Date()) {
  if (!registeredDate) return false;
  return !rcCoversFitness(registeredDate, asOf);
}

/** True when a separate PUC document upload is required. */
export function pucUploadRequired(registeredDate, asOf = new Date()) {
  if (!registeredDate) return false;
  return !rcCoversPuc(registeredDate, asOf);
}

export const LIFETIME_TAX_EXPIRY = "2900-01-01";

/** Match API: default 1 year when unset; hard cap 25. */
export function effectiveSlaYears(slaMaxAgeYears) {
  const raw = Number(slaMaxAgeYears);
  return Number.isFinite(raw) && raw > 0 ? Math.min(Math.trunc(raw), 25) : 1;
}

export function isSlaExceeded(row) {
  if (row?.sla_exceeded === true || row?.sla_exceeded === 1) return true;
  const sla = effectiveSlaYears(row?.sla_max_age_years);
  const age = vehicleAgeYears(
    row.registered_date || row.registration_date,
    row.manufacture_year
  );
  return age != null && age >= sla;
}

/**
 * Under-field message when Registered Date is at/over site SLA.
 * Returns null when date is empty or within SLA.
 */
export function registeredDateSlaMessage(registeredDate, slaMaxAgeYears, manufactureYear) {
  if (!registeredDate) return null;
  const sla = effectiveSlaYears(slaMaxAgeYears);
  const age = vehicleAgeYears(registeredDate, manufactureYear);
  if (age == null || age < sla) return null;
  return `Registered date exceeds this site's SLA (vehicles must be younger than ${sla} year${
    sla === 1 ? "" : "s"
  }). This vehicle is ${age} year${age === 1 ? "" : "s"} old.`;
}
