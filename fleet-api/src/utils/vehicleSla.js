/** Global hard cap: vehicle age must be younger than this many years. */
export const GLOBAL_MAX_VEHICLE_AGE_YEARS = 25;
/** Default site SLA when not set (admin site form + API create). */
export const DEFAULT_SLA_MAX_AGE_YEARS = 1;

export function vehicleAgeYears(registrationDate, manufactureYear, asOf = new Date()) {
  let start = null;
  if (registrationDate) {
    const s = String(registrationDate).slice(0, 10);
    start = new Date(`${s}T00:00:00`);
  } else if (manufactureYear) {
    start = new Date(Number(manufactureYear), 0, 1);
  }
  if (!start || Number.isNaN(start.getTime())) return null;
  let years = asOf.getFullYear() - start.getFullYear();
  const m = asOf.getMonth() - start.getMonth();
  if (m < 0 || (m === 0 && asOf.getDate() < start.getDate())) years -= 1;
  return years;
}

/** Clamp a raw SLA years value into [1, GLOBAL_MAX]. */
export function clampSlaYears(raw, fallback = DEFAULT_SLA_MAX_AGE_YEARS) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.max(Math.trunc(n), 1), GLOBAL_MAX_VEHICLE_AGE_YEARS);
}

/** Effective SLA years for a site (capped at 15; default 1 when unset). */
export function effectiveSlaYears(client) {
  return clampSlaYears(client?.sla_max_age_years, DEFAULT_SLA_MAX_AGE_YEARS);
}

/**
 * Vehicles must be younger than the effective SLA (default 1 year, hard max 25).
 * Uses registered_date when present, else registration_date.
 */
export function assertVehicleSla(client, fields) {
  const sla = effectiveSlaYears(client);
  const regDate = fields.registered_date || fields.registration_date || null;
  if (!regDate) {
    return {
      error: `Registered date is required. Vehicles must be younger than ${sla} year(s) (SLA).`,
      status: 400,
    };
  }
  const age = vehicleAgeYears(regDate, fields.manufacture_year);
  if (age != null && age >= sla) {
    return {
      error: `Vehicle is ${age} year(s) old. SLA allows vehicles younger than ${sla} year(s) (from registered date).`,
      status: 400,
    };
  }
  return null;
}

export const SLA_SELECT = `c.site_code, c.sla_max_age_years, c.is_active AS client_is_active,
  TIMESTAMPDIFF(YEAR,
    COALESCE(v.registered_date, v.registration_date, IF(v.manufacture_year IS NULL, NULL, STR_TO_DATE(CONCAT(v.manufacture_year,'-01-01'), '%Y-%m-%d'))),
    CURDATE()) AS vehicle_age_years,
  CASE
    WHEN COALESCE(v.registered_date, v.registration_date, IF(v.manufacture_year IS NULL, NULL, STR_TO_DATE(CONCAT(v.manufacture_year,'-01-01'), '%Y-%m-%d'))) IS NULL THEN 0
    WHEN TIMESTAMPDIFF(YEAR,
      COALESCE(v.registered_date, v.registration_date, STR_TO_DATE(CONCAT(v.manufacture_year,'-01-01'), '%Y-%m-%d')),
      CURDATE()) >= LEAST(COALESCE(NULLIF(c.sla_max_age_years, 0), 1), 25) THEN 1
    ELSE 0
  END AS sla_exceeded`;
