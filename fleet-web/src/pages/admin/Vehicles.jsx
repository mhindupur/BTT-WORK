import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api, { mediaUrl } from "../../api";
import DonutChart from "../../components/DonutChart";
import ListToolbar from "../../components/ListToolbar";
import ResizableSplit from "../../components/ResizableSplit";
import DocumentPreviewPanel, {
  PreviewIconButton,
  previewFromFile,
} from "../../components/DocumentPreviewPanel";
import { RcBookUploadField } from "../../components/RcBookPanel";
import VehicleInfoFields from "../../components/VehicleInfoFields";
import { APPROVAL_STATUS_LABEL, DOC_STATUS_LABEL, VEHICLE_DOC_SECTIONS } from "../../constants/vehicleDocs";
import {
  detailsFromVehicleRow,
  detailsPayload,
  emptyVehicleDetails,
  ownershipLabel,
} from "../../constants/vehicleFields";
import { useLayoutChrome } from "../../layoutChrome";
import { downloadExcel, excelStamp } from "../../utils/exportExcel";
import { matchSearch, uniqueOptions } from "../../utils/listFilter";
import { clientLabel, formatRegInput, isSlaExceeded, normalizeVehicleRegistration } from "../../utils/vehicleReg";

const emptyForm = () => ({
  client_id: "",
  site_manager_id: "",
  vehicle_type_id: "",
  registration_number: "",
  is_active: true,
  ...emptyVehicleDetails(),
});

function smForSite(clients, clientId) {
  const c = clients.find((x) => String(x.id) === String(clientId));
  if (!c?.site_manager_id) return { id: "", label: "No site manager linked to this site" };
  const name = c.site_manager_name || "Site manager";
  const email = c.site_manager_email ? ` — ${c.site_manager_email}` : "";
  return { id: String(c.site_manager_id), label: `${name}${email}` };
}

function docTypeTitle(type) {
  return VEHICLE_DOC_SECTIONS.find((s) => s.type === type)?.title || type;
}

export default function AdminVehicles() {
  const { setSidebarCollapsed } = useLayoutChrome();
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [docPreview, setDocPreview] = useState(null);
  const [editPreview, setEditPreview] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [editing, setEditing] = useState(null);
  const [editErr, setEditErr] = useState("");
  const [editDocs, setEditDocs] = useState([]);
  const [editDocsErr, setEditDocsErr] = useState("");
  const [editDocsBusy, setEditDocsBusy] = useState(false);
  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [gpsVendors, setGpsVendors] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => {
    const q = searchParams.get("q") || searchParams.get("search") || searchParams.get("reg") || "";
    return String(q).trim().toUpperCase();
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [listMsg, setListMsg] = useState("");
  const [listErr, setListErr] = useState("");

  async function load() {
    const [v, c, vt, gv, dash] = await Promise.all([
      api.get("/admin/vehicles"),
      api.get("/clients"),
      api.get("/vehicle-types"),
      api.get("/gps-vendors"),
      api.get("/admin/dashboard/summary").catch(() => ({ data: null })),
    ]);
    setRows(v.data);
    setClients(c.data);
    setVehicleTypes(vt.data);
    setGpsVendors(gv.data);
    setAnalytics(dash.data);
  }

  useEffect(() => {
    load().catch(console.error);
  }, []);

  // Deep-link from Notifications (doc reminders): /admin/vehicles?q=KA05AR5341
  useEffect(() => {
    const q = searchParams.get("q") || searchParams.get("search") || searchParams.get("reg") || "";
    const next = String(q).trim().toUpperCase();
    if (next) setSearch(next);
  }, [searchParams]);

  const formSm = useMemo(() => smForSite(clients, form.client_id), [clients, form.client_id]);
  const editSm = useMemo(
    () => smForSite(clients, editing?.client_id),
    [clients, editing?.client_id]
  );

  const siteOptions = useMemo(
    () =>
      uniqueOptions(rows, (r) => (r.site_code ? `${r.client_name} (${r.site_code})` : r.client_name), {
        emptyLabel: "All sites",
      }),
    [rows]
  );

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      const active = !(r.is_active === 0 || r.is_active === false);
      if (activeFilter === "active" && !active) return false;
      if (activeFilter === "inactive" && active) return false;
      if (statusFilter && r.approval_status !== statusFilter) return false;
      if (siteFilter) {
        const label = r.site_code ? `${r.client_name} (${r.site_code})` : r.client_name;
        if (label !== siteFilter) return false;
      }
      return matchSearch(r, search, [
        "registration_number",
        "vehicle_serial",
        "client_name",
        "site_code",
        "owner_name",
        "owner_phone",
        "ownership",
        "engine_number",
        "chassis_number",
        "site_manager_names",
        "vehicle_type_name",
        "make_model",
        "approval_status",
      ]);
    });
  }, [rows, search, statusFilter, siteFilter, activeFilter]);

  function exportVehicles() {
    downloadExcel({
      filename: `vehicles-${excelStamp()}.xlsx`,
      sheetName: "Vehicles",
      rows: filteredRows,
      columns: [
        { header: "Registration", value: (r) => r.registration_number },
        { header: "Serial", value: (r) => r.vehicle_serial || "" },
        { header: "Type", value: (r) => r.vehicle_type_name || r.make_model || "" },
        { header: "Year", value: (r) => r.manufacture_year || "" },
        { header: "Ownership", value: (r) => ownershipLabel(r.ownership) },
        {
          header: "Approval",
          value: (r) => APPROVAL_STATUS_LABEL[r.approval_status] || r.approval_status || "",
        },
        {
          header: "Active",
          value: (r) => (r.is_active === 0 || r.is_active === false ? "Inactive" : "Active"),
        },
        { header: "Site", value: (r) => r.client_name || "" },
        { header: "Site code", value: (r) => r.site_code || "" },
        { header: "Owner", value: (r) => r.owner_name || "" },
        { header: "Owner phone", value: (r) => r.owner_phone || "" },
        { header: "Site manager", value: (r) => r.site_manager_names || "" },
        { header: "Engine", value: (r) => r.engine_number || "" },
        { header: "Chassis", value: (r) => r.chassis_number || "" },
        { header: "Fuel", value: (r) => r.fuel_type || "" },
        { header: "Seating", value: (r) => r.seating_capacity || "" },
      ],
    });
  }

  function onSiteChange(clientId, setState, current) {
    const sm = smForSite(clients, clientId);
    setState({
      ...current,
      client_id: clientId,
      site_manager_id: sm.id,
    });
  }

  async function create(e) {
    e.preventDefault();
    setFormErr("");
    const reg = normalizeVehicleRegistration(form.registration_number);
    if (!reg) {
      setFormErr("Enter vehicle number in CAPS without hyphen, e.g. KA01MM1234");
      return;
    }
    const sm = smForSite(clients, form.client_id);
    try {
      await api.post("/admin/vehicles", {
        client_id: Number(form.client_id),
        registration_number: reg,
        vehicle_type_id: form.vehicle_type_id === "" ? null : Number(form.vehicle_type_id),
        site_manager_id: sm.id ? Number(sm.id) : null,
        is_active: form.is_active !== false,
        ...detailsPayload(form),
      });
      setForm(emptyForm());
      setDocPreview(null);
      setShowAdd(false);
      setFormErr("");
      load();
    } catch (ex) {
      setFormErr(ex.response?.data?.error || ex.message);
    }
  }

  async function loadEditDocs(vehicleId) {
    if (!vehicleId) {
      setEditDocs([]);
      return;
    }
    const { data } = await api.get(`/admin/vehicles/${vehicleId}/documents`);
    setEditDocs(Array.isArray(data) ? data : []);
  }

  function previewSavedDoc(doc) {
    if (!doc?.file_path) return;
    setEditPreview(
      previewFromFile(null, docTypeTitle(doc.doc_type), mediaUrl(doc.file_path))
    );
  }

  async function openEdit(row) {
    setEditErr("");
    setEditDocsErr("");
    setEditPreview(null);
    setEditDocs([]);
    const sm = smForSite(clients, row.client_id);
    setEditing({
      id: row.id,
      client_id: String(row.client_id),
      site_manager_id: sm.id || (row.site_manager_id != null ? String(row.site_manager_id) : ""),
      vehicle_type_id: row.vehicle_type_id != null ? String(row.vehicle_type_id) : "",
      registration_number: formatRegInput(row.registration_number),
      vehicle_serial: row.vehicle_serial || "",
      is_active: row.is_active !== 0 && row.is_active !== false,
      ...detailsFromVehicleRow(row),
    });
    try {
      await loadEditDocs(row.id);
    } catch (ex) {
      setEditDocsErr(ex.response?.data?.error || ex.message || "Failed to load documents");
    }
  }

  async function uploadEditDoc(docType, file, expiry = "") {
    if (!editing?.id || !file) return;
    setEditDocsBusy(true);
    setEditDocsErr("");
    try {
      const fd = new FormData();
      fd.append("file", file, file.name || `${docType}.bin`);
      fd.append("doc_type", docType);
      if (expiry) fd.append("expiry_date", expiry);
      const { data } = await api.post(`/admin/vehicles/${editing.id}/documents`, fd);
      await loadEditDocs(editing.id);
      if (data?.file_path) {
        setEditPreview(
          previewFromFile(null, docTypeTitle(data.doc_type || docType), mediaUrl(data.file_path))
        );
      }
    } catch (ex) {
      setEditDocsErr(ex.response?.data?.error || ex.message || "Upload failed");
    } finally {
      setEditDocsBusy(false);
    }
  }

  async function toggleVehicleActive(row) {
    const active = !(row.is_active === 0 || row.is_active === false);
    setListErr("");
    setListMsg("");
    try {
      await api.patch(`/admin/vehicles/${row.id}`, { is_active: active ? 0 : 1 });
      setListMsg(
        `${row.registration_number} marked ${active ? "inactive" : "active"}. Inactive vehicles are hidden from site managers.`
      );
      await load();
    } catch (ex) {
      setListErr(ex.response?.data?.error || ex.message);
    }
  }

  async function removeVehicle(row) {
    if (
      !window.confirm(
        `Delete vehicle ${row.registration_number}? If it has indent history it will be deactivated instead.`
      )
    ) {
      return;
    }
    setListErr("");
    setListMsg("");
    try {
      const res = await api.delete(`/admin/vehicles/${row.id}`);
      if (res.status === 200 && res.data?.soft_disabled) {
        setListMsg(res.data.message || `${row.registration_number} deactivated (in use).`);
      } else {
        setListMsg(`${row.registration_number} deleted.`);
      }
      await load();
    } catch (ex) {
      setListErr(ex.response?.data?.error || ex.message);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    setEditErr("");
    const reg = normalizeVehicleRegistration(editing.registration_number);
    if (!reg) {
      setEditErr("Enter vehicle number in CAPS without hyphen, e.g. KA01MM1234");
      return;
    }
    const sm = smForSite(clients, editing.client_id);
    try {
      await api.patch(`/admin/vehicles/${editing.id}`, {
        client_id: Number(editing.client_id),
        registration_number: reg,
        vehicle_type_id: editing.vehicle_type_id === "" ? null : Number(editing.vehicle_type_id),
        site_manager_id: sm.id ? Number(sm.id) : null,
        is_active: editing.is_active !== false,
        ...detailsPayload(editing),
      });
      setEditing(null);
      setEditPreview(null);
      load();
    } catch (ex) {
      setEditErr(ex.response?.data?.error || ex.message);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-btt-navy">Vehicles</h1>
          <p className="text-sm text-slate-600 mt-1">
            All vehicles are listed below. Site managers normally submit vehicles for review — use{" "}
            <a className="text-btt-navy font-medium underline" href="/admin/vehicle-approvals">
              Vehicle approvals
            </a>
            . Use <strong>Add vehicle</strong> only when admin needs to add one.
          </p>
        </div>
        <button
          type="button"
          className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium ${
            showAdd ? "border border-slate-300 bg-white text-slate-700" : "bg-btt-navy text-white"
          }`}
          onClick={() => {
            setShowAdd((v) => {
              const next = !v;
              setSidebarCollapsed(next);
              if (!next) {
                setForm(emptyForm());
                setDocPreview(null);
              } else {
                setDocPreview(null);
              }
              return next;
            });
            setFormErr("");
          }}
          aria-expanded={showAdd}
        >
          {showAdd ? "Hide add form" : "Add vehicle"}
        </button>
      </div>

      {analytics ? (
        <section className="mb-6 space-y-3">
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wide">
            Compliance &amp; site distribution
          </h2>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            <DonutChart
              title="Vehicles by site"
              segments={analytics.charts?.by_client || []}
            />
            {[
              ["Insurance expiry", analytics.expiry?.insurance],
              ["Fitness expiry", analytics.expiry?.fitness],
              ["Road tax expiry", analytics.expiry?.road_tax],
              ["PUC expiry", analytics.expiry?.puc],
              ["Permit expiry", analytics.expiry?.permit],
            ].map(([title, bucket]) => (
              <DonutChart
                key={title}
                title={title}
                segments={[
                  { label: "Valid", value: bucket?.valid || 0, color: "#16a34a" },
                  { label: "Expired", value: bucket?.expired || 0, color: "#ea580c" },
                  { label: "Date missing", value: bucket?.missing || 0, color: "#94a3b8" },
                ]}
              />
            ))}
          </div>
        </section>
      ) : null}

      {showAdd && (
        <div className="mb-6">
          <ResizableSplit
            initialLeftPercent={40}
            left={
              <form
                onSubmit={create}
                className="bg-white p-4 rounded-xl border border-slate-200 space-y-4 shadow-sm min-w-0 h-full"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-btt-navy">New vehicle</div>
                  <button
                    type="button"
                    className="text-xs font-semibold text-btt-navy underline"
                    onClick={() => setSidebarCollapsed((v) => !v)}
                  >
                    Toggle left menu
                  </button>
                </div>
                <p className="text-sm text-slate-600">
                  Vehicle number in CAPS with no hyphen, e.g.{" "}
                  <span className="font-mono font-semibold">KA01MM1234</span>. Drag the divider to resize
                  the RC preview.
                </p>

                <RcBookUploadField value={form} onChange={setForm} onShowPreview={setDocPreview} />

                <div className="grid md:grid-cols-2 gap-3">
                  <select
                    className="border rounded-lg px-3 py-2"
                    value={form.client_id}
                    onChange={(e) => onSiteChange(e.target.value, setForm, form)}
                    required
                  >
                    <option value="">Site *</option>
                    {clients
                      .filter((c) => !(c.is_active === 0 || c.is_active === false))
                      .map((c) => (
                      <option key={c.id} value={c.id}>
                        {clientLabel(c)}
                      </option>
                    ))}
                  </select>

                  <div className="border rounded-lg px-3 py-2 bg-slate-50 text-sm text-slate-700">
                    <div className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">
                      Site manager
                    </div>
                    <div className="mt-0.5">
                      {form.client_id ? formSm.label : "Select a site to load site manager"}
                    </div>
                  </div>
                </div>

                <label className="block">
                  <span className="text-sm font-medium text-slate-700">Vehicle number (Reg No) *</span>
                  <input
                    className="mt-1 w-full border rounded-lg px-3 py-2 font-mono uppercase"
                    placeholder="KA01MM1234"
                    value={form.registration_number}
                    onChange={(e) => setForm({ ...form, registration_number: formatRegInput(e.target.value) })}
                    required
                  />
                </label>

                <VehicleInfoFields
                  value={form}
                  onChange={setForm}
                  vehicleTypes={vehicleTypes}
                  gpsVendors={gpsVendors}
                  onShowPreview={setDocPreview}
                />

                {formErr && <p className="text-red-600 text-sm">{formErr}</p>}
                <div className="flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    className="px-4 py-2 rounded-lg border border-slate-300"
                    onClick={() => {
                      setShowAdd(false);
                      setForm(emptyForm());
                      setDocPreview(null);
                      setFormErr("");
                      setSidebarCollapsed(false);
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="bg-btt-navy text-white rounded-lg py-2 px-4 font-medium">
                    Save vehicle
                  </button>
                </div>
              </form>
            }
            right={<DocumentPreviewPanel preview={docPreview} />}
          />
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <ListToolbar
          title="All vehicles"
          count={filteredRows.length}
          totalCount={rows.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search registration, serial, owner, chassis, type…"
          filters={[
            {
              key: "status",
              label: "Status",
              value: statusFilter,
              onChange: setStatusFilter,
              options: [
                { value: "", label: "All statuses" },
                { value: "approved", label: "Approved" },
                { value: "pending_review", label: "Pending review" },
                { value: "draft", label: "Draft" },
                { value: "rejected", label: "Rejected" },
              ],
            },
            {
              key: "site",
              label: "Site",
              value: siteFilter,
              onChange: setSiteFilter,
              options: siteOptions,
            },
            {
              key: "active",
              label: "Active",
              value: activeFilter,
              onChange: setActiveFilter,
              options: [
                { value: "", label: "All (active + inactive)" },
                { value: "active", label: "Active" },
                { value: "inactive", label: "Inactive" },
              ],
            },
          ]}
          onExport={exportVehicles}
          exportDisabled={!filteredRows.length}
        />
        <div className="px-4 py-2 border-b bg-white text-xs text-slate-600">
          <span className="font-semibold text-amber-800">Amber</span> = pending review ·{" "}
          <span className="font-semibold text-orange-800">Orange</span> = over SLA age ·{" "}
          Inactive vehicles are hidden from site managers
        </div>
        {listErr && (
          <div className="mx-4 mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {listErr}
          </div>
        )}
        {listMsg && (
          <div className="mx-4 mt-3 p-3 rounded-lg bg-green-50 border border-green-200 text-sm text-green-800">
            {listMsg}
          </div>
        )}
        <table className="w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="text-left p-3">Reg</th>
              <th className="text-left p-3">Serial</th>
              <th className="text-left p-3">Type / year</th>
              <th className="text-left p-3">Ownership</th>
              <th className="text-left p-3">Approval</th>
              <th className="text-left p-3">Active</th>
              <th className="text-left p-3">Site</th>
              <th className="text-left p-3">Owner</th>
              <th className="text-left p-3">Site manager</th>
              <th className="text-left p-3 w-40"> </th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((v) => {
              const pending = v.approval_status === "pending_review";
              const rejected = v.approval_status === "rejected";
              const slaOver = isSlaExceeded(v);
              const active = !(v.is_active === 0 || v.is_active === false);
              return (
                <tr
                  key={v.id}
                  className={`border-t border-slate-100 ${
                    !active
                      ? "bg-slate-50 opacity-90"
                      : slaOver
                        ? "bg-orange-100 ring-1 ring-inset ring-orange-300"
                        : pending
                          ? "bg-amber-50 ring-1 ring-inset ring-amber-200"
                          : rejected
                            ? "bg-red-50/60"
                            : ""
                  }`}
                >
                  <td className="p-3 font-mono font-medium">
                    {v.registration_number}
                    {slaOver ? (
                      <span className="ml-2 inline-block align-middle px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-orange-600 text-white">
                        Over SLA age
                      </span>
                    ) : null}
                    {pending ? (
                      <span className="ml-2 inline-block align-middle px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-500 text-white">
                        Review pending
                      </span>
                    ) : null}
                  </td>
                  <td className="p-3 font-mono text-xs">{v.vehicle_serial || "—"}</td>
                  <td className="p-3">
                    {v.vehicle_type_name || v.make_model || "—"}
                    {v.manufacture_year ? ` · ${v.manufacture_year}` : ""}
                    {v.seating_capacity ? ` · ${v.seating_capacity}s` : ""}
                  </td>
                  <td className="p-3">{ownershipLabel(v.ownership)}</td>
                  <td className="p-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${
                        pending
                          ? "bg-amber-200 text-amber-950"
                          : v.approval_status === "approved"
                            ? "bg-green-100 text-green-800"
                            : rejected
                              ? "bg-red-100 text-red-800"
                              : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {v.approval_status === "pending_review"
                        ? "Pending review"
                        : v.approval_status || "—"}
                    </span>
                  </td>
                  <td className="p-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${
                        active ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                      }`}
                    >
                      {active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="p-3">
                    {v.client_name}
                    {v.site_code ? ` (${v.site_code})` : ""}
                  </td>
                  <td className="p-3">
                    {v.owner_name} {v.owner_phone ? `· ${v.owner_phone}` : ""}
                  </td>
                  <td className="p-3 text-slate-600">{v.site_manager_names || "—"}</td>
                  <td className="p-3">
                    <div className="flex flex-col gap-1 items-start">
                      <button
                        type="button"
                        onClick={() => openEdit(v)}
                        className="text-btt-navy font-medium hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleVehicleActive(v)}
                        className="text-slate-700 font-medium hover:underline"
                      >
                        {active ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeVehicle(v)}
                        className="text-red-700 font-medium hover:underline"
                      >
                        Delete
                      </button>
                      {pending ? (
                        <a
                          href="/admin/vehicle-approvals"
                          className="text-amber-800 font-semibold hover:underline text-xs"
                        >
                          Open approvals
                        </a>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!filteredRows.length && (
              <tr>
                <td colSpan={10} className="p-4 text-slate-500">
                  {rows.length
                    ? "No vehicles match your search."
                    : "No vehicles yet. Click Add vehicle to create one."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-6xl w-full h-[90vh] flex flex-col overflow-hidden p-6 gap-4">
            <div className="flex justify-between items-start gap-2 shrink-0">
              <h2 className="text-lg font-bold text-btt-navy">Edit vehicle</h2>
              <button
                type="button"
                className="text-slate-500 hover:text-slate-800"
                onClick={() => {
                  setEditing(null);
                  setEditPreview(null);
                  setEditDocs([]);
                  setEditDocsErr("");
                }}
              >
                ✕
              </button>
            </div>

            <div className="flex-1 min-h-0">
              <ResizableSplit
                initialLeftPercent={52}
                left={
                  <form
                    onSubmit={saveEdit}
                    className="space-y-4 min-w-0 h-full overflow-y-auto pr-1"
                  >
                    <RcBookUploadField
                      value={editing}
                      onChange={setEditing}
                      onShowPreview={setEditPreview}
                    />
                    <select
                      className="w-full border rounded-lg px-3 py-2"
                      value={editing.client_id}
                      onChange={(e) => onSiteChange(e.target.value, setEditing, editing)}
                      required
                    >
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {clientLabel(c)}
                          {c.is_active === 0 || c.is_active === false ? " (inactive)" : ""}
                        </option>
                      ))}
                    </select>

                    <div className="border rounded-lg px-3 py-2 bg-slate-50 text-sm text-slate-700">
                      <div className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">
                        Site manager
                      </div>
                      <div className="mt-0.5">{editSm.label}</div>
                    </div>

                    <label className="block">
                      <span className="text-sm font-medium text-slate-700">Vehicle number *</span>
                      <input
                        className="mt-1 w-full border rounded-lg px-3 py-2 font-mono uppercase"
                        value={editing.registration_number}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            registration_number: formatRegInput(e.target.value),
                          })
                        }
                      />
                    </label>
                    {editing.vehicle_serial ? (
                      <p className="text-sm text-slate-600">
                        Serial:{" "}
                        <span className="font-mono font-semibold">{editing.vehicle_serial}</span>
                      </p>
                    ) : null}

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-btt-navy">Uploaded documents</div>
                        <span className="text-xs text-slate-500">
                          {editDocs.length
                            ? `${editDocs.length} current file(s)`
                            : "None yet — upload below"}
                        </span>
                      </div>
                      {editDocsErr ? <p className="text-sm text-red-600">{editDocsErr}</p> : null}
                      {editDocs.length ? (
                        <ul className="space-y-2">
                          {editDocs.map((d) => (
                            <li
                              key={d.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-slate-800">
                                  {docTypeTitle(d.doc_type)}
                                </div>
                                <div className="text-xs text-slate-500 truncate" title={d.original_filename}>
                                  {d.original_filename}
                                  {d.expiry_date
                                    ? ` · exp ${String(d.expiry_date).slice(0, 10)}`
                                    : ""}
                                  {d.status
                                    ? ` · ${DOC_STATUS_LABEL[d.status] || d.status}`
                                    : ""}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <PreviewIconButton
                                  title={`Preview ${docTypeTitle(d.doc_type)}`}
                                  onClick={() => previewSavedDoc(d)}
                                />
                                <a
                                  href={mediaUrl(d.file_path)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-xs font-semibold text-btt-navy underline"
                                >
                                  Open
                                </a>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-500">
                          No saved documents for this vehicle yet.
                        </p>
                      )}
                      <div className="grid sm:grid-cols-2 gap-2 pt-1">
                        {VEHICLE_DOC_SECTIONS.filter((s) => !s.optional).map((s) => (
                          <label
                            key={s.type}
                            className="block rounded-lg border border-dashed border-slate-300 bg-white px-2 py-2 text-xs"
                          >
                            <span className="font-semibold text-slate-700">
                              Replace / upload {s.title}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                              className="mt-1 block w-full text-[11px]"
                              disabled={editDocsBusy}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (!file) return;
                                const expiry =
                                  s.needsExpiry && s.vehicleDateField
                                    ? String(editing[s.vehicleDateField] || "").slice(0, 10)
                                    : "";
                                uploadEditDoc(s.type, file, expiry).catch(console.error);
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <VehicleInfoFields
                      value={editing}
                      onChange={setEditing}
                      vehicleTypes={vehicleTypes}
                      gpsVendors={gpsVendors}
                      dense
                      onShowPreview={setEditPreview}
                    />

                    {editErr && <p className="text-red-600 text-sm">{editErr}</p>}
                    <div className="flex gap-2 justify-end sticky bottom-0 bg-white pt-2 pb-1">
                      <button
                        type="button"
                        className="px-4 py-2 rounded-lg border border-slate-300"
                        onClick={() => {
                          setEditing(null);
                          setEditPreview(null);
                          setEditDocs([]);
                          setEditDocsErr("");
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-btt-navy text-white font-medium"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                }
                right={
                  <DocumentPreviewPanel
                    preview={editPreview}
                    emptyHint="Click Preview on an uploaded document, or choose a file on the left to view it here."
                  />
                }
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
