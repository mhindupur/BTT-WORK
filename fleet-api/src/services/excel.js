import XLSX from "xlsx";
import { parseHsbcWorkbook } from "./hsbcBilling.js";

export function parseSheetRows(buffer) {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (!rows.length) return { headers: [], data: [] };
  const headers = rows[0].map((h) => String(h || "").trim().toLowerCase().replace(/\s+/g, "_"));
  const data = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => c === "" || c == null)) continue;
    const obj = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = row[i];
    });
    data.push(obj);
  }
  return { headers, data };
}

function cell(obj, ...keys) {
  for (const k of keys) {
    const kk = k.toLowerCase().replace(/\s+/g, "_");
    for (const [key, val] of Object.entries(obj)) {
      if (key.toLowerCase().replace(/\s+/g, "_") === kk) return val;
    }
  }
  return undefined;
}

export function rowVehicleReg(r) {
  const raw = String(
    cell(r, "vehicle", "vehicle_number", "registration", "vehicle_registration", "reg_no", "reg") || ""
  )
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return raw || "";
}

export function rowAmount(r) {
  const v = cell(r, "amount", "filled_amount", "fuel_filled", "amount_rs", "total", "rs");
  if (v == null || v === "") return null;
  return Number(String(v).replace(/,/g, ""));
}

export function rowSerial(r) {
  const v = cell(r, "serial", "serial_number", "indent_serial");
  return v != null && v !== "" ? String(v).trim() : null;
}

/** @deprecated Prefer parseBillingWorkbook for payment uploads */
export function paymentRowMap(r) {
  return {
    vehicle_registration: rowVehicleReg(r),
    owner_name: cell(r, "owner_name", "owner", "driver_name", "name"),
    owner_mobile: String(
      cell(r, "mobile", "phone", "owner_mobile", "contact", "phone_number", "whatsapp") || ""
    ).replace(/\s/g, ""),
    trip_count: cell(r, "trip_count", "trips", "no_of_trips", "no of trips")
      ? Number(cell(r, "trip_count", "trips", "no_of_trips", "no of trips"))
      : null,
    fuel_advance_rs: cell(r, "fuel_advance", "fuel_advance_rs")
      ? Number(String(cell(r, "fuel_advance", "fuel_advance_rs")).replace(/,/g, ""))
      : null,
    other_deductions_rs: cell(r, "other_deductions", "deductions", "emi", "other")
      ? Number(String(cell(r, "other_deductions", "deductions", "emi", "other")).replace(/,/g, ""))
      : null,
    total_paid_rs: cell(r, "total_paid", "total", "net", "payable")
      ? Number(String(cell(r, "total_paid", "total", "net", "payable")).replace(/,/g, ""))
      : null,
  };
}

function normKey(h) {
  return String(h || "")
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9%]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function displayLabel(h) {
  return String(h || "")
    .replace(/\s+/g, " ")
    .trim();
}

function isVehicleHeader(label) {
  const k = normKey(label);
  return (
    k === "vehicle_no" ||
    k === "vehicle_no." ||
    k === "vehicle_number" ||
    k === "veh_reg_no" ||
    k === "vehicle" ||
    k === "vehicle_reg_no" ||
    k.includes("vehicle_no") ||
    k.includes("veh_reg")
  );
}

function isSkipHeader(label) {
  const k = normKey(label);
  if (!k) return true;
  return (
    k === "sl_no" ||
    k === "sl_no." ||
    k === "si_no" ||
    k === "si_no." ||
    k === "s_no" ||
    k === "code" ||
    k.startsWith("adhar") ||
    k.startsWith("aadhar") ||
    k.startsWith("aadhaar")
  );
}

function classifyHighlight(label) {
  const k = normKey(label);
  if (!k) return null;
  if (k.includes("remark")) return "remark";
  if (
    k.includes("net_pay") ||
    k === "net_payable" ||
    k === "net_payble" ||
    k === "net_payabale" ||
    k === "balance"
  ) {
    return "payable";
  }
  if (k.includes("advance") || k === "1st_paid" || k === "1st_paid" || k.includes("1st_paid")) {
    return "advance";
  }
  if (
    k.includes("penalt") ||
    k.includes("panalty") ||
    /(^|_)com(\d|_|$|%)/.test(k) ||
    k.includes("3_com") ||
    k.includes("com_3") ||
    k === "3_com" ||
    k.includes("tds") ||
    k.includes("gprs") ||
    k.includes("gps") ||
    /(^|_)emi$/.test(k) ||
    k === "emi" ||
    k.includes("old_fuel") ||
    k.includes("administration") ||
    k.includes("device_rent") ||
    k.includes("boyd") ||
    k.includes("bgv")
  ) {
    return "deduction";
  }
  return null;
}

function parseNumberish(val) {
  if (val == null || val === "") return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  const s = String(val).trim();
  if (!s) return null;
  const n = Number(s.replace(/,/g, "").replace(/₹/g, "").replace(/rs\.?/i, "").trim());
  return Number.isFinite(n) ? n : null;
}

function isEmptyOrZero(val) {
  if (val == null) return true;
  if (typeof val === "string" && !val.trim()) return true;
  const n = parseNumberish(val);
  if (n != null && n === 0) return true;
  if (n == null && typeof val === "string") return !val.trim();
  return false;
}

function extractByAliases(headers, values, aliases, { exactOnly = false } = {}) {
  const aliasList = aliases.map(normKey);
  // Exact key match first (in alias priority order)
  for (const a of aliasList) {
    for (let i = 0; i < headers.length; i++) {
      if (normKey(headers[i]) !== a) continue;
      const v = values[i];
      if (v != null && String(v).trim() !== "") return v;
    }
  }
  if (exactOnly) return null;
  // Prefix / contains match, still alias-priority; skip "vehicle_type"
  for (const a of aliasList) {
    for (let i = 0; i < headers.length; i++) {
      const k = normKey(headers[i]);
      if (k === "vehicle_type" || k.endsWith("_type")) continue;
      if (!(k === a || k.startsWith(a) || (a.length >= 6 && k.includes(a)))) continue;
      const v = values[i];
      if (v != null && String(v).trim() !== "") return v;
    }
  }
  return null;
}

function findHeaderRow(rows) {
  const limit = Math.min(rows.length, 8);
  for (let i = 0; i < limit; i++) {
    const row = rows[i] || [];
    for (const cellVal of row) {
      if (isVehicleHeader(cellVal)) return i;
    }
  }
  return -1;
}

function normalizeMobile(raw) {
  if (raw == null || raw === "") return "";
  let s = String(raw).trim().replace(/[\s\-()]/g, "");
  if (s.endsWith(".0") && /^\d+\.0$/.test(s)) s = s.slice(0, -2);
  // Excel may store as number
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) s = String(Math.round(n));
  }
  s = s.replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("91") && s.length > 10) s = s.slice(2);
  return s;
}

function periodFromTitle(title, sheetName) {
  const t = String(title || "").trim();
  if (!t) return sheetName || null;
  const m = t.match(/FOR THE(?:\s+MONTH)?\s+OF\s+(.+)$/i) || t.match(/\b([A-Z]{3}\s*[-–]\s*\d{2})\b/i);
  if (m) {
    const period = m[1].trim();
    return sheetName ? `${sheetName} · ${period}` : period;
  }
  return sheetName ? `${sheetName}` : t.slice(0, 120);
}

function sumTripCounts(headers, values) {
  // Prefer classic Omega qty columns when present
  const qtyAliases = ["indica", "escort", "sumo", "tt"];
  let sum = 0;
  let found = false;
  for (let i = 0; i < headers.length; i++) {
    const k = normKey(headers[i]);
    if (!qtyAliases.includes(k)) continue;
    const n = parseNumberish(values[i]);
    if (n != null && n > 0) {
      sum += n;
      found = true;
    }
  }
  if (found) return Math.round(sum);

  // Fallback: "No Of Day's" style
  for (let i = 0; i < headers.length; i++) {
    const k = normKey(headers[i]);
    if (k.includes("no_of_day") || k === "no_of_days" || k === "days") {
      const n = parseNumberish(values[i]);
      if (n != null && n > 0) return Math.round(n);
    }
  }
  return null;
}

function sumDeductions(headers, values) {
  let sum = 0;
  let found = false;
  for (let i = 0; i < headers.length; i++) {
    const label = displayLabel(headers[i]);
    if (classifyHighlight(label) !== "deduction") continue;
    const n = parseNumberish(values[i]);
    if (n != null && n !== 0) {
      sum += n;
      found = true;
    }
  }
  return found ? Math.round(sum * 100) / 100 : null;
}

/**
 * Parse client Billing_Format.xlsx (all sheets).
 * @returns {{ lines: object[], sheet_count: number, period_hint: string|null }}
 */
export function parseBillingWorkbook(buffer, opts = {}) {
  const hsbc = parseHsbcWorkbook(buffer, opts);
  if (hsbc.lines.length) return hsbc;

  const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const lines = [];
  let periodHint = null;

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
    if (!rows.length) continue;

    const headerIdx = findHeaderRow(rows);
    if (headerIdx < 0) continue;

    const title = headerIdx > 0 ? String(rows[headerIdx - 1]?.[0] || "").trim() : "";
    const headers = (rows[headerIdx] || []).map((h) => displayLabel(h));
    const sheetPeriod = periodFromTitle(title, sheetName);
    if (!periodHint && sheetPeriod) periodHint = sheetPeriod;

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const values = rows[r] || [];
      if (!values.length || values.every((c) => c === "" || c == null)) continue;

      const vehicleRaw = extractByAliases(
        headers,
        values,
        ["vehicle_no", "vehicle_number", "veh_reg_no", "vehicle_reg_no", "vehicle"],
        { exactOnly: false }
      );
      if (vehicleRaw == null) continue;
      const vehicleStr = String(vehicleRaw).trim();
      if (!vehicleStr) continue;
      const upper = vehicleStr.toUpperCase();
      if (upper === "TOTAL" || upper.startsWith("TOTAL ") || upper === "GRAND TOTAL") continue;

      const vehicle_registration = upper.replace(/[^A-Z0-9]/g, "") || upper;
      const owner_name_raw = extractByAliases(headers, values, [
        "beneficiary_name",
        "beneficiary",
        "owner_name",
        "owner",
        "name",
      ]);
      const owner_name = owner_name_raw != null ? String(owner_name_raw).trim() : null;
      const mobileRaw = extractByAliases(headers, values, [
        "mobile_no",
        "mobile_no.",
        "mobile",
        "phone",
        "contact",
        "whatsapp",
      ]);
      const owner_mobile = normalizeMobile(mobileRaw);
      const remarksRaw = extractByAliases(headers, values, ["remarks", "remark"]);
      const remarks = remarksRaw != null ? String(remarksRaw).trim() : null;
      const is_hold = !!(remarks && /\bhold\b/i.test(remarks));

      const netRaw = extractByAliases(headers, values, [
        "net_payable",
        "net_payble",
        "net_payabale",
        "net_pay",
        "net",
      ]);
      let total_paid_rs = parseNumberish(netRaw);
      if (total_paid_rs == null) {
        // NTT ITPL uses "Amount" after 1st Paid in some sheets — prefer Balance
        const bal = extractByAliases(headers, values, ["balance"]);
        total_paid_rs = parseNumberish(bal);
      }

      const advanceRaw = extractByAliases(headers, values, ["advance", "fuel_advance"]);
      const fuel_advance_rs = parseNumberish(advanceRaw);
      const other_deductions_rs = sumDeductions(headers, values);
      const trip_count = sumTripCounts(headers, values);

      /** @type {{ label: string, value: string|number, highlight: string|null }[]} */
      const line_details = [];
      const raw_row = { sheet_name: sheetName, period_label: sheetPeriod };

      for (let i = 0; i < headers.length; i++) {
        const label = headers[i];
        if (!label || isSkipHeader(label)) continue;
        const val = values[i];
        raw_row[label] = val;

        // Always keep remarks text when present (even if "HOLD …")
        const hl = classifyHighlight(label);
        if (hl === "remark") {
          if (remarks) line_details.push({ label: "Remarks", value: remarks, highlight: "remark" });
          continue;
        }

        // Hide empty / zero money & trip cells; keep non-numeric text (bank, pan, etc.)
        const num = parseNumberish(val);
        if (typeof val === "number" || num != null) {
          if (num == null || num === 0) {
            // Still show Net Payable / Balance even if zero? hide zero for cleaner UI
            continue;
          }
          line_details.push({
            label,
            value: num,
            highlight: hl,
          });
          continue;
        }

        const text = val == null ? "" : String(val).trim();
        if (!text) continue;
        // Skip identity duplicates already shown in header — still include bank fields
        const k = normKey(label);
        if (isVehicleHeader(label)) continue;
        if (k.includes("beneficiary") || k === "owner_name") continue;
        if (k.includes("mobile")) continue;
        line_details.push({ label, value: text, highlight: hl });
      }

      lines.push({
        sheet_name: sheetName,
        period_label: sheetPeriod,
        vehicle_registration,
        owner_name,
        owner_mobile: owner_mobile || null,
        trip_count,
        fuel_advance_rs: fuel_advance_rs != null && fuel_advance_rs !== 0 ? fuel_advance_rs : null,
        other_deductions_rs,
        total_paid_rs,
        remarks,
        is_hold,
        line_details,
        raw_row,
      });
    }
  }

  return { lines, sheet_count: wb.SheetNames.length, period_hint: periodHint };
}
