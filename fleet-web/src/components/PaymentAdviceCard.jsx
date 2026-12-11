import logo from "../assets/nuclick-logo.png";

function formatValue(label, value) {
  if (value == null || value === "") return "—";
  if (typeof value === "number") {
    const moneyish =
      /rate|amount|paid|payable|payble|payabale|gross|tds|com|penalt|gprs|gps|fuel|advance|emi|balance|toll|rent|charge|boyd|bgv|incentive|package|est/i.test(
        String(label || "")
      );
    if (moneyish) {
      return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    }
    return value.toLocaleString("en-IN");
  }
  const n = Number(String(value).replace(/,/g, ""));
  if (Number.isFinite(n) && String(value).trim() !== "") {
    return formatValue(label, n);
  }
  return String(value);
}

function isAmountLabel(label) {
  return /amount|rate|total|toll|package|gross|adhoc|oncall|on call/i.test(String(label || ""));
}

export function splitPaymentDetails(details = []) {
  const tripCounts = [];
  const amounts = [];
  const deductions = [];
  const advances = [];
  const payable = [];
  const remarks = [];
  const bank = [];
  const pills = [];

  for (const d of details) {
    const label = String(d.label || "");
    const hl = d.highlight;
    if (/^code$/i.test(label.trim())) {
      pills.push(`Code ${d.value}`);
      continue;
    }
    if (/pan\s*status/i.test(label)) {
      pills.push(`PAN ${d.value}`);
      continue;
    }
    if (hl === "deduction") deductions.push(d);
    else if (hl === "advance") advances.push(d);
    else if (hl === "payable") payable.push(d);
    else if (hl === "remark") remarks.push(d);
    else if (/pan|ifsc|branch|a\/c|ac_no|bank name|^bank$/i.test(label)) bank.push(d);
    else if (isAmountLabel(label) || (typeof d.value === "number" && /amount/i.test(label))) amounts.push(d);
    else tripCounts.push(d);
  }
  return { tripCounts, amounts, deductions, advances, payable, remarks, bank, pills };
}

function DetailRows({ rows, tone = "default" }) {
  if (!rows.length) return null;
  const wrap =
    tone === "deduction"
      ? "border-red-200 bg-red-50"
      : tone === "advance"
        ? "border-orange-200 bg-orange-50"
        : tone === "usage"
          ? "border-sky-200 bg-[#E7F2FA]"
          : "border-slate-200 bg-white";
  const text =
    tone === "deduction" ? "text-red-800" : tone === "advance" ? "text-orange-900" : "text-slate-800";
  const muted =
    tone === "deduction" ? "text-red-700/80" : tone === "advance" ? "text-orange-800/80" : "text-slate-500";

  return (
    <div className={`rounded-xl border overflow-hidden ${wrap}`}>
      {rows.map((d, i) => (
        <div
          key={`${d.label}-${i}`}
          className={`flex justify-between gap-3 px-3 py-2.5 text-sm ${i ? "border-t border-slate-200/70" : ""}`}
        >
          <span className={`font-semibold ${muted}`}>{d.label}</span>
          <span className={`font-bold text-right ${text}`}>{formatValue(d.label, d.value)}</span>
        </div>
      ))}
    </div>
  );
}

function SectionTitle({ children }) {
  return (
    <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-btt-blue">{children}</div>
  );
}

/**
 * NUCLICK payment advice card — same layout as the approved HSBC sample.
 */
export default function PaymentAdviceCard({
  data,
  showBrand = true,
  viewedNote = "",
  children = null,
}) {
  const sections = splitPaymentDetails(data?.line_details || []);
  const netPayable = (() => {
    if (data?.net_payable != null && data.net_payable !== "") return Number(data.net_payable);
    if (data?.total_paid_rs != null && data.total_paid_rs !== "") return Number(data.total_paid_rs);
    const fromDetails = (data?.line_details || []).find((d) => /net\s*pay/i.test(String(d.label || "")));
    return fromDetails ? Number(fromDetails.value) : null;
  })();

  const company = data?.sheet_name || data?.company_name || "";
  const period = data?.period_label || "";

  return (
    <div className="max-w-[420px] mx-auto w-full">
      {showBrand && (
        <div className="flex items-center gap-3 mb-4">
          <img src={logo} alt="NUCLICK" className="h-10 w-auto object-contain" />
          <div>
            <div className="text-lg font-extrabold tracking-wide text-btt-navy">NUCLICK</div>
            <div className="text-xs font-semibold text-slate-500">Payment advice</div>
          </div>
        </div>
      )}

      {data?.is_hold && (
        <div className="mb-3 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2.5 text-sm font-bold text-orange-900">
          On hold — payment link shared for review. Contact your site incharge if needed.
        </div>
      )}

      <div className="rounded-2xl border border-sky-100 bg-white shadow-brand overflow-hidden">
        {company ? (
          <div className="bg-btt-navy px-4 py-3 border-b border-white/10">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300">
              Company / Site
            </div>
            <div className="mt-0.5 text-lg sm:text-xl font-extrabold tracking-wide text-white">{company}</div>
          </div>
        ) : null}

        <div className="bg-btt-hero text-white px-4 py-4">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-85">Payment advice</div>
          <div className="mt-1 font-mono text-2xl font-extrabold tracking-wide">
            {data?.vehicle_registration || "—"}
          </div>
          <div className="mt-1 text-sm font-semibold">{data?.owner_name || "—"}</div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
            {period ? (
              <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-1">{period}</span>
            ) : null}
            {data?.owner_mobile ? (
              <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-1">
                Mobile {data.owner_mobile}
              </span>
            ) : null}
            {sections.pills.map((p) => (
              <span key={p} className="rounded-full border border-white/25 bg-white/15 px-2.5 py-1">
                {p}
              </span>
            ))}
          </div>
        </div>

        <div className="px-4 py-4 space-y-4">
          {sections.remarks.length > 0 && (
            <div>
              <SectionTitle>Remarks</SectionTitle>
              <DetailRows rows={sections.remarks} tone="deduction" />
            </div>
          )}

          {sections.tripCounts.length > 0 && (
            <div>
              <SectionTitle>Usage — trip counts</SectionTitle>
              <DetailRows rows={sections.tripCounts} tone="usage" />
            </div>
          )}

          {sections.amounts.length > 0 && (
            <div>
              <SectionTitle>Usage — amounts</SectionTitle>
              <DetailRows rows={sections.amounts} tone="usage" />
            </div>
          )}

          {sections.deductions.length > 0 && (
            <div>
              <SectionTitle>Deductions</SectionTitle>
              <DetailRows rows={sections.deductions} tone="deduction" />
            </div>
          )}

          {sections.advances.length > 0 && (
            <div>
              <SectionTitle>Advances / paid</SectionTitle>
              <DetailRows rows={sections.advances} tone="advance" />
            </div>
          )}

          <div className="rounded-xl border border-emerald-200 bg-btt-mist px-3.5 py-3.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-btt-greenDark">
              Net Payable
            </div>
            <div className="mt-1 text-3xl font-extrabold text-btt-navy tracking-tight">
              {netPayable != null && !Number.isNaN(netPayable)
                ? `₹${netPayable.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                : "—"}
            </div>
            {sections.payable
              .filter((d) => !/net\s*pay/i.test(String(d.label || "")))
              .map((d, i) => (
                <div key={`pay-${i}`} className="mt-2 flex justify-between text-sm font-bold text-btt-blueDark">
                  <span>{d.label}</span>
                  <span>{formatValue(d.label, d.value)}</span>
                </div>
              ))}
          </div>

          {sections.bank.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
              <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-btt-blue">
                Bank details
              </div>
              {sections.bank.map((d, i) => (
                <div key={`bank-${i}`} className="flex justify-between gap-3 py-1 text-sm">
                  <span className="font-semibold text-slate-500">{d.label}</span>
                  <span className="font-bold text-right">{String(d.value)}</span>
                </div>
              ))}
            </div>
          )}

          {viewedNote ? (
            <p className="text-sm font-bold text-btt-greenDark bg-btt-mist border border-emerald-200 rounded-xl px-3 py-2.5">
              {viewedNote}
            </p>
          ) : null}

          {children}
        </div>
      </div>
    </div>
  );
}
