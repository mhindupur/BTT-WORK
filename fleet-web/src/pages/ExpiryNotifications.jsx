import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { docSectionTitle } from "../constants/vehicleDocs";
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

function vehicleDocsHref({ vehicleId, registrationNumber, docType }) {
  const params = new URLSearchParams();
  if (vehicleId) params.set("vehicleId", String(vehicleId));
  else if (registrationNumber) params.set("q", String(registrationNumber));
  if (docType) params.set("doc", String(docType).toUpperCase());
  const qs = params.toString();
  return qs ? `/sm/vehicles?${qs}` : "/sm/vehicles";
}

export default function ExpiryNotifications({ role }) {
  const isAm = role === "account_manager";
  const isSm = role === "site_manager";
  const [data, setData] = useState({
    items: [],
    count: 0,
    due_soon: 0,
    expired: 0,
    rejected_documents: [],
  });
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");
  const [siteFilter, setSiteFilter] = useState("");

  async function load() {
    const path = isAm ? "/am/notifications" : "/sm/notifications";
    const { data: payload } = await api.get(path, { params: { days: 30 } });
    setData(payload || { items: [], rejected_documents: [] });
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

  const rejectedDocs = data.rejected_documents || [];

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
              : "Expiry and re-upload alerts for your vehicles. Open a vehicle number to view documents and upload replacements."}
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

      {isSm && rejectedDocs.length > 0 ? (
        <section className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3">
          <h2 className="font-bold text-red-950">Documents rejected — re-upload required</h2>
          <p className="text-sm text-red-900/90">
            Admin asked for a clearer or corrected file. Open the vehicle to replace the document.
          </p>
          <ul className="space-y-2">
            {rejectedDocs.map((d) => (
              <li
                key={d.id}
                className="bg-white border border-red-100 rounded-xl p-3 text-sm flex flex-wrap items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-bold text-btt-navy font-mono">{d.registration_number}</div>
                  <div className="mt-0.5 font-semibold text-slate-800">
                    {docSectionTitle(d.doc_type)}
                  </div>
                  <div className="mt-1 text-red-900">
                    <span className="text-xs font-bold uppercase">Reason: </span>
                    {d.rejection_note || "No reason given — please re-upload a clearer file."}
                  </div>
                </div>
                <Link
                  to={vehicleDocsHref({
                    vehicleId: d.vehicle_id,
                    registrationNumber: d.registration_number,
                    docType: d.doc_type,
                  })}
                  className="shrink-0 px-3 py-2 rounded-xl bg-btt-accent text-white text-xs font-bold"
                >
                  Open &amp; re-upload
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
        <div className="px-4 py-3 border-b font-semibold text-btt-navy">
          Document expiry{isSm ? " — open vehicle to renew / upload" : ""}
        </div>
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
                {isSm && <th className="p-3">Action</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const vehicleId = r.vehicle_id || (r.entity_type === "vehicle" ? r.entity_id : null);
                const canOpen = isSm && (vehicleId || r.registration_number);
                return (
                  <tr key={`${r.entity_type}-${r.entity_id}-${r.doc_type}-${i}`} className="border-t">
                    {isAm && (
                      <td className="p-3">
                        <div className="font-medium">{r.client_name || "—"}</div>
                        <div className="text-xs text-slate-500 font-mono">{r.site_code || ""}</div>
                      </td>
                    )}
                    <td className="p-3 font-mono font-medium">
                      {canOpen ? (
                        <Link
                          to={vehicleDocsHref({
                            vehicleId,
                            registrationNumber: r.registration_number,
                            docType: r.doc_type,
                          })}
                          className="text-btt-navy underline decoration-slate-300 hover:decoration-btt-accent"
                        >
                          {r.registration_number || r.entity_label}
                        </Link>
                      ) : (
                        r.registration_number || r.entity_label
                      )}
                    </td>
                    <td className="p-3">{r.doc_label}</td>
                    <td className="p-3 whitespace-nowrap">{dateStr(r.expiry_date)}</td>
                    <td className="p-3 tabular-nums">{r.days_before}</td>
                    <td className="p-3">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${statusClass(r)}`}>
                        {statusLabel(r)}
                      </span>
                    </td>
                    {isAm && <td className="p-3 text-slate-600">{r.site_manager_names || "—"}</td>}
                    {isSm && (
                      <td className="p-3">
                        {canOpen ? (
                          <Link
                            to={vehicleDocsHref({
                              vehicleId,
                              registrationNumber: r.registration_number,
                              docType: r.doc_type,
                            })}
                            className="inline-flex px-2.5 py-1.5 rounded-lg bg-btt-navy text-white text-xs font-semibold"
                          >
                            View / upload
                          </Link>
                        ) : (
                          <span className="text-slate-400 text-xs">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={isAm ? 7 : isSm ? 6 : 5} className="p-4 text-slate-500">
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
