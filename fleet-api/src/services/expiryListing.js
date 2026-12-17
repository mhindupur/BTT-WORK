import { query, queryOne } from "../db.js";
import {
  DRIVER_EXPIRY_DOCS,
  VEHICLE_EXPIRY_DOCS,
} from "../constants/expiryDocs.js";

function ymd(d) {
  if (!d) return null;
  if (typeof d === "string") return d.slice(0, 10);
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

function daysBetween(fromYmd, toYmd) {
  const a = new Date(`${fromYmd}T00:00:00Z`);
  const b = new Date(`${toYmd}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export function todayYmd() {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: process.env.REMINDER_TIMEZONE || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function statusForDays(days) {
  if (days < 0) return "expired";
  if (days === 0) return "expires_today";
  if (days <= 3) return "due_soon";
  if (days <= 15) return "upcoming";
  return "later";
}

async function approvedExpiry(vehicleId, docType) {
  const row = await queryOne(
    `SELECT expiry_date FROM vehicle_documents
     WHERE vehicle_id = ? AND doc_type = ? AND status = 'approved' AND expiry_date IS NOT NULL
     ORDER BY expiry_date DESC, id DESC LIMIT 1`,
    [vehicleId, docType]
  );
  return ymd(row?.expiry_date);
}

/**
 * Document expiries for vehicles (and linked drivers) in scope.
 * @param {{ clientIds?: number[], siteManagerId?: number, horizonDays?: number, includeExpiredDays?: number }} opts
 */
export async function listScopedDocumentExpiries(opts = {}) {
  const today = todayYmd();
  const horizonDays = Number(opts.horizonDays ?? 30);
  const includeExpiredDays = Number(opts.includeExpiredDays ?? 15);
  const clientIds = Array.isArray(opts.clientIds) ? opts.clientIds.map(Number).filter(Boolean) : null;
  const siteManagerId = opts.siteManagerId != null ? Number(opts.siteManagerId) : null;

  let vehicles = [];
  if (siteManagerId) {
    vehicles = await query(
      `SELECT v.id, v.registration_number, v.client_id, v.owner_name, v.approval_status, v.is_active,
              v.insurance_expiry, v.fitness_expiry, v.puc_expiry, v.tax_expiry, v.permit_expiry,
              v.form_49_expiry,
              c.name AS client_name, c.site_code
       FROM vehicles v
       JOIN clients c ON c.id = v.client_id
       WHERE v.is_active = 1
         AND (
           v.submitted_by_site_manager_id = ?
           OR v.id IN (SELECT vehicle_id FROM vehicle_site_managers WHERE site_manager_id = ?)
         )
       ORDER BY v.registration_number`,
      [siteManagerId, siteManagerId]
    );
  } else if (clientIds) {
    if (!clientIds.length) return [];
    const ph = clientIds.map(() => "?").join(",");
    vehicles = await query(
      `SELECT v.id, v.registration_number, v.client_id, v.owner_name, v.approval_status, v.is_active,
              v.insurance_expiry, v.fitness_expiry, v.puc_expiry, v.tax_expiry, v.permit_expiry,
              v.form_49_expiry,
              c.name AS client_name, c.site_code,
              (SELECT GROUP_CONCAT(u.full_name ORDER BY u.full_name SEPARATOR ', ')
                 FROM vehicle_site_managers vsm
                 JOIN site_managers sm ON sm.id = vsm.site_manager_id
                 JOIN users u ON u.id = sm.user_id
                WHERE vsm.vehicle_id = v.id) AS site_manager_names
       FROM vehicles v
       JOIN clients c ON c.id = v.client_id
       WHERE v.client_id IN (${ph}) AND v.is_active = 1
       ORDER BY c.name, v.registration_number`,
      clientIds
    );
  }

  const out = [];
  for (const v of vehicles) {
    for (const doc of VEHICLE_EXPIRY_DOCS) {
      let expiry = await approvedExpiry(v.id, doc.docType);
      if (!expiry && doc.column) expiry = ymd(v[doc.column]);
      if (!expiry && doc.fromDocuments) {
        const anyDoc = await queryOne(
          `SELECT expiry_date FROM vehicle_documents
           WHERE vehicle_id = ? AND doc_type = ? AND expiry_date IS NOT NULL
           ORDER BY expiry_date DESC, id DESC LIMIT 1`,
          [v.id, doc.docType]
        );
        expiry = ymd(anyDoc?.expiry_date);
      }
      if (!expiry) continue;
      const days = daysBetween(today, expiry);
      if (days > horizonDays) continue;
      if (days < -includeExpiredDays) continue;
      out.push({
        entity_type: "vehicle",
        entity_id: v.id,
        vehicle_id: v.id,
        entity_label: v.registration_number,
        registration_number: v.registration_number,
        client_id: v.client_id,
        client_name: v.client_name,
        site_code: v.site_code,
        owner_name: v.owner_name || null,
        site_manager_names: v.site_manager_names || null,
        doc_type: doc.docType,
        doc_label: doc.label,
        expiry_date: expiry,
        days_before: days,
        status: statusForDays(days),
      });
    }
  }

  const vehicleIds = vehicles.map((v) => v.id);
  if (vehicleIds.length) {
    const ph = vehicleIds.map(() => "?").join(",");
    const drivers = await query(
      `SELECT d.id, d.full_name, d.license_expiry, d.vehicle_id, d.client_id,
              v.registration_number, c.name AS client_name, c.site_code
       FROM drivers d
       LEFT JOIN vehicles v ON v.id = d.vehicle_id
       LEFT JOIN clients c ON c.id = d.client_id
       WHERE d.is_active = 1 AND d.license_expiry IS NOT NULL
         AND d.vehicle_id IN (${ph})`,
      vehicleIds
    );
    for (const d of drivers) {
      for (const doc of DRIVER_EXPIRY_DOCS) {
        const expiry = ymd(d[doc.column]);
        if (!expiry) continue;
        const days = daysBetween(today, expiry);
        if (days > horizonDays) continue;
        if (days < -includeExpiredDays) continue;
        out.push({
          entity_type: "driver",
          entity_id: d.id,
          vehicle_id: d.vehicle_id || null,
          entity_label: d.registration_number
            ? `${d.full_name} (${d.registration_number})`
            : d.full_name,
          registration_number: d.registration_number || null,
          client_id: d.client_id,
          client_name: d.client_name,
          site_code: d.site_code,
          owner_name: d.full_name,
          site_manager_names: null,
          doc_type: doc.docType,
          doc_label: doc.label,
          expiry_date: expiry,
          days_before: days,
          status: statusForDays(days),
        });
      }
    }
  }

  out.sort((a, b) => String(a.expiry_date).localeCompare(String(b.expiry_date)));
  return out;
}
