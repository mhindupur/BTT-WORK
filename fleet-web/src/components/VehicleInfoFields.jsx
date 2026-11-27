import { useEffect, useState } from "react";
import api from "../api";
import PhoneInput from "./PhoneInput";
import {
  AC_TYPE_OPTIONS,
  BLOOD_GROUP_OPTIONS,
  FUEL_TYPE_OPTIONS,
  GPS_OPTIONS,
  OWNERSHIP_OPTIONS,
  SEATING_OPTIONS,
  accountSectionTitle,
  isDriverOwnerMode,
  showsPartyContact,
} from "../constants/vehicleFields";
import { minExpiryISODate } from "../utils/dateRules";
import { digits10 } from "../utils/phone";

const inputCls = "w-full border rounded-lg px-3 py-2 bg-white";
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

function AccountFields({ value, set, title }) {
  const [ifscMsg, setIfscMsg] = useState("");
  const [ifscBusy, setIfscBusy] = useState(false);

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
    try {
      const { data } = await api.get(`/ifsc/${code}`);
      set({
        account_ifsc: code,
        account_bank_name: data.BANK || data.bank || data.bank_name || value.account_bank_name || "",
        account_holder_name: value.account_holder_name || "",
      });
      const branch = data.BRANCH || data.branch || "";
      const city = data.CITY || data.city || "";
      setIfscMsg(
        [data.BANK || data.bank, branch, city].filter(Boolean).join(" · ") || "IFSC verified"
      );
    } catch (e) {
      setIfscMsg(e?.response?.data?.error || e.message || "IFSC verification failed");
    } finally {
      setIfscBusy(false);
    }
  }

  return (
    <div>
      <div className="text-sm font-bold text-btt-navy mb-2">{title}</div>
      <div className="grid md:grid-cols-2 gap-3">
        <div className="md:col-span-2">
          <Labeled label="IFSC code *">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                className={`${inputCls} font-mono uppercase flex-1`}
                value={value.account_ifsc || ""}
                onChange={(e) => {
                  setIfscMsg("");
                  set({
                    account_ifsc: e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 11),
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
          {ifscMsg ? <p className="mt-1 text-xs text-slate-600">{ifscMsg}</p> : null}
        </div>
        <Labeled label="Bank name">
          <input
            className={inputCls}
            value={value.account_bank_name || ""}
            onChange={(e) => set({ account_bank_name: e.target.value })}
            placeholder="Filled after IFSC verify"
          />
        </Labeled>
        <Labeled label="Account holder name">
          <input
            className={inputCls}
            value={value.account_holder_name || ""}
            onChange={(e) => set({ account_holder_name: e.target.value })}
            placeholder="Name as in bank account"
          />
        </Labeled>
        <Labeled label="Account number">
          <input
            className={`${inputCls} font-mono`}
            value={value.account_number || ""}
            onChange={(e) => set({ account_number: e.target.value.replace(/\s/g, "") })}
            placeholder="Account number"
            inputMode="numeric"
          />
        </Labeled>
      </div>
    </div>
  );
}

/**
 * Fleet vehicle information fields.
 * Order: Registered date → Ownership → Owner → Type → Fuel → Chassis → Engine → Driver → …
 */
export default function VehicleInfoFields({
  value,
  onChange,
  vehicleTypes = [],
  gpsVendors = [],
  showVehicleType = true,
  showStatus = true,
  showExpirySection = true,
  dense = false,
}) {
  const set = (patch) => onChange({ ...value, ...patch });
  const grid = dense ? "grid sm:grid-cols-2 gap-3" : "grid md:grid-cols-3 gap-3";
  const gpsOn = value.gps_installed === true || value.gps_installed === 1 || value.gps_installed === "1";
  const ownership = value.ownership || "";
  const ownershipMeta = OWNERSHIP_OPTIONS.find((o) => o.value === ownership);
  const isDriverOwner = isDriverOwnerMode(ownership);
  const showOwner = Boolean(ownership);
  const showSeparateDriver = Boolean(ownership);
  const showParty = showsPartyContact(ownership);
  const showAccount = Boolean(ownership);
  const minExpiry = minExpiryISODate();

  useEffect(() => {
    const today = todayISO();
    if (value.registration_date !== today) {
      set({ registration_date: today });
    }
    if (!value.ac_type) {
      set({ ac_type: "AC" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  function onOwnershipChange(next) {
    const patch = { ownership: next };
    if (next === "DRIVER_OWNER") {
      patch.driver_name = value.owner_name || "";
      patch.driver_phone = value.owner_phone || "";
    }
    set(patch);
  }

  function onOwnerNameChange(name) {
    const patch = { owner_name: name };
    if (isDriverOwner) patch.driver_name = name;
    set(patch);
  }

  function onOwnerPhoneChange(phone) {
    const p = digits10(phone);
    const patch = { owner_phone: p };
    if (isDriverOwner) patch.driver_phone = p;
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

  function onDlFile(file) {
    if (!file) {
      set({ driver_license_file: null, driver_license_preview_url: "" });
      return;
    }
    const url = URL.createObjectURL(file);
    set({ driver_license_file: file, driver_license_preview_url: url });
  }

  return (
    <div className="space-y-4 min-w-0">
      {/* Primary vehicle block — required order */}
      <div>
        <div className="text-sm font-bold text-btt-navy mb-2">Vehicle information</div>
        <div className={grid}>
          <Labeled label="Registered date">
            <input
              className={inputCls}
              type="date"
              value={value.registered_date || ""}
              onChange={(e) => {
                const d = e.target.value;
                const y = d ? Number(d.slice(0, 4)) : "";
                set({ registered_date: d, manufacture_year: y ? String(y) : "" });
              }}
            />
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
              onChange={(e) => set({ chassis_number: e.target.value.toUpperCase() })}
              placeholder="From RC preview"
            />
          </Labeled>

          <Labeled label="Engine number">
            <input
              className={`${inputCls} font-mono uppercase`}
              value={value.engine_number || ""}
              onChange={(e) => set({ engine_number: e.target.value.toUpperCase() })}
              placeholder="From RC preview"
            />
          </Labeled>

          <div className="md:col-span-3">
            <div className={labelCls}>Ownership *</div>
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
            {ownershipMeta?.help ? (
              <p className="mt-1 text-[11px] text-slate-500">{ownershipMeta.help}</p>
            ) : null}
          </div>

          {showOwner ? (
            <>
              <Labeled label="Owner name *">
                <input
                  className={inputCls}
                  value={value.owner_name || ""}
                  onChange={(e) => onOwnerNameChange(e.target.value)}
                  placeholder="Owner full name"
                  required
                />
              </Labeled>
              <Labeled label="Owner contact number *">
                <PhoneInput
                  value={value.owner_phone || ""}
                  onChange={onOwnerPhoneChange}
                  className={inputCls}
                  required
                />
              </Labeled>
            </>
          ) : null}
        </div>
      </div>

      {/* Driver information */}
      {showSeparateDriver ? (
        <div>
          <div className="text-sm font-bold text-btt-navy mb-2">Driver information</div>
          {isDriverOwner ? (
            <p className="text-xs text-slate-500 mb-2">
              Driver/Owner selected — name and contact are copied from owner details.
            </p>
          ) : null}
          <div className={grid}>
            <Labeled label="Driver name *">
              <input
                className={inputCls}
                value={value.driver_name || ""}
                onChange={(e) => set({ driver_name: e.target.value })}
                placeholder="Driver full name"
                readOnly={isDriverOwner}
                required
              />
            </Labeled>
            <Labeled label="Driver contact number *">
              <PhoneInput
                value={value.driver_phone || ""}
                onChange={(v) => set({ driver_phone: v })}
                className={inputCls}
                disabled={isDriverOwner}
                required
              />
            </Labeled>
            <Labeled label="Driving license (file)">
              <input
                className={inputCls}
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => onDlFile(e.target.files?.[0] || null)}
              />
            </Labeled>
            <Labeled label="DL number">
              <input
                className={`${inputCls} font-mono uppercase`}
                value={value.driver_license_number || ""}
                onChange={(e) =>
                  set({ driver_license_number: e.target.value.toUpperCase().replace(/\s/g, "") })
                }
                placeholder="DL number"
              />
            </Labeled>
            <Labeled label="DL expiry">
              <input
                className={inputCls}
                type="date"
                min={minExpiry}
                value={value.driver_license_expiry || ""}
                onChange={(e) => set({ driver_license_expiry: e.target.value })}
              />
            </Labeled>
            <Labeled label="Emergency contact number">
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
          </div>
        </div>
      ) : null}

      {showParty ? (
        <div>
          <div className="text-sm font-bold text-btt-navy mb-2">
            {ownership === "DCO" ? "DCO contact" : "Attached party contact"}
          </div>
          <div className={grid}>
            <Labeled label="Party full name">
              <input
                className={inputCls}
                value={value.sub_vendor || ""}
                onChange={(e) => set({ sub_vendor: e.target.value })}
                placeholder="Name"
              />
            </Labeled>
            <Labeled label="Party mobile">
              <PhoneInput
                value={value.sub_vendor_phone || ""}
                onChange={(v) => set({ sub_vendor_phone: v })}
                className={inputCls}
              />
            </Labeled>
          </div>
        </div>
      ) : null}

      {showAccount ? (
        <AccountFields value={value} set={set} title={accountSectionTitle(ownership)} />
      ) : null}

      {/* Secondary vehicle details */}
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

      {showExpirySection ? (
        <div>
          <div className="text-sm font-bold text-btt-navy mb-2">Certificate & permit expiry</div>
          <p className="text-xs text-slate-500 mb-2">Expiry dates must be after today.</p>
          <div className={grid}>
            {[
              ["insurance_expiry", "Insurance expiry"],
              ["fitness_expiry", "Fitness certificate expiry"],
              ["puc_expiry", "Pollution certificate expiry"],
              ["form_49_expiry", "49 expiry"],
              ["tax_expiry", "Tax expiry"],
              ["permit_expiry", "Permit expiry"],
            ].map(([key, label]) => (
              <Labeled key={key} label={label}>
                <input
                  className={inputCls}
                  type="date"
                  min={minExpiry}
                  value={value[key] || ""}
                  onChange={(e) => set({ [key]: e.target.value })}
                />
              </Labeled>
            ))}
          </div>
        </div>
      ) : null}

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
