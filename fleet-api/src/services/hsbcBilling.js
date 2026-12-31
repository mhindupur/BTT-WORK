import XLSX from "xlsx";

function norm(h) {
  return String(h || "")
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9%]+/g, "");
}

function labelOf(h) {
  return String(h || "").replace(/\s+/g, " ").trim();
}

function num(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const n = Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function normalizeMobile(raw) {
  if (raw == null || raw === "") return "";
  let s = String(raw).trim().replace(/[\s\-()]/g, "");
  if (s.endsWith(".0") && /^\d+\.0$/.test(s)) s = s.slice(0, -2);
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) s = String(Math.round(n));
  }
  s = s.replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("91") && s.length > 10) s = s.slice(2);
  return s;
}

function slabKey(h) {
  return String(h || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function rateFromHeader(h) {
  const m = String(h || "").match(/-(\d+(?:\.\d+)?)\s*$/);
  return m ? Number(m[1]) : null;
}

function isMobileHeader(h) {
  const k = norm(h);
  return (
    k === "mobileno" ||
    k === "mobilenumber" ||
    k === "mobile" ||
    k === "phone" ||
    k === "phoneno" ||
    k === "contact" ||
    k === "contactno" ||
    k === "whatsapp" ||
    k === "ownermobile"
  );
}

function bankField(h) {
  const k = norm(h);
  if (k === "panno" || k === "pan" || k === "pannumber") return "pan_no";
  if (k === "ifsccode" || k === "ifsc") return "ifsc";
  if (k === "branch") return "branch";
  if (k === "acno" || k === "accountno" || k === "accountnumber" || k === "acnumber") return "account_no";
  if (k === "beneficiaryname" || k === "beneficiary") return "beneficiary_name";
  if (k === "bankname" || k === "bank") return "bank_name";
  if (k === "panstatus") return "pan_status";
  return null;
}

function findHeaderRow(rows) {
  const limit = Math.min(rows.length, 8);
  for (let i = 0; i < limit; i++) {
    const row = rows[i] || [];
    if (row.some((c) => norm(c).includes("vehicleno") || norm(c) === "vehiclenumber")) return i;
  }
  return -1;
}

function sheetRows(wb, name) {
  const sheet = wb.Sheets[name];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
}

export function readRateCardFromWorkbook(wb) {
  const name = wb.SheetNames.find((n) => /rate\s*card/i.test(n));
  if (!name) return [];
  const rows = sheetRows(wb, name);
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const keys = (rows[i] || []).map(norm);
    if (keys.includes("triptype") && keys.some((k) => k.includes("rate"))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) return [];
  const headers = rows[headerIdx] || [];
  const slabIdx = headers.findIndex((h) => norm(h) === "slab");
  const typeIdx = headers.findIndex((h) => norm(h) === "triptype");
  const rateIdx = headers.findIndex((h) => norm(h).includes("rate"));
  const out = [];
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const slab = labelOf(slabIdx >= 0 ? row[slabIdx] : "");
    const tripType = labelOf(typeIdx >= 0 ? row[typeIdx] : "");
    const rate = num(rateIdx >= 0 ? row[rateIdx] : null);
    if (!slab && !tripType) continue;
    if (rate == null) continue;
    out.push({ slab: slab || tripType, trip_type: tripType || slab, rate });
  }
  return out;
}

export function readSiteNamesFromWorkbook(wb) {
  const name = wb.SheetNames.find((n) => /site\s*name/i.test(n));
  if (!name) return [];
  const rows = sheetRows(wb, name);
  let headerIdx = 0;
  let nameIdx = 1;
  for (let i = 0; i < Math.min(rows.length, 4); i++) {
    const idx = (rows[i] || []).findIndex((h) => /company\s*name|site\s*name/i.test(String(h || "")));
    if (idx >= 0) {
      headerIdx = i;
      nameIdx = idx;
      break;
    }
  }
  const out = [];
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const n = labelOf(rows[r]?.[nameIdx]);
    if (n) out.push(n);
  }
  return out;
}

function rateLookup(rateRows) {
  const map = new Map();
  for (const r of rateRows || []) {
    if (r.slab) map.set(slabKey(r.slab), r);
    if (r.trip_type) map.set(slabKey(r.trip_type), r);
  }
  return map;
}

function isTripHeader(h, rates) {
  const label = labelOf(h);
  if (!label) return false;
  const k = norm(label);
  if (
    k.includes("amount") ||
    k === "toll" ||
    k === "adhoc" ||
    k.includes("deduction") ||
    k === "gross" ||
    k.includes("netpay") ||
    k === "balance" ||
    k.includes("paid")
  ) {
    return false;
  }
  if (rates.has(slabKey(label))) return true;
  return rateFromHeader(label) != null && /\d/.test(label);
}

function isBeforeGrossHeader(h) {
  const k = norm(h);
  if (!k || k === "gross" || k === "amount") return false;
  if (k.includes("netpay") || k === "balance") return false;
  return true;
}

function money2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function amountsMatch(a, b) {
  if (a == null || b == null || !Number.isFinite(Number(a)) || !Number.isFinite(Number(b))) return false;
  return Math.abs(money2(a) - money2(b)) < 0.015;
}

/** Excel column BE is index 56. Prefer the AMOUNT header when present. */
const AMOUNT_COLUMN_BE = 56;

function findAmountIndex(headers) {
  const byHeader = headers.findIndex((h) => norm(h) === "amount");
  if (byHeader >= 0) return byHeader;
  return AMOUNT_COLUMN_BE;
}

function colLetter(index) {
  let n = Number(index) + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || "BE";
}

/**
 * Parse HSBC-style billing workbook.
 * Trip amounts are slab rate × trip count. Excel AMOUNT (column BE) is compared
 * with that trip sum plus Toll and Adhoc. A mismatch holds the vehicle line.
 */
export function parseHsbcWorkbook(buffer, { siteName = "", storedRates = [] } = {}) {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const fileRates = readRateCardFromWorkbook(wb);
  const rates = rateLookup(fileRates.length ? fileRates : storedRates);
  const siteNames = readSiteNamesFromWorkbook(wb);
  const lines = [];
  let periodHint = null;

  for (const sheetName of wb.SheetNames) {
    if (/rate\s*card/i.test(sheetName) || /site\s*name/i.test(sheetName)) continue;
    const rows = sheetRows(wb, sheetName);
    if (!rows.length) continue;
    const headerIdx = findHeaderRow(rows);
    if (headerIdx < 0) continue;

    const groupRow = headerIdx > 0 ? rows[headerIdx - 1] || [] : [];
    const headers = (rows[headerIdx] || []).map(labelOf);
    const titleBits = (rows[Math.max(0, headerIdx - 1)] || []).map(labelOf).filter(Boolean);
    const title = titleBits.find((t) => /billing|month|nov|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|dec/i.test(t)) || "";
    const periodMatch = title.match(/MONTH OF\s+(.+)$/i);
    const period = periodMatch ? periodMatch[1].trim() : null;
    if (!periodHint && period) periodHint = period;

    const vehicleIdx = headers.findIndex((h) => norm(h).includes("vehicleno") || norm(h) === "vehiclenumber");
    const codeIdx = headers.findIndex((h) => norm(h) === "code");
    const amountIdx = findAmountIndex(headers);
    const tollIdx = headers.findIndex((h) => norm(h) === "toll");
    const adhocIdx = headers.findIndex((h) => norm(h) === "adhoc");
    const grossIdx = headers.findIndex((h) => norm(h) === "gross");
    const netIdx = headers.findIndex((h) => norm(h).includes("netpay"));
    const mobileIdx = headers.findIndex(isMobileHeader);

    let beforeStart = -1;
    let afterStart = -1;
    for (let i = 0; i < Math.max(groupRow.length, headers.length); i++) {
      const g = norm(groupRow[i]);
      if (g.includes("deductionsbeforegross") && beforeStart < 0) beforeStart = i;
      if (g.includes("deductionsaftergross") && afterStart < 0) afterStart = i;
    }
    if (beforeStart < 0 && amountIdx >= 0 && grossIdx > amountIdx) beforeStart = amountIdx + 1;
    if (afterStart < 0 && grossIdx >= 0) afterStart = grossIdx + 1;

    const looksHsbc =
      vehicleIdx >= 0 &&
      (beforeStart >= 0 || afterStart >= 0 || rates.size > 0) &&
      headers.some((h) => isTripHeader(h, rates));
    if (!looksHsbc) continue;

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const values = rows[r] || [];
      const vehicleRaw = values[vehicleIdx];
      const vehicleStr = String(vehicleRaw || "").trim();
      if (!vehicleStr) continue;
      const upper = vehicleStr.toUpperCase();
      if (upper.includes("TOTAL")) continue;
      const vehicle_registration = upper.replace(/[^A-Z0-9]/g, "") || upper;

      const trips = [];
      let tripSum = 0;
      let tripCount = 0;
      for (let i = 0; i < headers.length; i++) {
        if (!isTripHeader(headers[i], rates)) continue;
        const tripsN = num(values[i]);
        if (tripsN == null || tripsN === 0) continue;
        const hit = rates.get(slabKey(headers[i]));
        const rate = hit?.rate ?? rateFromHeader(headers[i]);
        if (rate == null) continue;
        const amount = Math.round(tripsN * rate * 100) / 100;
        trips.push({
          trip_type: headers[i],
          trip_type_name: hit?.trip_type || headers[i],
          trips: tripsN,
          rate,
          amount,
        });
        tripSum += amount;
        tripCount += tripsN;
      }

      const toll = tollIdx >= 0 ? num(values[tollIdx]) || 0 : 0;
      const adhoc = adhocIdx >= 0 ? num(values[adhocIdx]) || 0 : 0;
      const calculatedAmount = money2(tripSum + toll + adhoc);
      const sheetAmount = num(values[amountIdx]);
      const amountMatched = amountsMatch(calculatedAmount, sheetAmount);
      const amount = sheetAmount != null ? sheetAmount : calculatedAmount;
      const amountDifference =
        sheetAmount == null ? null : money2(calculatedAmount - sheetAmount);
      const holdRemark = amountMatched
        ? null
        : sheetAmount == null
          ? `HOLD: Excel AMOUNT column ${colLetter(amountIdx)} is missing. Calculated amount ₹${calculatedAmount}.`
          : `HOLD: Calculated amount ₹${calculatedAmount} does not match Excel AMOUNT ₹${sheetAmount} (difference ₹${amountDifference}).`;

      const deductionsBefore = [];
      if (beforeStart >= 0) {
        const end = grossIdx > beforeStart ? grossIdx : headers.length;
        for (let i = beforeStart; i < end; i++) {
          if (!isBeforeGrossHeader(headers[i])) continue;
          const v = num(values[i]);
          if (v == null || v === 0) continue;
          deductionsBefore.push({ label: headers[i], value: v });
        }
      }

      let gross = grossIdx >= 0 ? num(values[grossIdx]) : null;
      if (gross == null) {
        const beforeSum = deductionsBefore.reduce((s, d) => s + Number(d.value || 0), 0);
        gross = Math.ceil(amount - beforeSum);
      }

      const deductionsAfter = [];
      if (afterStart >= 0) {
        const end = netIdx > afterStart ? netIdx : headers.length;
        for (let i = afterStart; i < end; i++) {
          const k = norm(headers[i]);
          if (!k || k.includes("netpay") || k === "balance" || k.includes("1stpaid")) continue;
          if (bankField(headers[i]) || isMobileHeader(headers[i])) continue;
          const v = num(values[i]);
          if (v == null || v === 0) continue;
          deductionsAfter.push({ label: headers[i], value: v });
        }
      }

      let net = netIdx >= 0 ? num(values[netIdx]) : null;
      if (net == null) {
        const afterSum = deductionsAfter.reduce((s, d) => s + Number(d.value || 0), 0);
        net = Math.round((gross - afterSum) * 100) / 100;
      }

      const bank = [];
      let owner_name = null;
      for (let i = 0; i < headers.length; i++) {
        const field = bankField(headers[i]);
        if (!field) continue;
        const text = values[i] == null ? "" : String(values[i]).trim();
        if (!text) continue;
        bank.push({ key: field, label: headers[i], value: text });
        if (field === "beneficiary_name") owner_name = text;
      }

      const owner_mobile = normalizeMobile(mobileIdx >= 0 ? values[mobileIdx] : "");
      const code = codeIdx >= 0 && values[codeIdx] !== "" ? String(values[codeIdx]).trim() : null;

      const advice = {
        format: "hsbc_v1",
        site_name: siteName || sheetName,
        period_label: period,
        code,
        trips,
        toll: toll || null,
        adhoc: adhoc || null,
        amount,
        amount_check: {
          column: colLetter(amountIdx),
          trip_sum: money2(tripSum),
          toll: money2(toll),
          adhoc: money2(adhoc),
          calculated_amount: calculatedAmount,
          sheet_amount: sheetAmount,
          difference: amountDifference,
          matched: amountMatched,
        },
        deductions_before: deductionsBefore,
        gross,
        deductions_after: deductionsAfter,
        net_payable: net,
        bank,
        mobile: owner_mobile || null,
      };

      lines.push({
        sheet_name: siteName || sheetName,
        period_label: period,
        vehicle_registration,
        owner_name,
        owner_mobile: owner_mobile || null,
        trip_count: tripCount || null,
        fuel_advance_rs: null,
        other_deductions_rs: [...deductionsBefore, ...deductionsAfter].reduce(
          (s, d) => s + Number(d.value || 0),
          0
        ),
        total_paid_rs: net,
        remarks: holdRemark,
        is_hold: !amountMatched,
        line_details: advice,
        raw_row: { sheet_name: sheetName, period_label: period, advice },
      });
    }
  }

  return {
    lines,
    sheet_count: wb.SheetNames.length,
    period_hint: periodHint,
    rate_card: fileRates,
    site_names: siteNames,
    format: lines.length ? "hsbc_v1" : null,
  };
}
