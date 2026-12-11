import { useEffect, useMemo, useState } from "react";
import api from "../api";
import { downloadExcel, excelStamp } from "../utils/exportExcel";

function dateStr(v) {
  if (!v) return "—";
  return String(v).slice(0, 10);
}

function statusLabel(row) {
  if (row.days_before < 0) return "Expired";
  if (row.days_before === 0) return "Expires today";
  if (row.days_before <= 3) return "Due in 3 days";
  if (row.days_before <= 15) return "Upcoming";
  return "Later";
}

function statusClass(row) {
  if (row.days_before < 0) return "bg-red-100 text-red-800";
  if (row.days_before <= 3) return "bg-amber-100 text-amber-900";
  return "bg-sky-100 text-sky-900";
}

export default function ExpiryNotifications({ role }) {
  const isAm = role === "account_manager";
  const [data, setData] = useState({ items: [], count: 0, due_soon: 0, expired: 0 });
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");
  const [siteFilter, setSiteFilter] = useState("");

  async function load() {
    const path = isAm ? "/am/notifications" : "/sm/notifications";
    const { data: payload } = await api.get(path, { params: { days: 30 } });
    setData(payload || { items: [] });
  }

  useEffect(() => {
    load().catch((e) => setErr(e.response?.data?.error || e.message));
  }, [isAm]);

  const sites = useMemo(() => {
    const map = new Map();
    for (const r of data.items || []) {
      if (r.client_id) map.set(String(r.client_id), r.client_name || r.site_code || `Site ${r.client_id}`);
    }
    return [...map.entries()];
  }, [data.items]);

  const rows = useMemo(() => {
    return (data.items || []).filter((r) => {
      if (siteFilter && String(r.client_id) !== String(siteFilter)) return false;
      if (filter === "due_soon") return r.days_before >= 0 && r.days_before <= 3;
      if (filter === "expired") return r.days_before < 0;
      if (filter === "upcoming") return r.days_before > 3;
      return true;
    });
  }, [data.items, filter, siteFilter]);

  function exportRows() {
    downloadExcel({
      filename: `document-expiry-${isAm ? "account-manager" : "site-manager"}-${excelStamp()}.xlsx`,
      sheetName: "ExpiryNotifications",
      rows,
      columns: [
        { header: "Site", value: (r) => r.client_name || "" },
        { header: "Site code", value: (r) => r.site_code || "" },
        { header: "Vehicle / entity", value: (r) => r.registration_number || r.entity_label || "" },
        { header: "Document", value: (r) => r.doc_label || "" },
        { header: "Expiry", value: (r) => dateStr(r.expiry_date) },
        { header: "Days left", value: (r) => r.days_before },
        { header: "Status", value: (r) => statusLabel(r) },
        { header: "Owner / driver", value: (r) => r.owner_name || "" },
        { header: "Site manager", value: (r) => r.site_manager_names || "" },
      ],
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-btt-navy">Notifications</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            {isAm
              ? "Document expiry details for vehicles on your assigned sites. Download the report to share with the site manager team."
              : "Document expiry alerts for vehicles associated with you on your site. Email reminders are sent from 3 days before expiry through the expiry date."}
          </p>
        </div>
        <button
          type="button"
          disabled={!rows.length}
          onClick={exportRows}
          className="rounded-lg bg-btt-navy text-white px-4 py-2 text-sm font-semibold disabled:opacity-40"
        >
          Download report
        </button>
      </div>

      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{err}</div>}

      <div className="grid sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">In window</div>
          <div className="mt-1 text-2xl font-bold text-btt-navy">{data.count || 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Due within 3 days</div>
          <div className="mt-1 text-2xl font-bold text-amber-800">{data.due_soon || 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recently expired</div>
          <div className="mt-1 text-2xl font-bold text-red-700">{data.expired || 0}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ["all", "All"],
          ["due_soon", "Due within 3 days"],
          ["upcoming", "Upcoming"],
          ["expired", "Expired"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`text-xs font-semibold rounded-lg px-3 py-1.5 border ${
              filter === id ? "bg-btt-navy text-white border-btt-navy" : "bg-white text-slate-700 border-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
        {isAm && sites.length > 1 && (
          <select
            className="border rounded-lg px-3 py-1.5 text-sm bg-white"
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
          >
            <option value="">All assigned sites</option>
            {sites.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead className="bg-slate-50 text-left">
              <tr>
                {isAm && <th className="p-3">Site</th>}
                <th className="p-3">Vehicle / entity</th>
                <th className="p-3">Document</th>
                <th className="p-3">Expiry</th>
                <th className="p-3">Days</th>
                <th className="p-3">Status</th>
                {isAm && <th className="p-3">Site manager</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.entity_type}-${r.entity_id}-${r.doc_type}-${i}`} className="border-t">
                  {isAm && (
                    <td className="p-3">
                      <div className="font-medium">{r.client_name || "—"}</div>
                      <div className="text-xs text-slate-500 font-mono">{r.site_code || ""}</div>
                    </td>
                  )}
                  <td className="p-3 font-mono font-medium">{r.registration_number || r.entity_label}</td>
                  <td className="p-3">{r.doc_label}</td>
                  <td className="p-3 whitespace-nowrap">{dateStr(r.expiry_date)}</td>
                  <td className="p-3 tabular-nums">{r.days_before}</td>
                  <td className="p-3">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded ${statusClass(r)}`}>
                      {statusLabel(r)}
                    </span>
                  </td>
                  {isAm && <td className="p-3 text-slate-600">{r.site_manager_names || "—"}</td>}
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={isAm ? 7 : 5} className="p-4 text-slate-500">
                    No document expiries in this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
