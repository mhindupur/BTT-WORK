/**
 * Shared vehicle create/update field helpers used by admin + site-manager routes.
 * Keeps route files focused on HTTP / auth / persistence.
 */

import { queryOne } from "../db.js";
import { addYearsMinusOneDay, rcCoversFitness, rcCoversPuc } from "./vehicleReg.js";

export async function resolveVehicleType(body, existing = {}) {
  let typeId =
    body.vehicle_type_id != null && body.vehicle_type_id !== ""
      ? Number(body.vehicle_type_id)
      : existing.vehicle_type_id != null
        ? Number(existing.vehicle_type_id)
        : null;
  if (Object.prototype.hasOwnProperty.call(body, "vehicle_type_id") && (body.vehicle_type_id === "" || body.vehicle_type_id == null)) {
    typeId = null;
  }
  let makeModel = existing.make_model ?? null;
  if (Object.prototype.hasOwnProperty.call(body, "make_model")) {
    makeModel = body.make_model === "" || body.make_model == null ? null : String(body.make_model);
  }
  if (typeId) {
    const t = await queryOne("SELECT id, name FROM vehicle_types WHERE id = ? AND is_active = 1", [typeId]);
    if (!t) return { error: "Invalid vehicle type", status: 400 };
    typeId = t.id;
    makeModel = t.name;
  }
  return { vehicle_type_id: typeId, make_model: makeModel };
}

/** Resolve GPS vendor master id; keep gps_vendor text in sync with vendor name. */
export async function resolveGpsVendor(body, existing = {}, gpsInstalled) {
  if (!gpsInstalled) {
    return { gps_vendor_id: null, gps_vendor: null };
  }
  const hasId = Object.prototype.hasOwnProperty.call(body, "gps_vendor_id");
  let vendorId = hasId
    ? body.gps_vendor_id === "" || body.gps_vendor_id == null
      ? null
      : Number(body.gps_vendor_id)
    : existing.gps_vendor_id != null
      ? Number(existing.gps_vendor_id)
      : null;
  if (vendorId != null && !Number.isFinite(vendorId)) {
    return { error: "Invalid GPS vendor", status: 400 };
  }
  if (vendorId) {
    const v = await queryOne("SELECT id, name FROM gps_vendors WHERE id = ? AND is_active = 1", [vendorId]);
    if (!v) return { error: "Invalid GPS vendor", status: 400 };
    return { gps_vendor_id: v.id, gps_vendor: v.name };
  }
  let gpsVendor = existing.gps_vendor ?? null;
  if (Object.prototype.hasOwnProperty.call(body, "gps_vendor")) {
    gpsVendor = body.gps_vendor === "" || body.gps_vendor == null ? null : String(body.gps_vendor);
  }
  return { gps_vendor_id: null, gps_vendor: gpsVendor };
}

const PHONE_FIELDS = new Set([
  "owner_phone",
  "driver_phone",
  "sub_vendor_phone",
  "contractual_phone",
  "driver_emergency_phone",
]);

const VEHICLE_STRING_FIELDS = [
  "owner_name",
  "owner_phone",
  "driver_name",
  "driver_phone",
  "driver_license_number",
  "driver_license_expiry",
  "driver_emergency_phone",
  "driver_blood_group",
  "driver_aadhaar_number",
  "driver_police_verification_expiry",
  "driver_badge_expiry",
  "ownership",
  "passbook_category",
  "pan_number",
  "party_aadhaar_number",
  "sub_vendor_code",
  "make_model",
  "fuel_type",
  "sub_vendor",
  "sub_vendor_phone",
  "contractual_name",
  "contractual_phone",
  "account_holder_name",
  "account_number",
  "account_ifsc",
  "account_bank_name",
  "account_branch",
  "account_city",
  "owner_aadhaar_number",
  "engine_number",
  "chassis_number",
  "ac_type",
  "gps_imei",
  "gps_vendor",
  "insurance_expiry",
  "fitness_expiry",
  "puc_expiry",
  "tax_expiry",
  "permit_expiry",
  "form_49_expiry",
  "attach_date",
  "registration_date",
  "registered_date",
  "notes",
];

/** Core columns used by existing INSERT/UPDATE placeholders (unchanged count). */
export const VEHICLE_INSERT_COLS = `owner_name, owner_phone, driver_name, driver_phone, ownership, make_model, vehicle_type_id, fuel_type,
  seating_capacity, registration_date, registered_date, manufacture_year, attach_date, sub_vendor, sub_vendor_phone,
  contractual_name, contractual_phone, account_holder_name, account_number, account_ifsc, account_bank_name,
  engine_number, chassis_number, ac_type,
  gps_installed, gps_imei, gps_vendor, gps_vendor_id,
  insurance_expiry, fitness_expiry, puc_expiry, tax_expiry, permit_expiry, form_42_47_expiry, form_49_expiry`;

export function vehicleFieldValues(f, typeRes) {
  return [
    f.owner_name,
    f.owner_phone,
    f.driver_name,
    f.driver_phone,
    f.ownership,
    typeRes.make_model,
    typeRes.vehicle_type_id,
    f.fuel_type,
    f.seating_capacity,
    f.registration_date,
    f.registered_date,
    f.manufacture_year,
    f.attach_date,
    f.sub_vendor,
    f.sub_vendor_phone,
    f.contractual_name,
    f.contractual_phone,
    f.account_holder_name,
    f.account_number,
    f.account_ifsc,
    f.account_bank_name,
    f.engine_number,
    f.chassis_number,
    f.ac_type,
    f.gps_installed,
    f.gps_imei,
    f.gps_vendor,
    f.gps_vendor_id,
    f.insurance_expiry,
    f.fitness_expiry,
    f.puc_expiry,
    f.tax_expiry,
    f.permit_expiry,
    f.form_42_47_expiry,
    f.form_49_expiry,
  ];
}

/** Persist driver / bank extras added in migrations 014–016. */
export async function persistDriverExtraFields(execute, vehicleId, f) {
  try {
    await execute(
      `UPDATE vehicles SET
        driver_license_number=?, driver_license_expiry=?,
        driver_emergency_phone=?, driver_blood_group=?,
        driver_same_as_owner=?, driver_aadhaar_number=?,
        driver_police_verification_expiry=?, driver_badge_expiry=?,
        passbook_category=?, pan_number=?, party_aadhaar_number=?, sub_vendor_code=?,
        lifetime_tax=?, owner_aadhaar_number=?, account_branch=?, account_city=?
       WHERE id=?`,
      [
        f.driver_license_number ?? null,
        f.driver_license_expiry ?? null,
        f.driver_emergency_phone ?? null,
        f.driver_blood_group ?? null,
        f.driver_same_as_owner ? 1 : 0,
        f.driver_aadhaar_number ?? null,
        f.driver_police_verification_expiry ?? null,
        f.driver_badge_expiry ?? null,
        f.passbook_category || null,
        f.pan_number ?? null,
        f.party_aadhaar_number ?? null,
        f.sub_vendor_code ?? null,
        f.lifetime_tax ? 1 : 0,
        f.owner_aadhaar_number ?? null,
        f.account_branch ?? null,
        f.account_city ?? null,
        vehicleId,
      ]
    );
  } catch (e) {
    if (e?.code === "ER_BAD_FIELD_ERROR") {
      const err = new Error(
        "Database schema is outdated (missing vehicle driver/bank columns). " +
          "Restart the API (auto-migrates) or apply fleet-db/migration_015_passbook_driver_bank.sql " +
          "and migration_016_lifetime_tax_owner_aadhaar_bank.sql."
      );
      err.status = 500;
      err.cause = e;
      throw err;
    }
    throw e;
  }
}

function digits10(v) {
  return String(v ?? "")
    .replace(/\D/g, "")
    .slice(0, 10);
}

/** Store product ownership codes: OWN | ATTACHED | DCO (legacy mapped). */
function normalizeOwnershipMode(raw) {
  const v = String(raw || "").trim().toUpperCase();
  if (!v) return null;
  if (v === "OWNER" || v === "DRIVER_OWNER") return "OWN";
  if (v === "SUB_VENDOR") return "ATTACHED";
  if (v === "CONTRACTUAL") return "DCO";
  if (["OWN", "ATTACHED", "DCO"].includes(v)) return v;
  return v;
}

function normalizePassbookCategory(raw) {
  const v = String(raw || "").trim().toUpperCase();
  if (!v) return null;
  if (v === "CONTRACT" || v === "CONTRACT_AGREEMENT" || v === "CONTRACTUAL") return "CONTRACT";
  if (v === "SUB_VENDOR") return "SUB_VENDOR";
  if (v === "OWNER") return "OWNER";
  return null;
}

export function pickVehicleFields(body, existing = {}) {
  const out = {
    owner_name: existing.owner_name ?? null,
    owner_phone: existing.owner_phone ?? null,
    driver_name: existing.driver_name ?? null,
    driver_phone: existing.driver_phone ?? null,
    driver_license_number: existing.driver_license_number ?? null,
    driver_license_expiry: existing.driver_license_expiry ?? null,
    driver_emergency_phone: existing.driver_emergency_phone ?? null,
    driver_blood_group: existing.driver_blood_group ?? null,
    driver_same_as_owner: existing.driver_same_as_owner ? 1 : 0,
    driver_aadhaar_number: existing.driver_aadhaar_number ?? null,
    driver_police_verification_expiry: existing.driver_police_verification_expiry ?? null,
    driver_badge_expiry: existing.driver_badge_expiry ?? null,
    ownership: existing.ownership ?? null,
    passbook_category: existing.passbook_category ?? null,
    pan_number: existing.pan_number ?? null,
    party_aadhaar_number: existing.party_aadhaar_number ?? null,
    sub_vendor_code: existing.sub_vendor_code ?? null,
    make_model: existing.make_model ?? null,
    fuel_type: existing.fuel_type ?? null,
    seating_capacity: existing.seating_capacity ?? null,
    registration_date: existing.registration_date ?? null,
    registered_date: existing.registered_date ?? null,
    manufacture_year: existing.manufacture_year ?? null,
    attach_date: existing.attach_date ?? null,
    sub_vendor: existing.sub_vendor ?? null,
    sub_vendor_phone: existing.sub_vendor_phone ?? null,
    contractual_name: existing.contractual_name ?? null,
    contractual_phone: existing.contractual_phone ?? null,
    account_holder_name: existing.account_holder_name ?? null,
    account_number: existing.account_number ?? null,
    account_ifsc: existing.account_ifsc ?? null,
    account_bank_name: existing.account_bank_name ?? null,
    account_branch: existing.account_branch ?? null,
    account_city: existing.account_city ?? null,
    owner_aadhaar_number: existing.owner_aadhaar_number ?? null,
    lifetime_tax: existing.lifetime_tax ? 1 : 0,
    engine_number: existing.engine_number ?? null,
    chassis_number: existing.chassis_number ?? null,
    ac_type: existing.ac_type ?? null,
    gps_installed: existing.gps_installed != null ? Number(existing.gps_installed) : 0,
    gps_imei: existing.gps_imei ?? null,
    gps_vendor: existing.gps_vendor ?? null,
    gps_vendor_id: existing.gps_vendor_id ?? null,
    insurance_expiry: existing.insurance_expiry ?? null,
    fitness_expiry: existing.fitness_expiry ?? null,
    puc_expiry: existing.puc_expiry ?? null,
    tax_expiry: existing.tax_expiry ?? null,
    permit_expiry: existing.permit_expiry ?? null,
    form_42_47_expiry: null,
    form_49_expiry: existing.form_49_expiry ?? null,
    notes: existing.notes ?? null,
    is_active: existing.is_active != null ? Number(existing.is_active) : 1,
  };
  for (const k of VEHICLE_STRING_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, k)) {
      const v = body[k];
      if (v === "" || v == null) out[k] = null;
      else if (PHONE_FIELDS.has(k)) out[k] = digits10(v) || null;
      else if (
        k === "driver_aadhaar_number" ||
        k === "party_aadhaar_number" ||
        k === "owner_aadhaar_number"
      ) {
        out[k] = String(v).replace(/\D/g, "").slice(0, 12) || null;
      } else out[k] = String(v);
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, "driver_same_as_owner")) {
    out.driver_same_as_owner =
      body.driver_same_as_owner === true ||
      body.driver_same_as_owner === 1 ||
      body.driver_same_as_owner === "1"
        ? 1
        : 0;
  }
  if (Object.prototype.hasOwnProperty.call(body, "lifetime_tax")) {
    out.lifetime_tax =
      body.lifetime_tax === true || body.lifetime_tax === 1 || body.lifetime_tax === "1" ? 1 : 0;
  }
  if (out.lifetime_tax) {
    out.tax_expiry = "2900-01-01";
  }
  if (Object.prototype.hasOwnProperty.call(body, "ownership") || out.ownership) {
    const wasDriverOwner = String(body.ownership || existing.ownership || "").toUpperCase() === "DRIVER_OWNER";
    out.ownership = normalizeOwnershipMode(out.ownership);
    if (wasDriverOwner && !Object.prototype.hasOwnProperty.call(body, "driver_same_as_owner")) {
      out.driver_same_as_owner = 1;
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, "passbook_category") || out.passbook_category) {
    out.passbook_category = normalizePassbookCategory(out.passbook_category);
  }
  if (out.driver_same_as_owner) {
    out.driver_name = out.owner_name;
    out.driver_phone = out.owner_phone;
    out.driver_aadhaar_number = null;
  }
  if (out.passbook_category === "OWNER") {
    out.account_holder_name = out.owner_name;
  }
  if (out.account_ifsc) out.account_ifsc = String(out.account_ifsc).toUpperCase();
  if (Object.prototype.hasOwnProperty.call(body, "manufacture_year")) {
    const y = body.manufacture_year;
    if (y === "" || y == null) out.manufacture_year = null;
    else {
      const n = Number(y);
      out.manufacture_year = Number.isFinite(n) ? n : null;
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, "seating_capacity")) {
    const s = body.seating_capacity;
    if (s === "" || s == null) out.seating_capacity = null;
    else {
      const n = Number(s);
      out.seating_capacity = Number.isFinite(n) && n >= 1 && n <= 55 ? n : null;
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, "gps_installed")) {
    out.gps_installed = body.gps_installed === true || body.gps_installed === 1 || body.gps_installed === "1" ? 1 : 0;
  }
  if (Object.prototype.hasOwnProperty.call(body, "is_active")) {
    out.is_active = body.is_active ? 1 : 0;
  }
  // While RC covers FC/PUC windows, force auto expiry (Registered Date + N years − 1 day).
  const regProof = out.registered_date || out.registration_date || null;
  if (regProof && rcCoversFitness(regProof)) {
    const autoFc = addYearsMinusOneDay(regProof, 2);
    if (autoFc) out.fitness_expiry = autoFc;
  }
  if (regProof && rcCoversPuc(regProof)) {
    const autoPuc = addYearsMinusOneDay(regProof, 1);
    if (autoPuc) out.puc_expiry = autoPuc;
  }
  return out;
}
