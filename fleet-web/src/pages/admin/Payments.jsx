import { useEffect, useMemo, useState } from "react";
import api from "../../api";
import { downloadExcel, excelStamp } from "../../utils/exportExcel";
import PaymentAdviceCard from "../../components/PaymentAdviceCard";
import SearchableSelect from "../../components/SearchableSelect";

const STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "sent", label: "Delivered" },
  { id: "hold", label: "On Hold" },
  { id: "failed", label: "Failed" },
  { id: "no_mobile", label: "No mobile" },
];

function formatIst(value) {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).replace("T", " ").slice(0, 19);
  return `${d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} IST`;
}

function statusBadge(line) {
  if (line.is_hold || line.whatsapp_status === "skipped_hold") {
    return { text: "On Hold", className: "bg-orange-100 text-orange-900 border-orange-200" };
  }
  if (line.whatsapp_status === "sent") {
    return { text: "Delivered", className: "bg-emerald-100 text-emerald-900 border-emerald-200" };
  }
  if (line.whatsapp_status === "failed") {
    return { text: "Failed", className: "bg-red-100 text-red-800 border-red-200" };
  }
  if (line.whatsapp_status === "skipped_no_mobile") {
    return { text: "No mobile", className: "bg-slate-100 text-slate-700 border-slate-200" };
  }
  return { text: "Pending", className: "bg-sky-100 text-sky-900 border-sky-200" };
}

const emptyEdit = {
  owner_name: "",
  owner_mobile: "",
  remarks: "",
  total_paid_rs: "",
  fuel_advance_rs: "",
};

export default function AdminPayments() {
  const [batches, setBatches] = useState([]);
  const [lines, setLines] = useState([]);
  const [batchId, setBatchId] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [periodLabel, setPeriodLabel] = useState("");
  const [waConfig, setWaConfig] = useState(null);
  const [showWaHelp, setShowWaHelp] = useState(false);
  const [editLine, setEditLine] = useState(null);
  const [editForm, setEditForm] = useState(emptyEdit);
  const [busy, setBusy] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [viewLine, setViewLine] = useState(null);
  const [sites, setSites] = useState([]);
  const [siteId, setSiteId] = useState("");
  const [newSiteName, setNewSiteName] = useState("");
  const [ownerQueries, setOwnerQueries] = useState([]);
  const [queryScope, setQueryScope] = useState("all");
  const [mailTestMsg, setMailTestMsg] = useState("");

  const companyOptions = useMemo(
    () =>
      sites.map((s) => ({
        value: String(s.id),
        label: s.name,
        searchText: s.name || "",
      })),
    [sites]
  );

  async function loadSites() {
    const { data } = await api.get("/admin/payments/sites");
    setSites(data || []);
  }

  async function addSite(e) {
    e.preventDefault();
    const name = newSiteName.trim();
    if (!name) return;
    setErr("");
    try {
      const { data } = await api.post("/admin/payments/sites", { name });
      setNewSiteName("");
      await loadSites();
      if (data?.id) setSiteId(String(data.id));
      setMsg(`Site ${data?.name || name} is ready for upload.`);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function loadBatches() {
    const { data } = await api.get("/admin/payments/batches");
    setBatches(data);
  }

  async function loadQueries() {
    const { data } = await api.get("/admin/payments/queries");
    setOwnerQueries(data || []);
  }

  useEffect(() => {
    loadBatches().catch(console.error);
    loadSites().catch(() => setSites([]));
    loadQueries().catch(() => setOwnerQueries([]));
    api
      .get("/admin/payments/whatsapp-config")
      .then((r) => setWaConfig(r.data))
      .catch(() => setWaConfig(null));
  }, []);

  async function loadLines(id, status = statusFilter) {
    setBatchId(String(id));
    const q = new URLSearchParams({ batch_id: String(id) });
    if (status && status !== "all") q.set("status", status);
    const { data } = await api.get(`/admin/payments/lines?${q}`);
    setLines(data);
    return data;
  }

  function onFile(e) {
    const f = e.target.files?.[0] || null;
    setSelectedFile(f);
    setMsg(f ? `Selected ${f.name}. Click Run payment report to process it.` : "");
    setErr("");
  }

  async function runPaymentReport() {
    if (!siteId) {
      setErr("Select a site from the dropdown before uploading.");
      return;
    }
    if (!selectedFile) {
      setErr("Choose a Billing Format file first.");
      return;
    }
    setBusy(true);
    setMsg("");
    setErr("");
    const fd = new FormData();
    fd.append("file", selectedFile);
    fd.append("payment_site_id", String(siteId));
    if (periodLabel.trim()) fd.append("period_label", periodLabel.trim());
    try {
      const { data } = await api.post("/admin/payments/uploads", fd);
      const parts = [
        `Batch ${data.batch_id}`,
        data.client_name ? `${data.client_name}${data.client_site_code ? ` (${data.client_site_code})` : ""}` : null,
        `${data.lines || 0} lines across ${data.sheet_count || "?"} sheets`,
        `WhatsApp: ${data.whatsapp_provider || "stub"}`,
        `Sent ${data.whatsapp_sent ?? 0}`,
        `Hold ${data.whatsapp_held ?? 0}`,
        `Failed ${data.whatsapp_failed ?? 0}`,
        `No mobile ${data.whatsapp_no_mobile ?? 0}`,
        data.amount_mismatch_count
          ? `Amount mismatch hold ${data.amount_mismatch_count}`
          : null,
      ];
      setMsg(parts.filter(Boolean).join(" · ") + ".");
      const notices = [];
      if (data.whatsapp_errors?.length) {
        notices.push(data.whatsapp_errors.map((x) => `${x.vehicle || x.mobile}: ${x.error}`).join(" · "));
      }
      if (data.amount_mismatch_count) {
        if (!data.accounts_email_configured) {
          notices.push(
            `${data.amount_mismatch_count} vehicle(s) held because calculated amount does not match Excel AMOUNT. Accounts email is not set yet, so no email was sent.`
          );
        } else if (!data.amount_mismatch_email?.ok) {
          notices.push(
            data.amount_mismatch_email?.error === "smtp_not_configured"
              ? `${data.amount_mismatch_count} vehicle(s) held for amount mismatch, but email was not sent because SMTP is not configured.`
              : `${data.amount_mismatch_count} vehicle(s) held for amount mismatch, but the accounts email could not be sent.`
          );
        } else {
          notices.push(
            `${data.amount_mismatch_count} vehicle(s) held for amount mismatch. Accounts team was emailed.`
          );
        }
      }
      setErr(notices.join(" "));
      await loadBatches();
      if (data.batch_id) {
        setStatusFilter("all");
        await loadLines(data.batch_id, "all");
      }
      setSelectedFile(null);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    } finally {
      setBusy(false);
    }
  }

  function exportLines() {
    if (!lines.length) return;
    downloadExcel({
      filename: `payment-lines-${batchId || "batch"}-${excelStamp()}.xlsx`,
      sheetName: "PaymentLines",
      rows: lines,
      columns: [
        { header: "Sheet", value: (l) => l.sheet_name || "" },
        { header: "Vehicle", value: (l) => l.vehicle_registration || "" },
        { header: "Beneficiary", value: (l) => l.owner_name || "" },
        { header: "Mobile", value: (l) => l.owner_mobile || "" },
        { header: "Net Payable", value: (l) => l.total_paid_rs ?? "" },
        { header: "Hold", value: (l) => (l.is_hold ? "Yes" : "No") },
        { header: "Remarks", value: (l) => l.remarks || "" },
        { header: "WhatsApp status", value: (l) => l.whatsapp_status || "" },
        { header: "WhatsApp error", value: (l) => l.whatsapp_error || "" },
        { header: "Public token", value: (l) => l.public_token || "" },
      ],
    });
  }

  function openEdit(line) {
    setEditLine(line);
    setEditForm({
      owner_name: line.owner_name || "",
      owner_mobile: line.owner_mobile || "",
      remarks: line.remarks || "",
      total_paid_rs: line.total_paid_rs ?? "",
      fuel_advance_rs: line.fuel_advance_rs ?? "",
    });
    setErr("");
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editLine) return;
    setBusy(true);
    setErr("");
    try {
      const { data } = await api.patch(`/admin/payments/lines/${editLine.id}`, {
        owner_name: editForm.owner_name,
        owner_mobile: editForm.owner_mobile,
        remarks: editForm.remarks,
        total_paid_rs: editForm.total_paid_rs === "" ? null : Number(editForm.total_paid_rs),
        fuel_advance_rs: editForm.fuel_advance_rs === "" ? null : Number(editForm.fuel_advance_rs),
      });
      setLines((prev) => prev.map((l) => (l.id === data.id ? { ...l, ...data } : l)));
      setEditLine(data);
      setMsg(`Line #${data.id} updated${data.is_hold ? " (still on HOLD)" : ""}.`);
      await loadBatches();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    } finally {
      setBusy(false);
    }
  }

  async function resendWhatsApp(line) {
    setBusy(true);
    setErr("");
    try {
      const { data } = await api.post(`/admin/payments/lines/${line.id}/resend-whatsapp`);
      setMsg(`WhatsApp sent for ${line.vehicle_registration}.`);
      setLines((prev) =>
        prev.map((l) => (l.id === line.id ? { ...l, ...data.line, is_hold: false } : l))
      );
      if (editLine?.id === line.id) {
        setEditLine((prev) => (prev ? { ...prev, ...data.line, is_hold: false } : prev));
      }
      await loadBatches();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    } finally {
      setBusy(false);
    }
  }

  const counts = useMemo(() => {
    const b = batches.find((x) => String(x.id) === String(batchId));
    if (!b) return null;
    return {
      lines: b.line_count,
      sent: b.sent_count,
      hold: b.hold_count,
      failed: b.failed_count,
      no_mobile: b.no_mobile_count,
    };
  }, [batches, batchId]);

  const visibleQueries = useMemo(() => {
    if (queryScope === "batch" && batchId) {
      return ownerQueries.filter((q) => String(q.batch_id) === String(batchId));
    }
    return ownerQueries;
  }, [ownerQueries, queryScope, batchId]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="max-w-6xl mx-auto w-full space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-btt-navy">Payments</h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Select the <strong>site</strong>, then upload that site’s billing workbook. The system
          calculates trip rate × trips, adds Toll and Adhoc, and compares that total with Excel{" "}
          <strong>AMOUNT</strong>. A mismatch holds that vehicle and skips WhatsApp. Rows with{" "}
          <strong>HOLD</strong> in Remarks also skip WhatsApp. Everyone else with a{" "}
          <strong>Mobile No.</strong> gets a NUCLICK pay link.
        </p>
        {waConfig?.payment_link_example && (
          <p className="text-xs text-slate-500 mt-2 font-mono break-all">
            Active link pattern: {waConfig.payment_link_example}
          </p>
        )}
      </div>

      {waConfig && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-btt-navy">WhatsApp integration</span>
              <span className="text-slate-600">
                {" "}
                — active provider: <strong className="text-slate-800">{waConfig.provider}</strong>
              </span>
            </div>
            <button
              type="button"
              className="text-btt-accent text-sm font-medium hover:underline"
              onClick={() => setShowWaHelp((v) => !v)}
            >
              {showWaHelp ? "Hide setup notes" : "Interakt / Meta setup"}
            </button>
          </div>
          {showWaHelp && (
            <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-100 text-slate-700 space-y-2 text-xs sm:text-sm">
              <p>
                Set <code className="bg-white px-1 rounded">WHATSAPP_PROVIDER</code> to stub / interakt /
                meta in <code className="bg-white px-1 rounded">fleet-api/.env</code>. Payment links use{" "}
                <code className="bg-white px-1 rounded">PAYMENT_PUBLIC_BASE_URL</code> (e.g.{" "}
                <code className="bg-white px-1 rounded">https://nuclick.bttcabs.com</code>).
              </p>
              <p className="font-mono text-xs break-all">{waConfig.payment_link_example}</p>
            </div>
          )}
        </div>
      )}

      {waConfig && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-btt-navy">Accounts email</span>
              <span className="text-slate-600">
                {" "}
                — inbox {waConfig.accounts_email_configured ? "set" : "missing"}, SMTP{" "}
                {waConfig.smtp_configured ? "ready" : "not configured"}
              </span>
            </div>
            <button
              type="button"
              disabled={busy}
              className="text-btt-accent text-sm font-medium hover:underline disabled:opacity-40"
              onClick={async () => {
                setMailTestMsg("");
                setErr("");
                try {
                  const { data } = await api.post("/admin/payments/test-accounts-email");
                  setMailTestMsg(`Test email sent to the accounts inbox.`);
                  setMsg("");
                } catch (ex) {
                  setErr(ex.response?.data?.error || ex.message);
                }
              }}
            >
              Send test email
            </button>
          </div>
          {(!waConfig.accounts_email_configured || !waConfig.smtp_configured) && (
            <p className="mt-2 text-xs text-orange-900 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
              Payment mismatch alerts and owner queries need both{" "}
              <code>ACCOUNTS_TEAM_EMAIL</code> and SMTP settings in <code>fleet-api/.env</code>.
              After changing <code>.env</code>, restart the API.
            </p>
          )}
          {mailTestMsg && (
            <p className="mt-2 text-xs text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              {mailTestMsg}
            </p>
          )}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Site <span className="text-red-600">*</span>
          </label>
          <SearchableSelect
            options={companyOptions}
            value={siteId}
            onChange={setSiteId}
            placeholder="Select site"
            searchPlaceholder="Search site name…"
            required
            emptyLabel="No site matches your search"
          />
          <p className="mt-1 text-xs text-slate-500">
            Search and select the site first, then upload that site’s payment Excel.
          </p>
          {/* Add site — hidden for now; confusing next to the site dropdown.
          <form onSubmit={addSite} className="mt-2 flex flex-col sm:flex-row gap-2">
            <input
              className="flex-1 border rounded-lg px-3 py-2 text-sm"
              placeholder="Add site name"
              value={newSiteName}
              onChange={(e) => setNewSiteName(e.target.value)}
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-btt-navy"
            >
              Add site
            </button>
          </form>
          */}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          {/* Period label — hidden for now; sheet title already carries the period.
          <div className="flex-1">
            <label className="block text-sm font-medium text-slate-700">
              Period label (optional — sheets also carry their own titles)
            </label>
            <input
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"
              placeholder="e.g. JUL - 26"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
            />
          </div>
          */}
          <a
            href="/samples/billing-format.xlsx"
            download
            className="inline-flex items-center justify-center rounded-lg border-2 border-btt-accent/40 bg-btt-accent/5 text-btt-navy font-medium px-4 py-2.5 text-sm hover:bg-btt-accent/10 min-h-[44px]"
          >
            Download Billing Format sample
          </a>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Upload Billing Format (.xlsx)
          </label>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={onFile}
              disabled={!siteId}
              className="block w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-btt-navy file:text-white file:text-sm disabled:opacity-50"
            />
            <button
              type="button"
              disabled={!siteId || !selectedFile || busy}
              onClick={runPaymentReport}
              className="shrink-0 rounded-lg bg-btt-accent text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-40 min-h-[44px]"
            >
              {busy ? "Running report…" : "Run payment report"}
            </button>
          </div>
          {selectedFile ? (
            <p className="mt-2 text-xs text-slate-500">Ready: {selectedFile.name}</p>
          ) : null}
        </div>

        <div className="text-xs text-slate-600 border-t border-slate-100 pt-3 space-y-1">
          <p className="font-medium text-slate-700">Workbook rules</p>
          <ul className="list-disc pl-5 space-y-0.5">
            <li>All site sheets are processed (Omega, TEXAS, GE, Infy, …).</li>
            <li>
              Required per row: <strong>Vehicle No.</strong> (or Veh Reg No). WhatsApp uses{" "}
              <strong>Mobile No.</strong>
            </li>
            <li>
              Calculated amount = trip totals + Toll + Adhoc. If this does not match Excel{" "}
              <strong>AMOUNT</strong>, the line is held and WhatsApp is skipped.
            </li>
            <li>
              If <strong>Remarks</strong> contains HOLD → line stored as On Hold, WhatsApp skipped.
            </li>
            <li>Public pay page shows only non-empty fields; deductions / advances are highlighted.</li>
          </ul>
        </div>

        {msg && (
          <p className="text-sm text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
            {msg}
          </p>
        )}
        {err && (
          <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-semibold text-btt-navy">Owner queries</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Messages submitted from the payment preview link.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setQueryScope("all")}
              className={`text-xs font-semibold rounded-lg px-2.5 py-1.5 border ${
                queryScope === "all"
                  ? "bg-btt-navy text-white border-btt-navy"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              All queries ({ownerQueries.length})
            </button>
            <button
              type="button"
              disabled={!batchId}
              onClick={() => setQueryScope("batch")}
              className={`text-xs font-semibold rounded-lg px-2.5 py-1.5 border disabled:opacity-40 ${
                queryScope === "batch"
                  ? "bg-btt-navy text-white border-btt-navy"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              This report
            </button>
            <button
              type="button"
              className="text-xs font-semibold rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700 hover:bg-slate-50"
              onClick={() => loadQueries().catch(() => setOwnerQueries([]))}
            >
              Refresh
            </button>
          </div>
        </div>
        {visibleQueries.length === 0 ? (
          <p className="text-sm text-slate-500">No owner queries yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleQueries.map((q) => (
              <li key={q.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <span className="font-mono text-sm font-semibold text-btt-navy">
                      {q.vehicle_registration}
                    </span>
                    <span className="text-slate-500 text-xs ml-2">
                      {q.owner_name || "—"}
                      {q.owner_mobile ? ` · ${q.owner_mobile}` : ""}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">{formatIst(q.created_at)}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Report #{q.batch_id}
                  {q.site_name ? ` · ${q.site_name}` : ""}
                  {q.total_paid_rs != null ? ` · Net ₹${q.total_paid_rs}` : ""}
                </p>
                <p className="mt-1.5 text-sm text-slate-800 whitespace-pre-wrap">{q.message}</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="text-xs font-semibold text-btt-navy hover:underline"
                    onClick={async () => {
                      setStatusFilter("all");
                      const data = await loadLines(q.batch_id, "all");
                      const line = (data || []).find((l) => l.id === q.line_id);
                      if (line) setViewLine(line);
                    }}
                  >
                    Open payment line
                  </button>
                  {q.public_token && (
                    <a
                      className="text-xs font-semibold text-btt-accent hover:underline"
                      href={`${origin}/pay/${q.public_token}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open preview link
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <h2 className="font-semibold text-btt-navy mb-3">Payment reports</h2>
          <ul className="text-sm space-y-2">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <button
                  type="button"
                  className="text-btt-accent font-medium hover:underline"
                  onClick={() => {
                    setStatusFilter("all");
                    loadLines(b.id, "all");
                  }}
                >
                  #{b.id}
                </button>
                <span className="text-slate-600">
                  {b.client_name
                    ? `${b.client_name}${b.client_site_code ? ` (${b.client_site_code})` : ""} · `
                    : ""}
                  {b.period_label || b.original_filename} — {b.line_count} lines
                </span>
                <span className="text-[11px] text-slate-500">
                  sent {b.sent_count ?? 0} · hold {b.hold_count ?? 0} · failed {b.failed_count ?? 0}
                </span>
                <button
                  type="button"
                  className="text-btt-navy text-xs font-semibold hover:underline"
                  onClick={() => {
                    setStatusFilter("all");
                    loadLines(b.id, "all");
                  }}
                >
                  View report
                </button>
              </li>
            ))}
            {batches.length === 0 && <li className="text-slate-500">No batches yet.</li>}
          </ul>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-semibold text-btt-navy">
              Payment details {batchId ? `#${batchId}` : ""}
            </h2>
            <button
              type="button"
              disabled={!lines.length}
              onClick={exportLines}
              className="text-xs font-semibold rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Export Excel
            </button>
          </div>

          {counts && (
            <div className="mb-3 flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="rounded-full border px-2 py-0.5 bg-slate-50">All {counts.lines}</span>
              <span className="rounded-full border px-2 py-0.5 bg-emerald-50 text-emerald-900">
                Delivered {counts.sent}
              </span>
              <span className="rounded-full border px-2 py-0.5 bg-orange-50 text-orange-900">
                Hold {counts.hold}
              </span>
              <span className="rounded-full border px-2 py-0.5 bg-red-50 text-red-800">
                Failed {counts.failed}
              </span>
              <span className="rounded-full border px-2 py-0.5 bg-slate-100">
                No mobile {counts.no_mobile}
              </span>
            </div>
          )}

          {batchId && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(f.id);
                    loadLines(batchId, f.id);
                  }}
                  className={`text-xs font-semibold rounded-lg px-2.5 py-1.5 border ${
                    statusFilter === f.id
                      ? "bg-btt-navy text-white border-btt-navy"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-xs min-w-[640px]">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100">
                  <th className="pb-2 pr-2">Sheet</th>
                  <th className="pb-2 pr-2">Vehicle</th>
                  <th className="pb-2 pr-2">Beneficiary</th>
                  <th className="pb-2 pr-2">Net</th>
                  <th className="pb-2 pr-2">Status</th>
                  <th className="pb-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const badge = statusBadge(l);
                  return (
                    <tr key={l.id} className="border-t border-slate-100 align-top">
                      <td className="py-2 pr-2 max-w-[6rem] truncate">{l.sheet_name || "—"}</td>
                      <td className="py-2 pr-2 font-mono whitespace-nowrap">{l.vehicle_registration}</td>
                      <td className="py-2 pr-2 max-w-[8rem]">
                        <div className="truncate font-medium">{l.owner_name || "—"}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {l.owner_mobile || "no mobile"}
                        </div>
                      </td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        {l.total_paid_rs != null ? `₹${l.total_paid_rs}` : "—"}
                      </td>
                      <td className="py-2 pr-2">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 ${badge.className}`}>
                          {badge.text}
                        </span>
                        {Number(l.query_count) > 0 && (
                          <div className="mt-1">
                            <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-900">
                              {l.query_count} {Number(l.query_count) === 1 ? "query" : "queries"}
                            </span>
                          </div>
                        )}
                        {l.is_hold && l.remarks && (
                          <div className="mt-1 text-[10px] text-orange-900 max-w-[11rem]">
                            {l.remarks}
                          </div>
                        )}
                        {l.whatsapp_error && (
                          <div className="mt-1 text-[10px] text-red-700 max-w-[9rem] truncate">
                            {l.whatsapp_error}
                          </div>
                        )}
                      </td>
                      <td className="py-2 space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          className="text-btt-accent font-medium hover:underline"
                          onClick={() => setViewLine(l)}
                        >
                          View details
                        </button>
                        <button
                          type="button"
                          className="text-btt-navy font-medium hover:underline"
                          onClick={() => openEdit(l)}
                        >
                          Edit
                        </button>
                        {!l.is_hold && l.owner_mobile && l.whatsapp_status !== "sent" && (
                          <button
                            type="button"
                            disabled={busy}
                            className="text-btt-greenDark font-medium hover:underline disabled:opacity-40"
                            onClick={() => resendWhatsApp(l)}
                          >
                            Send WA
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!batchId && <p className="text-sm text-slate-500 mt-2">Select a batch to view lines.</p>}
          {batchId && !lines.length && (
            <p className="text-sm text-slate-500 mt-2">No lines for this filter.</p>
          )}
        </div>
      </div>

      {viewLine && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
          <div className="relative w-full max-w-[460px] max-h-[92vh] flex flex-col rounded-2xl bg-btt-soft shadow-xl border border-slate-200 overflow-hidden">
            <div className="shrink-0 flex justify-end px-3 pt-3 pb-1 bg-btt-soft">
              <button
                type="button"
                aria-label="Close payment advice"
                title="Close"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                onClick={() => setViewLine(null)}
              >
                <span aria-hidden className="text-xl leading-none">×</span>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              <PaymentAdviceCard
                data={{
                  ...viewLine,
                  net_payable: viewLine.total_paid_rs,
                }}
                viewedNote="Payment advice viewed and recorded."
              />
              {ownerQueries.filter((q) => q.line_id === viewLine.id).length > 0 && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs font-bold text-amber-950 mb-2">Owner queries</p>
                  <ul className="space-y-2">
                    {ownerQueries
                      .filter((q) => q.line_id === viewLine.id)
                      .map((q) => (
                        <li key={q.id}>
                          <p className="text-[11px] text-amber-900/80">{formatIst(q.created_at)}</p>
                          <p className="text-sm text-slate-800 whitespace-pre-wrap">{q.message}</p>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
              <a
                className="mt-3 block text-center text-xs font-semibold text-btt-navy hover:underline break-all"
                href={`${origin}/pay/${viewLine.public_token}`}
                target="_blank"
                rel="noreferrer"
              >
                Open WhatsApp payment link
              </a>
            </div>
          </div>
        </div>
      )}

      {editLine && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-900/40 p-3">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h3 className="text-lg font-bold text-btt-navy">Edit payment line</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  {editLine.sheet_name} · {editLine.vehicle_registration}
                </p>
              </div>
              <button
                type="button"
                className="text-slate-500 hover:text-slate-800 text-sm font-semibold"
                onClick={() => setEditLine(null)}
              >
                Close
              </button>
            </div>

            {editLine.is_hold && (
              <p className="mb-3 text-xs font-semibold text-orange-900 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
                On HOLD — clear the word HOLD from remarks to unlock WhatsApp send.
              </p>
            )}

            <form onSubmit={saveEdit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Beneficiary</label>
                <input
                  className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"
                  value={editForm.owner_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, owner_name: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Mobile (WhatsApp)</label>
                <input
                  className="mt-1 w-full border rounded-lg px-3 py-2 text-sm font-mono"
                  value={editForm.owner_mobile}
                  onChange={(e) => setEditForm((f) => ({ ...f, owner_mobile: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Remarks</label>
                <textarea
                  className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"
                  rows={3}
                  value={editForm.remarks}
                  onChange={(e) => setEditForm((f) => ({ ...f, remarks: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Net Payable</label>
                  <input
                    type="number"
                    step="0.01"
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"
                    value={editForm.total_paid_rs}
                    onChange={(e) => setEditForm((f) => ({ ...f, total_paid_rs: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Advance</label>
                  <input
                    type="number"
                    step="0.01"
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"
                    value={editForm.fuel_advance_rs}
                    onChange={(e) => setEditForm((f) => ({ ...f, fuel_advance_rs: e.target.value }))}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-btt-navy text-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  Save
                </button>
                <a
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-btt-navy"
                  href={`${origin}/pay/${editLine.public_token}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Preview link
                </a>
                <button
                  type="button"
                  disabled={
                    busy ||
                    editLine.is_hold ||
                    /\bhold\b/i.test(editForm.remarks || "") ||
                    !editForm.owner_mobile
                  }
                  onClick={() => resendWhatsApp(editLine)}
                  className="rounded-lg bg-btt-accent text-white px-4 py-2 text-sm font-semibold disabled:opacity-40"
                >
                  Send WhatsApp
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
