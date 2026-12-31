import logo from "../assets/nuclick-logo.png";

function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? "—");
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function hsbcAdvice(details) {
  if (details && !Array.isArray(details) && details.format === "hsbc_v1") return details;
  return null;
}

function DeductRows({ rows }) {
  if (!rows?.length) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 overflow-hidden">
      {rows.map((d, i) => (
        <div
          key={`${d.label}-${i}`}
          className={`flex justify-between gap-3 px-3 py-2.5 text-sm ${i ? "border-t border-black/5" : ""}`}
        >
          <span className="font-semibold text-red-800">{d.label}</span>
          <span className="font-bold text-right text-red-800">{money(d.value)}</span>
        </div>
      ))}
    </div>
  );
}

function formatValue(label, value) {
  if (value == null || value === "") return "—";
  const moneyish =
    /rate|amount|paid|payable|payble|payabale|gross|tds|com|penalt|gprs|gps|fuel|advance|emi|balance|toll|rent|charge|boyd|bgv|incentive|package|est/i.test(
      String(label || "")
    );
  if (/mobile|phone|contact|whatsapp|a\/c|account|pan|ifsc/i.test(String(label || ""))) {
    return String(value).replace(/\.0$/, "");
  }
  if (typeof value === "number") return moneyish ? money(value) : value.toLocaleString("en-IN");
  const n = Number(String(value).replace(/,/g, ""));
  if (moneyish && Number.isFinite(n)) return money(n);
  return String(value);
}

function isAmountRow(label) {
  return /amount|total amount|^amount$|toll|package/i.test(String(label || ""));
}

export function groupAdviceRows(details = []) {
  const tripCounts = [];
  const amounts = [];
  const deductions = [];
  const advances = [];
  const payable = [];
  const remarks = [];
  const bank = [];
  const pills = [];

  for (const d of details) {
    if (!d || d.value == null || d.value === "") continue;
    if (typeof d.value === "number" && d.value === 0) continue;
    const label = String(d.label || "");
    if (/mobile|phone|whatsapp/i.test(label)) continue;
    if (/^vehicle\s*(no|number)?\.?$/i.test(label.trim()) || /^veh\s*reg/i.test(label.trim())) continue;
    if (/^code$/i.test(label.trim())) {
      pills.push(`Code ${d.value}`);
      continue;
    }
    if (/pan\s*status/i.test(label)) {
      pills.push(String(d.value).toUpperCase().startsWith("PAN") ? String(d.value) : `PAN ${d.value}`);
      continue;
    }
    if (d.highlight === "remark" || /^remarks?$/i.test(label)) remarks.push(d);
    else if (d.highlight === "deduction") deductions.push(d);
    else if (d.highlight === "advance") advances.push(d);
    else if (d.highlight === "payable") payable.push(d);
    else if (/pan|ifsc|branch|a\/c|account|bank/i.test(label)) bank.push(d);
    else if (isAmountRow(label)) amounts.push(d);
    else tripCounts.push(d);
  }
  return { tripCounts, amounts, deductions, advances, payable, remarks, bank, pills };
}

function Rows({ rows, tone }) {
  if (!rows.length) return null;
  const box =
    tone === "deduct"
      ? "bg-red-50 border-red-200"
      : tone === "advance"
        ? "bg-orange-50 border-orange-200"
        : "bg-[#E7F2FA] border-[#cfe3f3]";
  const keyCls = tone === "deduct" ? "text-red-800" : tone === "advance" ? "text-orange-900" : "text-slate-500";
  const valCls = tone === "deduct" ? "text-red-800" : tone === "advance" ? "text-orange-900" : "text-slate-800";
  return (
    <div className={`rounded-xl border overflow-hidden ${box}`}>
      {rows.map((d, i) => (
        <div
          key={`${d.label}-${i}`}
          className={`flex justify-between gap-3 px-3 py-2.5 text-sm ${i ? "border-t border-black/5" : ""}`}
        >
          <span className={`font-semibold ${keyCls}`}>{d.label}</span>
          <span className={`font-bold text-right ${valCls}`}>{formatValue(d.label, d.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Title({ children }) {
  return (
    <div className="mt-3.5 mb-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#00529B] first:mt-0">
      {children}
    </div>
  );
}

function HsbcAdviceCard({ data, advice, viewedNote, children }) {
  const bank = advice.bank || [];
  return (
    <div className="max-w-[420px] w-full mx-auto">
      <div className="flex items-center mb-4">
        <img src={logo} alt="NUCLICK" className="h-11 w-auto object-contain" />
      </div>
      <div className="bg-white border border-[#dbe7f0] rounded-[18px] overflow-hidden shadow-brand">
        <div className="bg-[#0B4F8C] text-white px-[18px] py-3 border-b border-white/10">
          <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#86efac]">
            Company / Site
          </div>
          <div className="mt-0.5 text-xl font-extrabold tracking-[0.02em]">
            {advice.site_name || data?.sheet_name || "—"}
          </div>
        </div>
        <div className="text-white px-[18px] py-[18px] bg-[linear-gradient(135deg,#0B4F8C_0%,#00529B_55%,#1E8B38_100%)]">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] opacity-85">Payment advice</div>
          <div className="mt-1.5 text-[26px] font-extrabold tracking-[0.04em] font-mono">
            {data?.vehicle_registration || "—"}
          </div>
          <div className="mt-1.5 text-[15px] font-bold">{data?.owner_name || "—"}</div>
          <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-semibold">
            {advice.period_label || data?.period_label ? (
              <span className="rounded-full border border-white/20 bg-white/15 px-2.5 py-1">
                {advice.period_label || data.period_label}
              </span>
            ) : null}
            {advice.code ? (
              <span className="rounded-full border border-white/20 bg-white/15 px-2.5 py-1">
                Code {advice.code}
              </span>
            ) : null}
            {bank.find((b) => b.key === "pan_status") ? (
              <span className="rounded-full border border-white/20 bg-white/15 px-2.5 py-1">
                {bank.find((b) => b.key === "pan_status").value}
              </span>
            ) : null}
            {advice.mobile || data?.owner_mobile ? (
              <span className="rounded-full border border-white/20 bg-white/15 px-2.5 py-1">
                Mobile {advice.mobile || data.owner_mobile}
              </span>
            ) : null}
          </div>
        </div>
        <div className="px-[18px] pt-4 pb-[18px]">
          {advice.trips?.length || Number(advice.toll) || Number(advice.adhoc) ? (
            <>
              <Title>Trip details</Title>
              <div className="rounded-xl border border-[#cfe3f3] bg-[#E7F2FA] overflow-hidden">
                <div className="grid grid-cols-[1.4fr_0.6fr_0.7fr_0.9fr] gap-1 px-3 py-2 text-[11px] font-bold text-slate-500">
                  <span>Trip type</span>
                  <span className="text-right">Trips</span>
                  <span className="text-right">Rate</span>
                  <span className="text-right">Amount</span>
                </div>
                {advice.trips.map((t) => (
                  <div
                    key={t.trip_type}
                    className="grid grid-cols-[1.4fr_0.6fr_0.7fr_0.9fr] gap-1 px-3 py-2 text-sm border-t border-black/5"
                  >
                    <span className="font-semibold text-slate-700">{t.trip_type}</span>
                    <span className="text-right font-bold">{t.trips}</span>
                    <span className="text-right">{money(t.rate)}</span>
                    <span className="text-right font-bold">{money(t.amount)}</span>
                  </div>
                ))}
                {Number(advice.toll) ? (
                  <div className="grid grid-cols-[1.4fr_0.6fr_0.7fr_0.9fr] gap-1 px-3 py-2 text-sm border-t border-black/5">
                    <span className="font-semibold text-slate-700">Toll</span>
                    <span className="text-right font-bold">—</span>
                    <span className="text-right">—</span>
                    <span className="text-right font-bold">{money(advice.toll)}</span>
                  </div>
                ) : null}
                {Number(advice.adhoc) ? (
                  <div className="grid grid-cols-[1.4fr_0.6fr_0.7fr_0.9fr] gap-1 px-3 py-2 text-sm border-t border-black/5">
                    <span className="font-semibold text-slate-700">Adhoc</span>
                    <span className="text-right font-bold">—</span>
                    <span className="text-right">—</span>
                    <span className="text-right font-bold">{money(advice.adhoc)}</span>
                  </div>
                ) : null}
              </div>
              <div className="mt-2 flex justify-between rounded-xl border border-[#cfe3f3] bg-[#E7F2FA] px-3 py-2.5 text-sm font-extrabold">
                <span>Amount</span>
                <span>{money(advice.amount)}</span>
              </div>
            </>
          ) : null}

          {advice.deductions_before?.length ? (
            <>
              <Title>Deductions before gross</Title>
              <DeductRows rows={advice.deductions_before} />
            </>
          ) : null}

          <div className="mt-3.5 rounded-[14px] px-3.5 py-3 bg-[#fff7d6] border-2 border-[#f5c542] flex justify-between items-baseline">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#92400e]">
              Gross amount
            </span>
            <span className="text-[22px] font-extrabold text-[#0B4F8C]">{money(advice.gross)}</span>
          </div>

          {advice.deductions_after?.length ? (
            <>
              <Title>Deductions after gross</Title>
              <DeductRows rows={advice.deductions_after} />
            </>
          ) : null}

          <div className="mt-3.5 rounded-[14px] px-3.5 py-3.5 bg-[#E8F6EC] border border-[#bfe8c9]">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#1E8B38]">
              Net Payable
            </div>
            <div className="mt-1 text-[32px] font-extrabold text-[#0B4F8C] tracking-tight">
              {money(advice.net_payable ?? data?.net_payable ?? data?.total_paid_rs)}
            </div>
          </div>

          {bank.length ? (
            <div className="mt-3.5 rounded-xl px-3 py-3 bg-slate-50 border border-slate-200 text-[13px]">
              <div className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#00529B]">
                Bank details
              </div>
              {bank.map((b) => (
                <div key={b.key} className="flex justify-between gap-2.5 py-1 font-semibold text-slate-500">
                  <span>{b.label}</span>
                  <span className="font-bold text-slate-900 text-right">{b.value}</span>
                </div>
              ))}
            </div>
          ) : null}

          {viewedNote ? (
            <div className="mt-3.5 rounded-xl px-3 py-3 bg-[#E8F6EC] border border-[#b6e4c2] text-[#1E8B38] text-[13px] font-bold">
              {viewedNote}
            </div>
          ) : null}
          {children}
        </div>
      </div>
    </div>
  );
}

/** Payment advice card matching the approved NUCLICK HTML sample. */
export default function PaymentAdviceCard({ data, viewedNote = "", children = null }) {
  const advice = hsbcAdvice(data?.line_details);
  if (advice) {
    return (
      <HsbcAdviceCard data={data} advice={advice} viewedNote={viewedNote}>
        {children}
      </HsbcAdviceCard>
    );
  }
  const g = groupAdviceRows(Array.isArray(data?.line_details) ? data.line_details : []);
  const net =
    data?.net_payable ??
    data?.total_paid_rs ??
    g.payable.find((d) => /net\s*pay/i.test(String(d.label || "")))?.value;

  return (
    <div className="max-w-[420px] w-full mx-auto">
      <div className="flex items-center mb-4">
        <img src={logo} alt="NUCLICK" className="h-11 w-auto object-contain" />
      </div>

      {data?.is_hold ? (
        <div className="mb-3 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2.5 text-sm font-bold text-orange-900">
          On hold — payment link shared for review. Contact your site incharge if needed.
        </div>
      ) : null}

      <div className="bg-white border border-[#dbe7f0] rounded-[18px] overflow-hidden shadow-brand">
        <div className="bg-[#0B4F8C] text-white px-[18px] py-3 border-b border-white/10">
          <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#86efac]">
            Company / Site
          </div>
          <div className="mt-0.5 text-xl font-extrabold tracking-[0.02em]">{data?.sheet_name || "—"}</div>
        </div>

        <div className="text-white px-[18px] py-[18px] bg-[linear-gradient(135deg,#0B4F8C_0%,#00529B_55%,#1E8B38_100%)]">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] opacity-85">Payment advice</div>
          <div className="mt-1.5 text-[26px] font-extrabold tracking-[0.04em] font-mono">
            {data?.vehicle_registration || "—"}
          </div>
          <div className="mt-1.5 text-[15px] font-bold">{data?.owner_name || "—"}</div>
          <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-semibold">
            {data?.period_label ? (
              <span className="rounded-full border border-white/20 bg-white/15 px-2.5 py-1">{data.period_label}</span>
            ) : null}
            {g.pills.map((p) => (
              <span key={p} className="rounded-full border border-white/20 bg-white/15 px-2.5 py-1">
                {p}
              </span>
            ))}
            {data?.owner_mobile ? (
              <span className="rounded-full border border-white/20 bg-white/15 px-2.5 py-1">
                Mobile {data.owner_mobile}
              </span>
            ) : null}
          </div>
        </div>

        <div className="px-[18px] pt-4 pb-[18px]">
          {g.remarks.length ? (
            <>
              <Title>Remarks</Title>
              <Rows rows={g.remarks} tone="deduct" />
            </>
          ) : null}

          {g.tripCounts.length ? (
            <>
              <Title>Usage — trip counts</Title>
              <Rows rows={g.tripCounts} tone="usage" />
            </>
          ) : null}

          {g.amounts.length ? (
            <>
              <Title>Usage — amounts</Title>
              <Rows rows={g.amounts} tone="usage" />
            </>
          ) : null}

          {g.deductions.length ? (
            <>
              <Title>Deductions</Title>
              <Rows rows={g.deductions} tone="deduct" />
            </>
          ) : null}

          {g.advances.length ? (
            <>
              <Title>Advances / paid</Title>
              <Rows rows={g.advances} tone="advance" />
            </>
          ) : null}

          <div className="mt-3.5 rounded-[14px] px-3.5 py-3.5 bg-[#E8F6EC] border border-[#bfe8c9]">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#1E8B38]">
              Net Payable
            </div>
            <div className="mt-1 text-[32px] font-extrabold text-[#0B4F8C] tracking-tight">
              {net != null && net !== "" ? money(net) : "—"}
            </div>
            {g.payable
              .filter((d) => !/net\s*pay/i.test(String(d.label || "")))
              .map((d, i) => (
                <div key={`p-${i}`} className="mt-2 flex justify-between text-[13px] font-bold text-[#083A68]">
                  <span>{d.label}</span>
                  <span>{formatValue(d.label, d.value)}</span>
                </div>
              ))}
          </div>

          {g.bank.length ? (
            <div className="mt-3.5 rounded-xl px-3 py-3 bg-slate-50 border border-slate-200 text-[13px]">
              <div className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#00529B]">
                Bank details
              </div>
              {g.bank.map((d, i) => (
                <div key={`b-${i}`} className="flex justify-between gap-2.5 py-1 font-semibold text-slate-500">
                  <span>{d.label}</span>
                  <span className="font-bold text-slate-900 text-right">{String(d.value)}</span>
                </div>
              ))}
            </div>
          ) : null}

          {viewedNote ? (
            <div className="mt-3.5 rounded-xl px-3 py-3 bg-[#E8F6EC] border border-[#b6e4c2] text-[#1E8B38] text-[13px] font-bold">
              {viewedNote}
            </div>
          ) : null}

          {children}
        </div>
      </div>
    </div>
  );
}
