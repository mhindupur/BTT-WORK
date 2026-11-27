/** Vehicle detail options and empty form defaults. */

/** Ownership / engagement mode when adding a vehicle. */
export const OWNERSHIP_OPTIONS = [
  {
    value: "DRIVER_OWNER",
    label: "Driver/Owner",
    help: "Owner and driver are the same person. Owner name and mobile prefill driver information.",
  },
  {
    value: "OWN",
    label: "OWN",
    help: "Vehicle owned; collect owner and driver details separately.",
  },
  {
    value: "ATTACHED",
    label: "Attached",
    help: "Attached vehicle — collect owner, driver, and attach party details.",
  },
  {
    value: "DCO",
    label: "DCO",
    help: "DCO engagement — collect owner, driver, and DCO party details.",
  },
];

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

/** Extra vehicle info fields (beyond registration / client / type). */
export const emptyVehicleDetails = () => ({
  ownership: "",
  owner_name: "",
  owner_phone: "",
  driver_name: "",
  driver_phone: "",
  driver_license_number: "",
  driver_license_expiry: "",
  driver_emergency_phone: "",
  driver_blood_group: "",
  driver_license_file: null,
  driver_license_preview_url: "",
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
    if (k === "gps_installed") {
      d.gps_installed = row.gps_installed ? "1" : "0";
      continue;
    }
    if (k === "rc_preview_url" || k === "driver_license_file" || k === "driver_license_preview_url") {
      continue;
    }
    if (
      k.endsWith("_expiry") ||
      k === "attach_date" ||
      k === "registration_date" ||
      k === "registered_date" ||
      k === "driver_license_expiry"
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

  if (ownership === "DRIVER_OWNER") {
    driverName = ownerName;
    driverPhone = ownerPhone;
  }

  return {
    ownership,
    owner_name: ownerName,
    owner_phone: ownerPhone,
    driver_name: driverName,
    driver_phone: driverPhone,
    driver_license_number: nullIfEmpty(form.driver_license_number),
    driver_license_expiry: nullIfEmpty(form.driver_license_expiry),
    driver_emergency_phone: nullIfEmpty(form.driver_emergency_phone),
    driver_blood_group: nullIfEmpty(form.driver_blood_group),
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
    account_holder_name: nullIfEmpty(form.account_holder_name),
    account_number: nullIfEmpty(form.account_number),
    account_ifsc: nullIfEmpty(form.account_ifsc),
    account_bank_name: nullIfEmpty(form.account_bank_name),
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
  const legacy = { OWNER: "OWN", SUB_VENDOR: "Attached", CONTRACTUAL: "DCO" };
  if (legacy[code]) return legacy[code];
  return OWNERSHIP_OPTIONS.find((o) => o.value === code)?.label || code || "—";
}

export function accountSectionTitle(ownership) {
  if (ownership === "DRIVER_OWNER") return "Driver/Owner account details";
  if (ownership === "OWN" || ownership === "OWNER") return "Owner account details";
  if (ownership === "ATTACHED" || ownership === "SUB_VENDOR") return "Attached / party account details";
  if (ownership === "DCO" || ownership === "CONTRACTUAL") return "DCO account details";
  return "Account details";
}

export function isDriverOwnerMode(ownership) {
  return ownership === "DRIVER_OWNER";
}

export function showsPartyContact(ownership) {
  return ownership === "ATTACHED" || ownership === "DCO" || ownership === "SUB_VENDOR" || ownership === "CONTRACTUAL";
}
