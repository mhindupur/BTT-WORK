/** Friendly labels for vehicle supporting documents (site manager + admin). */
export const VEHICLE_DOC_SECTIONS = [
  {
    type: "RC",
    title: "RC Book",
    short: "Registration Certificate",
    help: "Photo or PDF of the vehicle RC book. RC has no separate expiry. Within Registered Date + 2 years − 1 day it also serves as FC proof; within + 1 year − 1 day it also serves as PUC proof.",
    needsExpiry: false,
    recommended: true,
    optional: false,
  },
  {
    type: "INS",
    title: "Insurance",
    short: "Insurance policy",
    help: "Upload insurance paper and select expiry date.",
    needsExpiry: true,
    vehicleDateField: "insurance_expiry",
    recommended: true,
    optional: false,
  },
  {
    type: "FC",
    title: "Fitness (FC)",
    short: "Fitness Certificate",
    help: "Upload FC certificate and select expiry date. Not required while today is on/before Registered Date + 2 years − 1 day — RC Book is accepted as proof.",
    needsExpiry: true,
    vehicleDateField: "fitness_expiry",
    recommended: true,
    optional: false,
  },
  {
    type: "PUC",
    title: "PUC",
    short: "Pollution certificate",
    help: "Upload PUC certificate and select expiry date. Not required while today is on/before Registered Date + 1 year − 1 day — RC Book is accepted as proof.",
    needsExpiry: true,
    vehicleDateField: "puc_expiry",
    recommended: true,
    optional: false,
  },
  {
    type: "TAX",
    title: "Road Tax",
    short: "Tax receipt",
    help: "Upload tax receipt and select expiry / valid-till date.",
    needsExpiry: true,
    vehicleDateField: "tax_expiry",
    recommended: true,
    optional: false,
  },
  {
    type: "PERMIT",
    title: "Permit",
    short: "Permit",
    help: "Upload permit and select the expiry date here.",
    needsExpiry: true,
    vehicleDateField: "permit_expiry",
    recommended: true,
    optional: false,
  },
  {
    type: "VP",
    title: "Vehicle photo",
    short: "Photo of vehicle",
    help: "Clear photo of the vehicle (number plate visible if possible).",
    needsExpiry: false,
    recommended: true,
    optional: false,
  },
  {
    type: "OTHER",
    title: "Other document",
    short: "Any other paper (optional)",
    help: "Optional — upload only if you have an extra supporting paper.",
    needsExpiry: false,
    recommended: false,
    optional: true,
  },
];

/** Docs site manager should walk through by default (includes Permit + Vehicle photo). */
export const PRIMARY_DOC_SECTIONS = VEHICLE_DOC_SECTIONS.filter((s) => !s.optional);
export const OPTIONAL_DOC_SECTIONS = VEHICLE_DOC_SECTIONS.filter((s) => s.optional);

/** Driver induction files stored on vehicle_documents — SM upload + admin checklist. */
export const DRIVER_DOC_SECTIONS = [
  {
    type: "DL",
    title: "Driving licence (DL)",
    short: "Driver licence",
    help: "Upload a clear scan/photo of the driving licence. Re-upload here if admin rejects it.",
    needsExpiry: true,
    vehicleDateField: "driver_license_expiry",
    optional: false,
  },
  {
    type: "POLICE",
    title: "Police verification",
    short: "Police verification",
    help: "Police verification certificate for the driver. Re-upload here if admin rejects it.",
    needsExpiry: true,
    vehicleDateField: "driver_police_verification_expiry",
    optional: false,
  },
  {
    type: "DPHOTO",
    title: "Driver photo",
    short: "Driver display picture",
    help: "Clear recent photo of the driver.",
    needsExpiry: false,
    optional: false,
  },
  {
    type: "DAADHAAR",
    title: "Driver Aadhaar",
    short: "Driver Aadhaar",
    help: "Driver Aadhaar card or masked Aadhaar copy.",
    needsExpiry: false,
    optional: false,
  },
];

export function docSectionTitle(type) {
  const t = String(type || "").toUpperCase();
  return (
    VEHICLE_DOC_SECTIONS.find((s) => s.type === t)?.title ||
    DRIVER_DOC_SECTIONS.find((s) => s.type === t)?.title ||
    t ||
    "Document"
  );
}

export const DOC_STATUS_LABEL = {
  pending: "Waiting for admin",
  approved: "Verified by admin",
  rejected: "Rejected — please re-upload",
};

export const APPROVAL_STATUS_LABEL = {
  draft: "Draft — upload documents",
  pending_review: "Sent to admin — waiting",
  approved: "Approved — ready for work",
  rejected: "Rejected — fix and submit again",
};
