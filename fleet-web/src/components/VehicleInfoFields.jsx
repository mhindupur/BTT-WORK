import { useEffect, useState } from "react";
import api from "../api";
import PhoneInput from "./PhoneInput";
import {
  AC_TYPE_OPTIONS,
  BLOOD_GROUP_OPTIONS,
  BTT_OWNER_NAME,
  DRIVER_DOC_UPLOAD_SPECS,
  FUEL_TYPE_OPTIONS,
  GPS_OPTIONS,
  OWNERSHIP_OPTIONS,
  PASSBOOK_CATEGORY_OPTIONS,
  SEATING_OPTIONS,
  SUB_VENDOR_SELECT_OPTIONS,
  isCompanyOwnedOwnership,
} from "../constants/vehicleFields";
import { minExpiryISODate } from "../utils/dateRules";
import { digits10 } from "../utils/phone";
import {
  LIFETIME_TAX_EXPIRY,
  addYearsMinusOneDay,
  effectiveSlaYears,
  fitnessUploadRequired,
  pucUploadRequired as isPucUploadRequired,
  registeredDateSlaMessage,
} from "../utils/vehicleReg";
import { applyFormPatch } from "../utils/formState";
import {
  ClearUploadButton,
  PreviewIconButton,
  UPLOAD_ACCEPT_DOCS,
  UPLOAD_ACCEPT_IMAGES,
  isAllowedUploadFile,
  previewFromFile,
} from "./DocumentPreviewPanel";

const inputCls = "w-full border rounded-lg px-3 py-2 bg-white";
const readonlyCls = `${inputCls} bg-slate-100 text-slate-600`;
const labelCls = "block text-xs font-semibold text-slate-600 mb-1";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function Labeled({ label, children, hint }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

function typeLabel(t) {
  const pax = t.passenger_count != null && t.passenger_count !== "" ? Number(t.passenger_count) : null;
  if (pax != null && Number.isFinite(pax)) return `${t.name} (${pax} pax)`;
  return t.name;
}

function digitsOnly(v, max) {
  return String(v ?? "")
    .replace(/\D/g, "")
    .slice(0, max);
}

function dlNumberOnly(v) {
  return String(v ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * File input + eye preview + clear.
 * Preview is enabled only when a local File, preview URL, or existing server file is present.
 */
function FileWithPreview({
  label,
  accept,
  fileKey,
  previewKey,
  value,
  set,
  imageOnly = false,
  onShowPreview,
  /** Optional already-saved server URL (e.g. /uploads/...). Enables preview when no new file chosen. */
  existingUrl = "",
  existingName = "",
  /** Optional form key for saved filename display (cleared with upload). */
  savedNameKey = "",
  /** When set (admin edit), persist the chosen file immediately after local preview. */
  onPersistFile = null,
  hint = "",
}) {
  const file = value[fileKey];
  const localUrl = value[previewKey] || "";
  const url = localUrl || existingUrl || "";
  const hasFile = Boolean(file || url || existingName);

  function showPreview(nextFile = file, nextUrl = url) {
    if (!nextFile && !nextUrl) return;
    onShowPreview?.(previewFromFile(nextFile, label, nextUrl || ""));
  }

  function clearUpload() {
    if (localUrl && String(localUrl).startsWith("blob:")) {
      try {
        URL.revokeObjectURL(localUrl);
      } catch {
        /* ignore */
      }
    }
    const patch = { [fileKey]: null, [previewKey]: "" };
    if (savedNameKey) patch[savedNameKey] = "";
    set(patch);
    onShowPreview?.(null);
  }

  function onFile(next) {
    if (!next) {
      clearUpload();
      return;
    }
    if (!isAllowedUploadFile(next, { imageOnly })) {
      window.alert(
        imageOnly
          ? `${label} must be JPG, JPEG, or PNG.`
          : `${label} must be PDF, JPG, JPEG, or PNG.`
      );
      return;
    }
    const nextUrl = URL.createObjectURL(next);
    // Functional merge happens in parent set() — keeps File across parallel patches.
    set({ [fileKey]: next, [previewKey]: nextUrl });
    onShowPreview?.(previewFromFile(next, label, nextUrl));
    if (typeof onPersistFile === "function") {
      Promise.resolve(onPersistFile(next)).catch((err) => {
        console.error(`[FileWithPreview] persist failed for ${label}`, err);
      });
    }
  }

  const shownName = file?.name || existingName || (url ? "Uploaded document" : "");
  const formatHint =
    hint ||
    (imageOnly ? "JPG, JPEG, or PNG" : "PDF, JPG, JPEG, or PNG");

  return (
    <div>
      <Labeled label={label}>
        <div className="flex items-center gap-2">
          <input
            className={`${inputCls} min-w-0`}
            type="file"
            accept={accept || (imageOnly ? UPLOAD_ACCEPT_IMAGES : UPLOAD_ACCEPT_DOCS)}
            onChange={(e) => {
              onFile(e.target.files?.[0] || null);
              e.target.value = "";
            }}
          />
          <PreviewIconButton
            disabled={!hasFile}
            title={hasFile ? `Preview ${label}` : `No ${label} uploaded yet`}
            onClick={() => showPreview()}
          />
          <ClearUploadButton
            disabled={!hasFile}
            title={hasFile ? `Clear ${label}` : `No ${label} to clear`}
            onClick={clearUpload}
          />
        </div>
      </Labeled>
      {shownName ? (
        <span className="mt-1 block text-[11px] text-slate-500 truncate" title={shownName}>
          {file?.name ? shownName : `Saved: ${shownName}`}
        </span>
      ) : (
        <span className="mt-1 block text-[11px] text-slate-400">No file uploaded · {formatHint}</span>
      )}
    </div>
  );
}

/**
 * Responsive to the form panel width (container queries), not the viewport.
 * Narrow panel (wide PDF preview) → 1 col; wider form → 2 cols.
 */
const bankGrid = "grid grid-cols-1 gap-3 @md:grid-cols-2";

function bankCategoryEnabled(ownership, categoryValue) {
  const o = String(ownership || "").toUpperCase();
  if (o === "OWN" || o === "OWNER") return false;
  if (o === "DCO") return categoryValue === "CONTRACT";
  // Attached (and unset): Owner, Contract, Sub Vendor all available
  return true;
}

function BankDetailsSection({ value, set, onShowPreview, ownership = "" }) {
  const [ifscMsg, setIfscMsg] = useState("");
  const [ifscBusy, setIfscBusy] = useState(false);
  const [ifscFailed, setIfscFailed] = useState(false);
  const [ifscManual, setIfscManual] = useState(false);
  const ownershipCode = String(ownership || "").toUpperCase();
  const bankLockedOwned = ownershipCode === "OWN" || ownershipCode === "OWNER";
  const bankDco = ownershipCode === "DCO";
  const category = value.passbook_category || "";
  const ifscVerified = Boolean(value.ifsc_verified);
  const bankFieldsEditable = ifscManual || ifscFailed;

  async function verifyIfsc() {
    const code = String(value.account_ifsc || "")
      .trim()
      .toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) {
      setIfscMsg("Enter a valid 11-character IFSC first");
      return;
    }
    setIfscBusy(true);
    setIfscMsg("");
    setIfscFailed(false);
    try {
      const { data } = await api.get(`/ifsc/${code}`);
      const bank = data.BANK || data.bank || data.bank_name || "";
      const branch = data.BRANCH || data.branch || "";
      const city = data.CITY || data.city || "";
      set({
        account_ifsc: code,
        account_bank_name: bank,
        account_branch: branch,
        account_city: city,
        ifsc_verified: true,
      });
      setIfscManual(false);
      setIfscFailed(false);
      setIfscMsg([bank, branch, city].filter(Boolean).join(" · ") || "IFSC verified");
    } catch (e) {
      set({ ifsc_verified: false });
      setIfscFailed(true);
      setIfscManual(true);
      setIfscMsg(
        e?.response?.data?.error ||
          e.message ||
          "IFSC verification failed — enter Bank name, Branch and City manually below."
      );
    } finally {
      setIfscBusy(false);
    }
  }

  function onCategoryChange(next) {
    if (bankLockedOwned) return;
    if (next && !bankCategoryEnabled(ownership, next)) return;
    if (bankDco && next !== "CONTRACT" && next !== "") return;
    const patch = { passbook_category: next };
    if (next === "OWNER") {
      patch.account_holder_name = value.owner_name || "";
    }
    set(patch);
  }

  const sharedBankFields = (
    <>
      <Labeled label="Account number">
        <input
          className={`${inputCls} font-mono`}
          value={value.account_number || ""}
          onChange={(e) => set({ account_number: e.target.value.replace(/\s/g, "") })}
          placeholder="Account number"
          inputMode="numeric"
        />
      </Labeled>
      <div className="@md:col-span-2">
        <Labeled label="IFSC">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              className={`${inputCls} font-mono uppercase flex-1`}
              value={value.account_ifsc || ""}
              onChange={(e) => {
                setIfscMsg("");
                setIfscFailed(false);
                set({
                  account_ifsc: e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 11),
                  ifsc_verified: false,
                  account_bank_name: "",
                  account_branch: "",
                  account_city: "",
                });
              }}
              placeholder="e.g. HDFC0001234"
              maxLength={11}
            />
            <button
              type="button"
              onClick={verifyIfsc}
              disabled={ifscBusy}
              className="px-4 py-2 rounded-lg bg-btt-navy text-white text-sm font-semibold whitespace-nowrap disabled:opacity-60"
            >
              {ifscBusy ? "Verifying…" : "Verify IFSC"}
            </button>
          </div>
        </Labeled>
        {ifscMsg ? (
          <p className={`mt-1 text-xs ${ifscFailed ? "text-red-700" : "text-slate-600"}`}>{ifscMsg}</p>
        ) : null}
        {!ifscVerified ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {!bankFieldsEditable ? (
              <button
                type="button"
                className="text-xs font-semibold text-btt-navy underline"
                onClick={() => {
                  setIfscManual(true);
                  setIfscMsg("Enter Bank name, Branch and City manually.");
                }}
              >
                Enter bank details manually
              </button>
            ) : (
              <p className="text-xs text-slate-600">
                Manual entry enabled — fill Bank name, Branch and City below (or retry Verify IFSC).
              </p>
            )}
          </div>
        ) : null}
      </div>
      <Labeled
        label="Bank name"
        hint={
          ifscVerified
            ? "Filled from IFSC"
            : bankFieldsEditable
              ? "Enter manually"
              : "Verify IFSC to fill, or enter manually"
        }
      >
        <input
          className={bankFieldsEditable && !ifscVerified ? inputCls : readonlyCls}
          value={value.account_bank_name || ""}
          readOnly={!bankFieldsEditable || ifscVerified}
          disabled={!bankFieldsEditable || ifscVerified}
          placeholder={bankFieldsEditable ? "Bank name" : "—"}
          onChange={(e) => {
            if (!bankFieldsEditable || ifscVerified) return;
            set({ account_bank_name: e.target.value, ifsc_verified: false });
          }}
        />
      </Labeled>
      <Labeled label="Branch" hint={bankFieldsEditable && !ifscVerified ? "Enter manually" : undefined}>
        <input
          className={bankFieldsEditable && !ifscVerified ? inputCls : readonlyCls}
          value={value.account_branch || ""}
          readOnly={!bankFieldsEditable || ifscVerified}
          disabled={!bankFieldsEditable || ifscVerified}
          placeholder={bankFieldsEditable ? "Branch" : "—"}
          onChange={(e) => {
            if (!bankFieldsEditable || ifscVerified) return;
            set({ account_branch: e.target.value, ifsc_verified: false });
          }}
        />
      </Labeled>
      <Labeled label="City" hint={bankFieldsEditable && !ifscVerified ? "Enter manually" : undefined}>
        <input
          className={bankFieldsEditable && !ifscVerified ? inputCls : readonlyCls}
          value={value.account_city || ""}
          readOnly={!bankFieldsEditable || ifscVerified}
          disabled={!bankFieldsEditable || ifscVerified}
          placeholder={bankFieldsEditable ? "City" : "—"}
          onChange={(e) => {
            if (!bankFieldsEditable || ifscVerified) return;
            set({ account_city: e.target.value, ifsc_verified: false });
          }}
        />
      </Labeled>
    </>
  );

  const panNumberField = (
    <Labeled label="PAN number">
      <input
        className={`${inputCls} font-mono uppercase`}
        value={value.pan_number || ""}
        onChange={(e) =>
          set({
            pan_number: e.target.value
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, "")
              .slice(0, 10),
          })
        }
        placeholder="PAN"
        maxLength={10}
      />
    </Labeled>
  );

  return (
    <div
      className={
        bankLockedOwned
          ? "rounded-xl border border-slate-200 bg-slate-100/80 p-4 opacity-70"
          : undefined
      }
      aria-disabled={bankLockedOwned || undefined}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
        <div className="text-sm font-bold text-btt-navy">Bank Details</div>
        <span className="text-xs font-medium text-slate-500">
          {bankLockedOwned ? "Not applicable (Owned)" : "Optional"}
        </span>
      </div>
      <p className="text-xs text-slate-500 mb-3">
        {bankLockedOwned
          ? "Bank details are disabled when Ownership is Owned."
          : bankDco
            ? "For DCO, only Contract/Agreement Holder can be selected."
            : "Not required to save the vehicle. Select a passbook category only if you want to add bank details now."}
      </p>
      <fieldset disabled={bankLockedOwned} className="min-w-0 border-0 p-0 m-0">
      <div className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <div className={labelCls}>Passbook category</div>
          {category && !bankLockedOwned && !bankDco ? (
            <button
              type="button"
              className="text-xs font-semibold text-btt-navy underline"
              onClick={() => onCategoryChange("")}
            >
              Clear / skip
            </button>
          ) : null}
        </div>
        <div
          className="grid grid-cols-1 @md:grid-cols-3 gap-2"
          role="radiogroup"
          aria-label="Passbook category"
        >
          {PASSBOOK_CATEGORY_OPTIONS.map((o) => {
            const selected = category === o.value;
            const enabled = !bankLockedOwned && bankCategoryEnabled(ownership, o.value);
            return (
              <label
                key={o.value}
                className={`flex items-center gap-2 border rounded-lg px-3 py-2 text-sm ${
                  enabled ? "cursor-pointer" : "cursor-not-allowed opacity-50 bg-slate-100"
                } ${
                  selected && enabled
                    ? "border-btt-navy bg-slate-50 font-semibold"
                    : "border-slate-200 bg-white"
                }`}
              >
                <input
                  type="radio"
                  name="passbook-category"
                  value={o.value}
                  checked={selected}
                  disabled={!enabled}
                  onChange={() => onCategoryChange(o.value)}
                />
                {o.label}
              </label>
            );
          })}
        </div>
      </div>

          {category === "OWNER" ? (
        <div className={bankGrid}>
          <Labeled label="Name in passbook" hint="Filled from vehicle owner name">
            <input
              className={`${inputCls} bg-slate-100 text-slate-600`}
              value={value.account_holder_name || value.owner_name || ""}
              readOnly
              disabled
            />
          </Labeled>
          <FileWithPreview
            label="PAN document"
            fileKey="pan_file"
            previewKey="pan_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
          />
          {panNumberField}
          <FileWithPreview
            label="Passbook document"
            fileKey="passbook_file"
            previewKey="passbook_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
          />
          {sharedBankFields}
        </div>
      ) : null}

      {category === "CONTRACT" ? (
        <div className={bankGrid}>
          <Labeled label="Name in passbook">
            <input
              className={inputCls}
              value={value.account_holder_name || ""}
              onChange={(e) => set({ account_holder_name: e.target.value })}
              placeholder="Name as in passbook"
            />
          </Labeled>
          <FileWithPreview
            label="PAN document"
            fileKey="pan_file"
            previewKey="pan_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
          />
          {panNumberField}
          <FileWithPreview
            label="Passbook document"
            fileKey="passbook_file"
            previewKey="passbook_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
          />
          <FileWithPreview
            label="Agreement document"
            fileKey="agreement_file"
            previewKey="agreement_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
          />
          <FileWithPreview
            label="2nd party Aadhaar document"
            fileKey="party_aadhaar_file"
            previewKey="party_aadhaar_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
          />
          <Labeled label="2nd party Aadhaar number">
            <input
              className={`${inputCls} font-mono`}
              value={value.party_aadhaar_number || ""}
              onChange={(e) => set({ party_aadhaar_number: digitsOnly(e.target.value, 12) })}
              inputMode="numeric"
              maxLength={12}
              placeholder="12 digits"
            />
          </Labeled>
          {sharedBankFields}
        </div>
      ) : null}

      {category === "SUB_VENDOR" ? (
        <div className={bankGrid}>
          <Labeled label="Select Sub Vendor">
            <select
              className={inputCls}
              value={value.sub_vendor_code || ""}
              onChange={(e) => set({ sub_vendor_code: e.target.value })}
            >
              <option value="">Select</option>
              {SUB_VENDOR_SELECT_OPTIONS.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </Labeled>
        </div>
      ) : null}
      </fieldset>
    </div>
  );
}

/**
 * Fleet vehicle information fields.
 * Order: vehicle sections (ownership → vehicle → additional → compliance), then
 * Order: vehicle info → compliance docs → ownership → driver → bank.
 * Driver uses “Same as Owner?”. Bank Details uses passbook category radios.
 */
export default function VehicleInfoFields({
  value,
  onChange,
  vehicleTypes = [],
  gpsVendors = [],
  showVehicleType = true,
  showStatus = true,
  showExpirySection = true,
  showComplianceDocs = true,
  dense = false,
  onShowPreview,
  /** Site SLA max vehicle age in years (from client.sla_max_age_years). */
  slaMaxAgeYears = null,
  /** Admin edit: (spec, file) => Promise — upload driver file to vehicle_documents. */
  onPersistDriverDoc = null,
}) {
  // Always merge against latest React state so File uploads are not wiped by
  // concurrent effect patches (registered_date / ownership / defaults).
  const set = (patch) => applyFormPatch(onChange, patch, value);

  function persistDriverSpec(docType) {
    if (typeof onPersistDriverDoc !== "function") return null;
    const spec = DRIVER_DOC_UPLOAD_SPECS.find((s) => s.docType === docType);
    if (!spec) return null;
    return (file) => onPersistDriverDoc(spec, file);
  }
  // Panel-width responsive (not viewport):
  // - wide form / small PDF preview → 2–3 columns (horizontal)
  // - narrow form / large PDF preview → 1 column (vertical, full width)
  const grid = dense
    ? "grid grid-cols-1 gap-3 @sm:grid-cols-2 @xl:grid-cols-3"
    : "grid grid-cols-1 gap-3 @md:grid-cols-2 @2xl:grid-cols-3";
  const gpsOn = value.gps_installed === true || value.gps_installed === 1 || value.gps_installed === "1";
  const ownership = value.ownership || "";
  const companyOwned = isCompanyOwnedOwnership(ownership);
  const sameAsOwner = Boolean(value.driver_same_as_owner);
  const minExpiry = minExpiryISODate();
  const regDate = value.registered_date || "";
  const fcUploadRequired = fitnessUploadRequired(regDate);
  const pucUploadRequired = isPucUploadRequired(regDate);
  const lifetimeTax = Boolean(value.lifetime_tax);
  const slaYears = effectiveSlaYears(slaMaxAgeYears);
  const slaBreachMsg = registeredDateSlaMessage(
    regDate,
    slaMaxAgeYears,
    value.manufacture_year
  );

  useEffect(() => {
    const today = todayISO();
    const patch = {};
    if (value.registration_date !== today) patch.registration_date = today;
    if (!value.ac_type) patch.ac_type = "AC";
    if (Object.keys(patch).length) set(patch);
    // Bank details are optional — do not force a passbook category.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Keep FC/PUC auto-expiry in sync when Registered Date changes (RC-as-proof windows). */
  useEffect(() => {
    if (!regDate) return;
    applyFormPatch(
      onChange,
      (prev) => {
        const base = prev && typeof prev === "object" ? prev : value;
        const patch = { ...base };
        let changed = false;
        if (!fitnessUploadRequired(regDate)) {
          const nextExp = addYearsMinusOneDay(regDate, 2);
          if (patch.fitness_expiry !== nextExp || patch.fc_file) {
            patch.fitness_expiry = nextExp;
            patch.fc_file = null;
            patch.fc_preview_url = "";
            changed = true;
          }
        }
        if (!isPucUploadRequired(regDate)) {
          const nextExp = addYearsMinusOneDay(regDate, 1);
          if (patch.puc_expiry !== nextExp || patch.puc_file) {
            patch.puc_expiry = nextExp;
            patch.puc_file = null;
            patch.puc_preview_url = "";
            changed = true;
          }
        }
        return changed ? patch : base;
      },
      value
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regDate]);

  function onVehicleTypeChange(rawId) {
    const patch = { vehicle_type_id: rawId };
    if (rawId) {
      const t = vehicleTypes.find((x) => String(x.id) === String(rawId));
      const pax = t?.passenger_count != null ? Number(t.passenger_count) : null;
      if (pax != null && Number.isFinite(pax) && pax >= 1) {
        patch.seating_capacity = String(pax);
      }
    }
    set(patch);
  }

  function applyOwnerNameSideEffects(name, patch) {
    if (sameAsOwner) patch.driver_name = name;
    if ((value.passbook_category || "") === "OWNER") {
      patch.account_holder_name = name;
    }
  }

  function onOwnershipChange(next) {
    const patch = { ownership: next };
    const code = String(next || "").toUpperCase();
    if (code === "OWN" || code === "OWNER") {
      patch.owner_name = BTT_OWNER_NAME;
      applyOwnerNameSideEffects(BTT_OWNER_NAME, patch);
      // Owned: company vehicle — no personal owner phone / Aadhaar
      patch.owner_phone = "";
      patch.owner_aadhaar_number = "";
      patch.owner_aadhaar_file = null;
      patch.owner_aadhaar_preview_url = "";
      // Owned: bank details not used — clear category so UI stays empty while greyed out
      patch.passbook_category = "";
    } else if (code === "DCO") {
      patch.owner_name = BTT_OWNER_NAME;
      applyOwnerNameSideEffects(BTT_OWNER_NAME, patch);
      // DCO: company vehicle — no personal owner phone / Aadhaar
      patch.owner_phone = "";
      patch.owner_aadhaar_number = "";
      patch.owner_aadhaar_file = null;
      patch.owner_aadhaar_preview_url = "";
      // DCO: only Contract/Agreement Holder — select by default
      patch.passbook_category = "CONTRACT";
    } else if (code === "ATTACHED") {
      const cleared =
        !value.owner_name || value.owner_name === BTT_OWNER_NAME ? "" : value.owner_name;
      patch.owner_name = cleared;
      applyOwnerNameSideEffects(cleared, patch);
      // Attached: all categories enabled; keep current if still valid, else clear
      const cat = value.passbook_category || "";
      if (cat && !["OWNER", "CONTRACT", "SUB_VENDOR"].includes(cat)) {
        patch.passbook_category = "";
      }
    }
    set(patch);
  }

  /** Keep bank passbook category aligned with ownership rules. */
  useEffect(() => {
    const code = String(ownership || "").toUpperCase();
    if (code === "DCO" && value.passbook_category !== "CONTRACT") {
      set({ passbook_category: "CONTRACT" });
    } else if ((code === "OWN" || code === "OWNER") && value.passbook_category) {
      set({ passbook_category: "" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownership]);

  function onOwnerNameChange(name) {
    if (companyOwned) return;
    const patch = { owner_name: name };
    applyOwnerNameSideEffects(name, patch);
    set(patch);
  }

  function onOwnerPhoneChange(phone) {
    const p = digits10(phone);
    const patch = { owner_phone: p };
    if (sameAsOwner) patch.driver_phone = p;
    set(patch);
  }

  function onSameAsOwnerChange(checked) {
    const patch = { driver_same_as_owner: checked };
    if (checked) {
      patch.driver_name = value.owner_name || "";
      patch.driver_phone = value.owner_phone || "";
      patch.driver_aadhaar_number = "";
      patch.driver_aadhaar_file = null;
      patch.driver_aadhaar_preview_url = "";
    }
    set(patch);
  }

  function onGpsChange(raw) {
    const patch = { gps_installed: raw };
    if (raw !== "1") {
      patch.gps_imei = "";
      patch.gps_vendor = "";
      patch.gps_vendor_id = "";
    }
    set(patch);
  }

  function onGpsVendorChange(rawId) {
    if (!rawId) {
      set({ gps_vendor_id: "", gps_vendor: "" });
      return;
    }
    const v = gpsVendors.find((x) => String(x.id) === String(rawId));
    set({
      gps_vendor_id: rawId,
      gps_vendor: v?.name || "",
    });
  }

  return (
    <div className="@container space-y-4 min-w-0 w-full">
      <div>
        <div className="text-sm font-bold text-btt-navy mb-2">Vehicle information</div>
        <div className={grid}>
          <Labeled
            label="Registered date *"
            hint={
              slaBreachMsg
                ? undefined
                : `Vehicle age must be younger than ${slaYears} year${
                    slaYears === 1 ? "" : "s"
                  } for this site (hard max 25).`
            }
          >
            <input
              className={`${inputCls}${slaBreachMsg ? " border-orange-400 ring-1 ring-orange-200" : ""}`}
              type="date"
              value={value.registered_date || ""}
              onChange={(e) => {
                const d = e.target.value;
                const y = d ? Number(d.slice(0, 4)) : "";
                set({ registered_date: d, manufacture_year: y ? String(y) : "" });
              }}
              required
            />
            {slaBreachMsg ? (
              <span className="mt-1 block text-[11px] font-semibold text-orange-800">
                {slaBreachMsg}
              </span>
            ) : null}
          </Labeled>

          {showVehicleType ? (
            <Labeled label="Vehicle type">
              <select
                className={inputCls}
                value={value.vehicle_type_id || ""}
                onChange={(e) => onVehicleTypeChange(e.target.value)}
              >
                <option value="">Select type</option>
                {vehicleTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {typeLabel(t)}
                  </option>
                ))}
              </select>
            </Labeled>
          ) : null}

          <Labeled label="Fuel type">
            <select
              className={inputCls}
              value={value.fuel_type || ""}
              onChange={(e) => set({ fuel_type: e.target.value })}
            >
              <option value="">Select</option>
              {FUEL_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Labeled>

          <Labeled label="Chassis number">
            <input
              className={`${inputCls} font-mono uppercase`}
              value={value.chassis_number || ""}
              onChange={(e) =>
                set({
                  chassis_number: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                })
              }
              placeholder="From RC preview"
            />
          </Labeled>

          <Labeled label="Engine number">
            <input
              className={`${inputCls} font-mono uppercase`}
              value={value.engine_number || ""}
              onChange={(e) =>
                set({
                  engine_number: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                })
              }
              placeholder="From RC preview"
            />
          </Labeled>
        </div>
      </div>

      <div>
        <div className="text-sm font-bold text-btt-navy mb-2">Additional vehicle details</div>
        <div className={grid}>
          <Labeled label="No. of passengers">
            <select
              className={inputCls}
              value={value.seating_capacity || ""}
              onChange={(e) => set({ seating_capacity: e.target.value })}
            >
              <option value="">Select</option>
              {SEATING_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label="Induction date" hint="Set to today and locked">
            <input
              className={`${inputCls} bg-slate-100 text-slate-600`}
              type="date"
              value={value.registration_date || todayISO()}
              readOnly
              disabled
            />
          </Labeled>
          <Labeled label="AC / Non-AC">
            <select
              className={inputCls}
              value={value.ac_type || "AC"}
              onChange={(e) => set({ ac_type: e.target.value })}
            >
              {AC_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label="Attach date">
            <input
              className={inputCls}
              type="date"
              value={value.attach_date || ""}
              onChange={(e) => set({ attach_date: e.target.value })}
            />
          </Labeled>
          <Labeled label="GPS">
            <select className={inputCls} value={gpsOn ? "1" : "0"} onChange={(e) => onGpsChange(e.target.value)}>
              {GPS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label="GPS IMEI no">
            <input
              className={`${inputCls} font-mono`}
              value={value.gps_imei || ""}
              onChange={(e) => set({ gps_imei: e.target.value })}
              disabled={!gpsOn}
            />
          </Labeled>
          <Labeled label="GPS type / vendor">
            <select
              className={inputCls}
              value={value.gps_vendor_id || ""}
              onChange={(e) => onGpsVendorChange(e.target.value)}
              disabled={!gpsOn}
            >
              <option value="">Select GPS type</option>
              {gpsVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Labeled>
          {showStatus ? (
            <Labeled label="Status (active)">
              <select
                className={inputCls}
                value={value.is_active === false || value.is_active === 0 || value.is_active === "0" ? "0" : "1"}
                onChange={(e) => set({ is_active: e.target.value === "1" })}
              >
                <option value="1">Active (A)</option>
                <option value="0">Inactive</option>
              </select>
            </Labeled>
          ) : null}
        </div>
      </div>

      {showComplianceDocs || showExpirySection ? (
        <div>
          <div className="text-sm font-bold text-btt-navy mb-2">Vehicle compliance documents</div>
          {showComplianceDocs ? (
            <p className="text-xs text-slate-500 mb-2">
              PDF, JPG, JPEG, or PNG. Preview (eye) is enabled only after a file is present. Within the
              first year / two years from Registered Date, the RC Book is accepted as PUC / FC proof.
            </p>
          ) : (
            <p className="text-xs text-slate-500 mb-2">
              Expiry dates for compliance. Document files are managed in the Uploaded documents section
              above.
            </p>
          )}
          <div className={grid}>
            {showComplianceDocs ? (
              <FileWithPreview
                label="Insurance document"
                fileKey="insurance_file"
                previewKey="insurance_preview_url"
                value={value}
                set={set}
                onShowPreview={onShowPreview}
              />
            ) : null}
            {showExpirySection ? (
              <Labeled label="Insurance expiry date">
                <input
                  className={inputCls}
                  type="date"
                  min={minExpiry}
                  value={value.insurance_expiry || ""}
                  onChange={(e) => set({ insurance_expiry: e.target.value })}
                />
              </Labeled>
            ) : null}

            {showComplianceDocs ? (
              fcUploadRequired ? (
                <FileWithPreview
                  label="FC document"
                  fileKey="fc_file"
                  previewKey="fc_preview_url"
                  value={value}
                  set={set}
                  onShowPreview={onShowPreview}
                />
              ) : (
                <div className="text-xs text-slate-600 self-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  {regDate
                    ? `RC Book is accepted as FC proof until ${addYearsMinusOneDay(regDate, 2)} (Registered Date + 2 years − 1 day). Separate FC upload not required.`
                    : "Set Registered Date to apply RC-as-FC proof rules."}
                </div>
              )
            ) : null}
            {showExpirySection ? (
              <Labeled
                label="FC expiry date"
                hint={
                  !fcUploadRequired && regDate
                    ? `Auto from RC: Registered Date + 2 years − 1 day`
                    : undefined
                }
              >
                <input
                  className={!fcUploadRequired ? readonlyCls : inputCls}
                  type="date"
                  min={fcUploadRequired ? minExpiry : undefined}
                  value={value.fitness_expiry || ""}
                  readOnly={!fcUploadRequired}
                  disabled={!fcUploadRequired}
                  onChange={(e) => {
                    if (fcUploadRequired) set({ fitness_expiry: e.target.value });
                  }}
                />
              </Labeled>
            ) : null}

            {showComplianceDocs ? (
              pucUploadRequired ? (
                <FileWithPreview
                  label="PUC document"
                  fileKey="puc_file"
                  previewKey="puc_preview_url"
                  value={value}
                  set={set}
                  onShowPreview={onShowPreview}
                />
              ) : (
                <div className="text-xs text-slate-600 self-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  {regDate
                    ? `RC Book is accepted as PUC proof until ${addYearsMinusOneDay(regDate, 1)} (Registered Date + 1 year − 1 day). Separate PUC upload not required.`
                    : "Set Registered Date to apply RC-as-PUC proof rules."}
                </div>
              )
            ) : null}
            {showExpirySection ? (
              <Labeled
                label="PUC expiry date"
                hint={
                  !pucUploadRequired && regDate
                    ? `Auto from RC: Registered Date + 1 year − 1 day`
                    : undefined
                }
              >
                <input
                  className={!pucUploadRequired ? readonlyCls : inputCls}
                  type="date"
                  min={pucUploadRequired ? minExpiry : undefined}
                  value={value.puc_expiry || ""}
                  readOnly={!pucUploadRequired}
                  disabled={!pucUploadRequired}
                  onChange={(e) => {
                    if (pucUploadRequired) set({ puc_expiry: e.target.value });
                  }}
                />
              </Labeled>
            ) : null}

            {showComplianceDocs ? (
              <FileWithPreview
                label="Tax document"
                fileKey="tax_file"
                previewKey="tax_preview_url"
                value={value}
                set={set}
                onShowPreview={onShowPreview}
              />
            ) : null}
            {showExpirySection ? (
              <div>
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer mb-2">
                  <input
                    type="checkbox"
                    className="rounded border-slate-300"
                    checked={lifetimeTax}
                    onChange={(e) => {
                      const on = e.target.checked;
                      set({
                        lifetime_tax: on,
                        tax_expiry: on ? LIFETIME_TAX_EXPIRY : "",
                      });
                    }}
                  />
                  Lifetime Tax
                </label>
                <Labeled label="Tax expiry date">
                  <input
                    className={lifetimeTax ? readonlyCls : inputCls}
                    type="date"
                    min={lifetimeTax ? undefined : minExpiry}
                    value={value.tax_expiry || ""}
                    readOnly={lifetimeTax}
                    disabled={lifetimeTax}
                    onChange={(e) => {
                      if (!lifetimeTax) set({ tax_expiry: e.target.value });
                    }}
                  />
                </Labeled>
              </div>
            ) : null}

            {showComplianceDocs ? (
              <FileWithPreview
                label="Permit document"
                fileKey="permit_file"
                previewKey="permit_preview_url"
                value={value}
                set={set}
                onShowPreview={onShowPreview}
              />
            ) : null}
            {showExpirySection ? (
              <Labeled label="Permit expiry date">
                <input
                  className={inputCls}
                  type="date"
                  min={minExpiry}
                  value={value.permit_expiry || ""}
                  onChange={(e) => set({ permit_expiry: e.target.value })}
                />
              </Labeled>
            ) : null}

            {showComplianceDocs ? (
              <FileWithPreview
                label="Vehicle photo"
                fileKey="vehicle_photo_file"
                previewKey="vehicle_photo_preview_url"
                value={value}
                set={set}
                onShowPreview={onShowPreview}
                hint="PDF, JPG, JPEG, or PNG"
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Ownership after vehicle compliance documents (SM add-vehicle order). */}
      <div>
        <div className="text-sm font-bold text-btt-navy mb-2">Ownership</div>
        <div className={grid}>
          <Labeled label="Ownership *">
            <select
              className={inputCls}
              value={ownership}
              onChange={(e) => onOwnershipChange(e.target.value)}
              required
            >
              <option value="">Select ownership</option>
              {OWNERSHIP_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Labeled>

          <Labeled
            label="Owner name *"
            hint={
              companyOwned
                ? "Filled automatically for Owned / DCO"
                : ownership === "ATTACHED"
                  ? "Enter attached owner name"
                  : undefined
            }
          >
            <input
              className={`${inputCls}${companyOwned ? " bg-slate-100 text-slate-600" : ""}`}
              value={value.owner_name || ""}
              onChange={(e) => onOwnerNameChange(e.target.value)}
              placeholder={companyOwned ? BTT_OWNER_NAME : "Owner full name"}
              readOnly={companyOwned}
              disabled={companyOwned}
              required
            />
          </Labeled>
          {!companyOwned ? (
            <>
              <Labeled label="Owner contact number *">
                <PhoneInput
                  value={value.owner_phone || ""}
                  onChange={onOwnerPhoneChange}
                  className={inputCls}
                  required
                />
              </Labeled>
              <FileWithPreview
                label="Owner Aadhaar document"
                fileKey="owner_aadhaar_file"
                previewKey="owner_aadhaar_preview_url"
                value={value}
                set={set}
                onShowPreview={onShowPreview}
              />
              <Labeled label="Owner Aadhaar number">
                <input
                  className={`${inputCls} font-mono`}
                  value={value.owner_aadhaar_number || ""}
                  onChange={(e) => set({ owner_aadhaar_number: digitsOnly(e.target.value, 12) })}
                  inputMode="numeric"
                  maxLength={12}
                  placeholder="12 digits"
                />
              </Labeled>
            </>
          ) : (
            <p className="@md:col-span-2 text-xs text-slate-500">
              Owner contact and Aadhaar are not required for Owned / DCO (company name).
            </p>
          )}
        </div>
      </div>

      {/* Driver details after ownership */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="text-sm font-bold text-btt-navy">Driver information</div>
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              className="rounded border-slate-300"
              checked={sameAsOwner}
              onChange={(e) => onSameAsOwnerChange(e.target.checked)}
            />
            Same as Owner?
          </label>
        </div>
        <div className={grid}>
          <Labeled label="Driver name *">
            <input
              className={inputCls}
              value={value.driver_name || ""}
              onChange={(e) => set({ driver_name: e.target.value })}
              placeholder="Driver full name"
              readOnly={sameAsOwner}
              required
            />
          </Labeled>
          <Labeled label="Driver contact number *">
            <PhoneInput
              value={value.driver_phone || ""}
              onChange={(v) => set({ driver_phone: v })}
              className={inputCls}
              disabled={sameAsOwner}
              required
            />
          </Labeled>
          <FileWithPreview
            label="Driving licence (DL) document"
            fileKey="driver_license_file"
            previewKey="driver_license_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
            existingName={value.driver_license_saved_name || ""}
            onPersistFile={persistDriverSpec("DL")}
          />
          <Labeled label="DL expiry date">
            <input
              className={inputCls}
              type="date"
              min={minExpiry}
              value={value.driver_license_expiry || ""}
              onChange={(e) => set({ driver_license_expiry: e.target.value })}
            />
          </Labeled>
          <Labeled label="DL number">
            <input
              className={`${inputCls} font-mono uppercase`}
              value={value.driver_license_number || ""}
              onChange={(e) => set({ driver_license_number: dlNumberOnly(e.target.value) })}
              placeholder="Letters and numbers only"
            />
          </Labeled>
          <Labeled label="Emergency contact">
            <PhoneInput
              value={value.driver_emergency_phone || ""}
              onChange={(v) => set({ driver_emergency_phone: v })}
              className={inputCls}
            />
          </Labeled>
          <Labeled label="Blood group">
            <select
              className={inputCls}
              value={value.driver_blood_group || ""}
              onChange={(e) => set({ driver_blood_group: e.target.value })}
            >
              <option value="">Select</option>
              {BLOOD_GROUP_OPTIONS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                </option>
              ))}
            </select>
          </Labeled>
          <FileWithPreview
            label="Police verification certificate"
            fileKey="driver_police_file"
            previewKey="driver_police_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
            existingName={value.driver_police_saved_name || ""}
            onPersistFile={persistDriverSpec("POLICE")}
          />
          <Labeled label="Police verification expiry date">
            <input
              className={inputCls}
              type="date"
              min={minExpiry}
              value={value.driver_police_verification_expiry || ""}
              onChange={(e) => set({ driver_police_verification_expiry: e.target.value })}
            />
          </Labeled>
          <FileWithPreview
            label="Driver display picture"
            fileKey="driver_photo_file"
            previewKey="driver_photo_preview_url"
            value={value}
            set={set}
            onShowPreview={onShowPreview}
            existingName={value.driver_photo_saved_name || ""}
            savedNameKey="driver_photo_saved_name"
            onPersistFile={persistDriverSpec("DPHOTO")}
            hint="JPG, PNG, or PDF"
          />
          {!sameAsOwner ? (
            <>
              <FileWithPreview
                label="Driver Aadhaar document"
                fileKey="driver_aadhaar_file"
                previewKey="driver_aadhaar_preview_url"
                value={value}
                set={set}
                onShowPreview={onShowPreview}
                existingName={value.driver_aadhaar_saved_name || ""}
                onPersistFile={persistDriverSpec("DAADHAAR")}
              />
              <Labeled label="Driver Aadhaar number">
                <input
                  className={`${inputCls} font-mono`}
                  value={value.driver_aadhaar_number || ""}
                  onChange={(e) => set({ driver_aadhaar_number: digitsOnly(e.target.value, 12) })}
                  inputMode="numeric"
                  maxLength={12}
                  placeholder="12 digits"
                />
              </Labeled>
            </>
          ) : null}
        </div>
      </div>

      <BankDetailsSection
        value={value}
        set={set}
        onShowPreview={onShowPreview}
        ownership={ownership}
      />

      <Labeled label="Notes (optional)">
        <input
          className={inputCls}
          value={value.notes || ""}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="Notes"
        />
      </Labeled>
    </div>
  );
}
