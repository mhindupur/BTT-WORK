import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../api";
import logo from "../assets/nuclick-logo.png";

function formatValue(label, value) {
  if (value == null || value === "") return "—";
  if (typeof value === "number") {
    const moneyish = /rate|amount|paid|payable|payble|payabale|gross|tds|com|penalt|gprs|gps|fuel|advance|emi|balance|toll|rent|charge|boyd|bgv|incentive|package|est/i.test(
      String(label || "")
    );
    if (moneyish) {
      return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    }
    return value.toLocaleString("en-IN");
  }
  return String(value);
}

function splitDetails(details = []) {
  const usage = [];
  const deductions = [];
  const advances = [];
  const payable = [];
  const remarks = [];
  const other = [];

  for (const d of details) {
    const hl = d.highlight;
    if (hl === "deduction") deductions.push(d);
    else if (hl === "advance") advances.push(d);
    else if (hl === "payable") payable.push(d);
    else if (hl === "remark") remarks.push(d);
    else if (/pan|ifsc|branch|a\/c|ac_no|bank|status/i.test(String(d.label || ""))) other.push(d);
    else usage.push(d);
  }
  return { usage, deductions, advances, payable, remarks, other };
}

function DetailRows({ rows, tone = "default" }) {
  if (!rows.length) return null;
  const wrap =
    tone === "deduction"
      ? "border-red-200 bg-red-50"
      : tone === "advance"
        ? "border-orange-200 bg-orange-50"
        : tone === "usage"
          ? "border-sky-200 bg-btt-sky/60"
          : "border-slate-200 bg-white";
  const text =
    tone === "deduction"
      ? "text-red-800"
      : tone === "advance"
        ? "text-orange-900"
        : "text-slate-800";
  const muted =
    tone === "deduction" ? "text-red-700/80" : tone === "advance" ? "text-orange-800/80" : "text-slate-500";

  return (
    <div className={`rounded-xl border overflow-hidden ${wrap}`}>
      {rows.map((d, i) => (
        <div
          key={`${d.label}-${i}`}
          className={`flex justify-between gap-3 px-3 py-2.5 text-sm ${i ? "border-t border-inherit/40" : ""}`}
        >
          <span className={`font-semibold ${muted}`}>{d.label}</span>
          <span className={`font-bold text-right ${text}`}>{formatValue(d.label, d.value)}</span>
        </div>
      ))}
    </div>
  );
}

export default function PublicPayment() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [viewedMsg, setViewedMsg] = useState("");
  const [query, setQuery] = useState("");
  const [queryBusy, setQueryBusy] = useState(false);

  useEffect(() => {
    api
      .get(`/public/payments/${token}`)
      .then((r) => setData(r.data))
      .catch((e) => setErr(e.response?.data?.error || e.message));
  }, [token]);

  useEffect(() => {
    if (!data || data.already_viewed) return;
    api.post(`/public/payments/${token}/viewed`).then((r) => {
      setViewedMsg(r.data.message);
    });
  }, [data, token]);

  const sections = useMemo(() => splitDetails(data?.line_details || []), [data]);

  const netPayable = useMemo(() => {
    if (data?.net_payable != null && data.net_payable !== "") return Number(data.net_payable);
    if (data?.total_paid_rs != null && data.total_paid_rs !== "") return Number(data.total_paid_rs);
    const fromDetails = (data?.line_details || []).find((d) => /net\s*pay/i.test(String(d.label || "")));
    return fromDetails ? Number(fromDetails.value) : null;
  }, [data]);

  async function sendQuery(e) {
    e.preventDefault();
    if (!query.trim() || queryBusy) return;
    setQueryBusy(true);
    try {
      await api.post(`/public/payments/${token}/query`, { message: query });
      setQuery("");
      alert("Query submitted to accounts team.");
    } finally {
      setQueryBusy(false);
    }
  }

  if (err) {
    return (
      <div className="min-h-screen bg-btt-soft flex items-center justify-center p-6">
        <div className="text-center text-red-700 font-semibold">{err}</div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-screen bg-btt-soft flex items-center justify-center p-6 text-slate-500">
        Loading…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-btt-soft py-8 px-4">
      <div className="max-w-[420px] mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <img src={logo} alt="NUCLICK" className="h-10 w-auto object-contain" />
          <div>
            <div className="text-lg font-extrabold tracking-wide text-btt-navy">NUCLICK</div>
            <div className="text-xs font-semibold text-slate-500">Payment advice</div>
          </div>
        </div>

        {data.is_hold && (
          <div className="mb-3 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2.5 text-sm font-bold text-orange-900">
            On hold — payment link shared for review. Contact your site incharge if needed.
          </div>
        )}

        <div className="rounded-2xl border border-sky-100 bg-white shadow-brand overflow-hidden">
          {data.sheet_name && (
            <div className="bg-btt-navy px-4 py-3 border-b border-white/10">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300">
                Company / Site
              </div>
              <div className="mt-0.5 text-lg sm:text-xl font-extrabold tracking-wide text-white">
                {data.sheet_name}
              </div>
            </div>
          )}
          <div className="bg-btt-hero text-white px-4 py-4">
            <div className="text-[11px] font-bold uppercase tracking-wider opacity-85">Payment advice</div>
            <div className="mt-1 font-mono text-2xl font-extrabold tracking-wide">
              {data.vehicle_registration}
            </div>
            <div className="mt-1 text-sm font-semibold">{data.owner_name || "—"}</div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
              {data.period_label && (
                <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-1">
                  {data.period_label}
                </span>
              )}
            </div>
          </div>

          <div className="px-4 py-4 space-y-4">
            {sections.remarks.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-btt-blue">
                  Remarks
                </div>
                <DetailRows rows={sections.remarks} tone="deduction" />
              </div>
            )}

            {sections.usage.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-btt-blue">
                  Usage
                </div>
                <DetailRows rows={sections.usage} tone="usage" />
              </div>
            )}

            {sections.deductions.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-btt-blue">
                  Deductions
                </div>
                <DetailRows rows={sections.deductions} tone="deduction" />
              </div>
            )}

            {sections.advances.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-btt-blue">
                  Advances / paid
                </div>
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
                  <div
                    key={`pay-${i}`}
                    className="mt-2 flex justify-between text-sm font-bold text-btt-blueDark"
                  >
                    <span>{d.label}</span>
                    <span>{formatValue(d.label, d.value)}</span>
                  </div>
                ))}
            </div>

            {sections.other.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-btt-blue">
                  Bank details
                </div>
                <DetailRows rows={sections.other} />
              </div>
            )}

            <p className="text-sm font-bold text-btt-greenDark bg-btt-mist border border-emerald-200 rounded-xl px-3 py-2.5">
              {viewedMsg ||
                (data.already_viewed
                  ? "Payment Received. This page has been viewed and recorded."
                  : "Payment Received. This page has been viewed and recorded.")}
            </p>

            <form onSubmit={sendQuery} className="pt-3 border-t border-slate-200 space-y-2">
              <label className="block text-sm font-bold text-btt-navy">Raise a query</label>
              <textarea
                className="w-full border border-sky-200 rounded-lg px-3 py-2 text-sm"
                rows={3}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Message to accounts team"
              />
              <button
                type="submit"
                disabled={queryBusy}
                className="w-full bg-btt-navy text-white text-sm py-2.5 px-4 rounded-lg font-extrabold disabled:opacity-60"
              >
                Submit query
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
