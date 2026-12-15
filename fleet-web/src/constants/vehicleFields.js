/** Vehicle detail options and empty form defaults. */

/** Ownership / engagement mode — dropdown only; does not swap form sections. */
export const OWNERSHIP_OPTIONS = [
  { value: "OWN", label: "Owned" },
  { value: "ATTACHED", label: "Attached" },
  { value: "DCO", label: "DCO" },
];

/** Auto-filled owner name when Ownership is Owned or DCO. */
export const BTT_OWNER_NAME = "Basaveshwara Tours and Travels";

export function isCompanyOwnedOwnership(ownership) {
  const v = String(ownership || "").toUpperCase();
  return v === "OWN" || v === "OWNER" || v === "DCO";
}

/** Passbook / bank payee category — radios control which bank fields are visible. */
export const PASSBOOK_CATEGORY_OPTIONS = [
  { value: "OWNER", label: "Owner" },
  { value: "CONTRACT", label: "Contract/Agreement Holder" },
  { value: "SUB_VENDOR", label: "Sub Vendor" },
];

export const SUB_VENDOR_SELECT_OPTIONS = ["A", "B", "C", "D", "E"];

export const BLOOD_GROUP_OPTIONS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
  "Unknown",
];

export const FUEL_TYPE_OPTIONS = [
  { value: "DIE", label: "Diesel" },
  { value: "PET", label: "Petrol" },
  { value: "CNG", label: "CNG" },
  { value: "ELE", label: "Electric" },
  { value: "HYB", label: "Hybrid (Petrol-Electric)" },
];

export const AC_TYPE_OPTIONS = [
  { value: "AC", label: "AC" },
  { value: "NON_AC", label: "Non-AC" },
];

export const GPS_OPTIONS = [
  { value: "0", label: "No" },
  { value: "1", label: "Yes" },
];

export const SEATING_CAPACITY_MAX = 55;

export const SEATING_OPTIONS = Array.from({ length: SEATING_CAPACITY_MAX }, (_, i) => i + 1);

export const VENDOR_TYPE_OPTIONS = [
  { value: "SINGLE", label: "Single" },
  { value: "MULTIPLE", label: "Multiple" },
];

const FILE_KEYS = new Set([
  "driver_license_file",
  "driver_license_preview_url",
  "driver_police_file",
  "driver_police_preview_url",
  "driver_badge_file",
  "driver_badge_preview_url",
  "driver_photo_file",
  "driver_photo_preview_url",
  "driver_aadhaar_file",
  "driver_aadhaar_preview_url",
  "pan_file",
  "pan_preview_url",
  "passbook_file",
  "passbook_preview_url",
  "agreement_file",
  "agreement_preview_url",
  "party_aadhaar_file",
  "party_aadhaar_preview_url",
  "rc_preview_url",
  "rc_file",
  "insurance_file",
  "insurance_preview_url",
  "fc_file",
  "fc_preview_url",
  "puc_file",
  "puc_preview_url",
  "tax_file",
  "tax_preview_url",
  "permit_file",
  "permit_preview_url",
  "vehicle_photo_file",
  "vehicle_photo_preview_url",
  "owner_aadhaar_file",
  "owner_aadhaar_preview_url",
]);

/** Compliance uploads on induction form → vehicle_documents doc_type + expiry column. */
export const COMPLIANCE_UPLOAD_SPECS = [
  { docType: "INS", fileKey: "insurance_file", expiryKey: "insurance_expiry" },
  { docType: "FC", fileKey: "fc_file", expiryKey: "fitness_expiry" },
  { docType: "PUC", fileKey: "puc_file", expiryKey: "puc_expiry" },
  { docType: "TAX", fileKey: "tax_file", expiryKey: "tax_expiry" },
  { docType: "PERMIT", fileKey: "permit_file", expiryKey: "permit_expiry" },
  { docType: "VP", fileKey: "vehicle_photo_file", expiryKey: null },
];

/** Driver induction uploads → vehicle_documents (enables admin/SM preview after save). */
export const DRIVER_DOC_UPLOAD_SPECS = [
  {
    docType: "DL",
    fileKey: "driver_license_file",
    previewKey: "driver_license_preview_url",
    savedNameKey: "driver_license_saved_name",
    expiryKey: "driver_license_expiry",
  },
  {
    docType: "POLICE",
    fileKey: "driver_police_file",
    previewKey: "driver_police_preview_url",
    savedNameKey: "driver_police_saved_name",
    expiryKey: "driver_police_verification_expiry",
  },
  {
    docType: "DPHOTO",
    fileKey: "driver_photo_file",
    previewKey: "driver_photo_preview_url",
    savedNameKey: "driver_photo_saved_name",
    expiryKey: null,
  },
  {
    docType: "DAADHAAR",
    fileKey: "driver_aadhaar_file",
    previewKey: "driver_aadhaar_preview_url",
    savedNameKey: "driver_aadhaar_saved_name",
    expiryKey: null,
  },
];

/** Merge saved vehicle_documents into form preview fields (admin edit / reopen). */
export function hydrateFormFromSavedDocs(form, docs, mediaUrlFn) {
  const next = { ...form };
  const byType = {};
  for (const d of docs || []) {
    const t = String(d.doc_type || "").toUpperCase();
    if (!d?.file_path) continue;
    const prev = byType[t];
    if (!prev) {
      byType[t] = d;
      continue;
    }
    const prevCurrent = Number(prev.is_current) === 1;
    const nextCurrent = Number(d.is_current) === 1;
    if (nextCurrent && !prevCurrent) byType[t] = d;
    else if (nextCurrent === prevCurrent && Number(d.id) > Number(prev.id)) byType[t] = d;
  }
  for (const spec of DRIVER_DOC_UPLOAD_SPECS) {
    const d = byType[spec.docType];
    if (!d?.file_path) continue;
    next[spec.previewKey] = mediaUrlFn ? mediaUrlFn(d.file_path) : d.file_path;
    next[spec.savedNameKey] = d.original_filename || spec.docType;
  }
  return next;
}

/** Extra vehicle info fields (beyond registration / client / type). */
export const emptyVehicleDetails = () => ({
  ownership: "",
  owner_name: "",
  owner_phone: "",
  owner_aadhaar_number: "",
  owner_aadhaar_file: null,
  owner_aadhaar_preview_url: "",
  driver_same_as_owner: true,
  driver_name: "",
  driver_phone: "",
  driver_license_number: "",
  driver_license_expiry: "",
  driver_emergency_phone: "",
  driver_blood_group: "",
  driver_police_verification_expiry: "",
  driver_badge_expiry: "",
  driver_aadhaar_number: "",
  driver_license_file: null,
  driver_license_preview_url: "",
  driver_license_saved_name: "",
  driver_police_file: null,
  driver_police_preview_url: "",
  driver_police_saved_name: "",
  driver_badge_file: null,
  driver_badge_preview_url: "",
  driver_photo_file: null,
  driver_photo_preview_url: "",
  driver_photo_saved_name: "",
  driver_aadhaar_file: null,
  driver_aadhaar_preview_url: "",
  driver_aadhaar_saved_name: "",
  passbook_category: "",
  pan_number: "",
  party_aadhaar_number: "",
  sub_vendor_code: "",
  pan_file: null,
  pan_preview_url: "",
  passbook_file: null,
  passbook_preview_url: "",
  agreement_file: null,
  agreement_preview_url: "",
  party_aadhaar_file: null,
  party_aadhaar_preview_url: "",
  insurance_file: null,
  insurance_preview_url: "",
  fc_file: null,
  fc_preview_url: "",
  puc_file: null,
  puc_preview_url: "",
  tax_file: null,
  tax_preview_url: "",
  permit_file: null,
  permit_preview_url: "",
  vehicle_photo_file: null,
  vehicle_photo_preview_url: "",
  fuel_type: "",
  seating_capacity: "",
  registration_date: "",
  registered_date: "",
  manufacture_year: "",
  attach_date: "",
  sub_vendor: "",
  sub_vendor_phone: "",
  contractual_name: "",
  contractual_phone: "",
  account_holder_name: "",
  account_number: "",
  account_ifsc: "",
  account_bank_name: "",
  account_branch: "",
  account_city: "",
  ifsc_verified: false,
  lifetime_tax: false,
  engine_number: "",
  chassis_number: "",
  ac_type: "AC",
  gps_installed: "0",
  gps_imei: "",
  gps_vendor: "",
  gps_vendor_id: "",
  insurance_expiry: "",
  fitness_expiry: "",
  puc_expiry: "",
  tax_expiry: "",
  permit_expiry: "",
  form_49_expiry: "",
  notes: "",
  rc_preview_url: "",
});

export function detailsFromVehicleRow(row = {}) {
  const d = emptyVehicleDetails();
  for (const k of Object.keys(d)) {
    if (FILE_KEYS.has(k)) continue;
    if (k === "gps_installed") {
      d.gps_installed = row.gps_installed ? "1" : "0";
      continue;
    }
    if (k === "driver_same_as_owner" || k === "lifetime_tax" || k === "ifsc_verified") {
      d[k] =
        row[k] === true ||
        row[k] === 1 ||
        row[k] === "1";
      continue;
    }
    if (
      k.endsWith("_expiry") ||
      k === "attach_date" ||
      k === "registration_date" ||
      k === "registered_date" ||
      k === "driver_license_expiry" ||
      k === "driver_police_verification_expiry" ||
      k === "driver_badge_expiry"
    ) {
      d[k] = row[k] ? String(row[k]).slice(0, 10) : "";
      continue;
    }
    if (k === "manufacture_year" || k === "seating_capacity" || k === "gps_vendor_id") {
      d[k] = row[k] != null && row[k] !== "" ? String(row[k]) : "";
      continue;
    }
    if (k === "ac_type") {
      d.ac_type = row.ac_type ? String(row.ac_type) : "AC";
      continue;
    }
    d[k] = row[k] != null ? String(row[k]) : "";
  }
  if (!d.registration_date) {
    d.registration_date = new Date().toISOString().slice(0, 10);
  }
  // Map legacy stored codes for display
  if (d.ownership === "OWNER") d.ownership = "OWN";
  if (d.ownership === "SUB_VENDOR") d.ownership = "ATTACHED";
  if (d.ownership === "CONTRACTUAL") d.ownership = "DCO";
  if (d.ownership === "DRIVER_OWNER") {
    d.ownership = "OWN";
    d.driver_same_as_owner = true;
  }
  if (isCompanyOwnedOwnership(d.ownership)) {
    if (!d.owner_name) d.owner_name = BTT_OWNER_NAME;
    d.owner_phone = "";
    d.owner_aadhaar_number = "";
    d.owner_aadhaar_file = null;
    d.owner_aadhaar_preview_url = "";
  }
  if (!d.passbook_category) d.passbook_category = "OWNER";
  return d;
}

/** Payload fields for create/update API (null for empty strings). */
export function detailsPayload(form) {
  const nullIfEmpty = (v) => (v === "" || v == null ? null : v);
  const ownership = nullIfEmpty(form.ownership);
  let ownerName = nullIfEmpty(form.owner_name);
  let ownerPhone = nullIfEmpty(form.owner_phone);
  let driverName = nullIfEmpty(form.driver_name);
  let driverPhone = nullIfEmpty(form.driver_phone);
  const sameAsOwner = Boolean(form.driver_same_as_owner);

  if (sameAsOwner) {
    driverName = ownerName;
    driverPhone = ownerPhone;
  }

  // Owned / DCO are company vehicles — do not send personal owner phone / Aadhaar.
  let ownerAadhaar = nullIfEmpty(form.owner_aadhaar_number);
  if (isCompanyOwnedOwnership(ownership)) {
    if (!ownerName) ownerName = BTT_OWNER_NAME;
    ownerPhone = null;
    ownerAadhaar = null;
  }

  let accountHolder = nullIfEmpty(form.account_holder_name);
  const passbookCategory = nullIfEmpty(form.passbook_category) || "OWNER";
  if (passbookCategory === "OWNER") {
    accountHolder = ownerName;
  }

  return {
    ownership,
    owner_name: ownerName,
    owner_phone: ownerPhone,
    driver_same_as_owner: sameAsOwner,
    owner_aadhaar_number: ownerAadhaar,
    lifetime_tax: Boolean(form.lifetime_tax),
    driver_name: driverName,
    driver_phone: driverPhone,
    driver_license_number: nullIfEmpty(form.driver_license_number),
    driver_license_expiry: nullIfEmpty(form.driver_license_expiry),
    driver_emergency_phone: nullIfEmpty(form.driver_emergency_phone),
    driver_blood_group: nullIfEmpty(form.driver_blood_group),
    driver_police_verification_expiry: nullIfEmpty(form.driver_police_verification_expiry),
    driver_badge_expiry: nullIfEmpty(form.driver_badge_expiry),
    driver_aadhaar_number: sameAsOwner ? null : nullIfEmpty(form.driver_aadhaar_number),
    passbook_category: passbookCategory,
    pan_number: nullIfEmpty(form.pan_number),
    party_aadhaar_number:
      passbookCategory === "CONTRACT" ? nullIfEmpty(form.party_aadhaar_number) : null,
    sub_vendor_code:
      passbookCategory === "SUB_VENDOR" ? nullIfEmpty(form.sub_vendor_code) : null,
    fuel_type: nullIfEmpty(form.fuel_type),
    seating_capacity:
      form.seating_capacity === "" || form.seating_capacity == null
        ? null
        : Number(form.seating_capacity),
    registration_date:
      nullIfEmpty(form.registration_date) || new Date().toISOString().slice(0, 10),
    registered_date: nullIfEmpty(form.registered_date),
    manufacture_year: (() => {
      if (form.registered_date) {
        const y = Number(String(form.registered_date).slice(0, 4));
        return Number.isFinite(y) ? y : null;
      }
      if (form.manufacture_year === "" || form.manufacture_year == null) return null;
      return Number(form.manufacture_year);
    })(),
    attach_date: nullIfEmpty(form.attach_date),
    sub_vendor: nullIfEmpty(form.sub_vendor),
    sub_vendor_phone: nullIfEmpty(form.sub_vendor_phone),
    contractual_name: nullIfEmpty(form.contractual_name),
    contractual_phone: nullIfEmpty(form.contractual_phone),
    account_holder_name: accountHolder,
    account_number: nullIfEmpty(form.account_number),
    account_ifsc: nullIfEmpty(form.account_ifsc),
    account_bank_name: nullIfEmpty(form.account_bank_name),
    account_branch: nullIfEmpty(form.account_branch),
    account_city: nullIfEmpty(form.account_city),
    engine_number: nullIfEmpty(form.engine_number),
    chassis_number: nullIfEmpty(form.chassis_number),
    ac_type: nullIfEmpty(form.ac_type) || "AC",
    gps_installed: form.gps_installed === "1" || form.gps_installed === true || form.gps_installed === 1,
    gps_imei: nullIfEmpty(form.gps_imei),
    gps_vendor: nullIfEmpty(form.gps_vendor),
    gps_vendor_id:
      form.gps_vendor_id === "" || form.gps_vendor_id == null ? null : Number(form.gps_vendor_id),
    insurance_expiry: nullIfEmpty(form.insurance_expiry),
    fitness_expiry: nullIfEmpty(form.fitness_expiry),
    puc_expiry: nullIfEmpty(form.puc_expiry),
    tax_expiry: nullIfEmpty(form.tax_expiry),
    permit_expiry: nullIfEmpty(form.permit_expiry),
    form_49_expiry: nullIfEmpty(form.form_49_expiry),
    notes: nullIfEmpty(form.notes),
  };
}

export function fuelLabel(code) {
  return FUEL_TYPE_OPTIONS.find((o) => o.value === code)?.label || code || "—";
}

export function ownershipLabel(code) {
  const legacy = {
    OWNER: "Owned",
    OWN: "Owned",
    SUB_VENDOR: "Attached",
    CONTRACTUAL: "DCO",
    DRIVER_OWNER: "Owned",
  };
  if (legacy[code]) return legacy[code];
  return OWNERSHIP_OPTIONS.find((o) => o.value === code)?.label || code || "—";
}

export function passbookCategoryLabel(code) {
  return PASSBOOK_CATEGORY_OPTIONS.find((o) => o.value === code)?.label || code || "—";
}
