import { useEffect, useMemo, useState } from "react";
import api from "../../api";
import ListToolbar from "../../components/ListToolbar";
import { downloadExcel, excelStamp } from "../../utils/exportExcel";
import { matchSearch } from "../../utils/listFilter";

export default function AdminVehicleTypes() {
  const [rows, setRows] = useState([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [passengerCount, setPassengerCount] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("");

  async function load() {
    const { data } = await api.get("/vehicle-types", { params: { all: 1 } });
    setRows(data);
  }

  useEffect(() => {
    load().catch((e) => setErr(e.response?.data?.error || e.message));
  }, []);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (activeFilter === "active" && !r.is_active) return false;
      if (activeFilter === "inactive" && r.is_active) return false;
      return matchSearch(r, search, ["name", "code", "passenger_count"]);
    });
  }, [rows, search, activeFilter]);

  function exportTypes() {
    downloadExcel({
      filename: `vehicle-types-${excelStamp()}.xlsx`,
      sheetName: "VehicleTypes",
      rows: filteredRows,
      columns: [
        { header: "Name", value: (r) => r.name || "" },
        { header: "Code", value: (r) => r.code || "" },
        { header: "Passengers", value: (r) => r.passenger_count ?? "" },
        { header: "Status", value: (r) => (r.is_active ? "Active" : "Inactive") },
      ],
    });
  }

  async function create(e) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const pax = Number(passengerCount);
    if (!Number.isFinite(pax) || pax < 1 || pax > 100) {
      setErr("No. of passengers must be between 1 and 100.");
      return;
    }
    try {
      await api.post("/vehicle-types", {
        name,
        code: code || null,
        passenger_count: pax,
      });
      setName("");
      setCode("");
      setPassengerCount("");
      setMsg("Vehicle type added.");
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function toggleActive(row) {
    setErr("");
    try {
      await api.patch(`/vehicle-types/${row.id}`, { is_active: !row.is_active });
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function rename(row) {
    const next = window.prompt("Vehicle type name", row.name);
    if (!next || !next.trim() || next.trim() === row.name) return;
    setErr("");
    try {
      await api.patch(`/vehicle-types/${row.id}`, { name: next.trim() });
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function editPassengers(row) {
    const next = window.prompt("No. of passengers", row.passenger_count != null ? String(row.passenger_count) : "");
    if (next == null) return;
    const pax = Number(String(next).trim());
    if (!Number.isFinite(pax) || pax < 1 || pax > 100) {
      setErr("No. of passengers must be between 1 and 100.");
      return;
    }
    setErr("");
    try {
      await api.patch(`/vehicle-types/${row.id}`, { passenger_count: pax });
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function remove(row) {
    if (!window.confirm(`Remove or disable "${row.name}"?`)) return;
    setErr("");
    setMsg("");
    try {
      const { data, status } = await api.delete(`/vehicle-types/${row.id}`);
      if (status === 200 && data?.soft_disabled) {
        setMsg(`"${row.name}" is used by vehicles — disabled instead of deleted.`);
      }
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-btt-navy">Vehicle types</h1>
        <p className="text-sm text-slate-600 mt-1">
          These appear in the vehicle type dropdown for Admin and Site Manager. Same name is allowed with a
          different passenger count (e.g. SUV 5 and SUV 3); duplicate name + passengers is blocked. Passengers
          auto-fill when creating a vehicle.
        </p>
      </div>
      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{err}</div>}
      {msg && <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-sm text-green-800">{msg}</div>}

      <form onSubmit={create} className="bg-white rounded-xl border border-slate-200 p-4 grid sm:grid-cols-4 gap-3">
        <input
          className="border rounded-lg px-3 py-2 sm:col-span-2"
          placeholder="New type name * (e.g. Coach)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          className="border rounded-lg px-3 py-2"
          placeholder="Code (optional)"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <input
          className="border rounded-lg px-3 py-2"
          type="number"
          min={1}
          max={100}
          placeholder="Passengers *"
          value={passengerCount}
          onChange={(e) => setPassengerCount(e.target.value.replace(/\D/g, "").slice(0, 3))}
          required
        />
        <button type="submit" className="sm:col-span-4 bg-btt-navy text-white rounded-lg py-2.5 font-medium">
          Add vehicle type
        </button>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <ListToolbar
          title="Vehicle types"
          count={filteredRows.length}
          totalCount={rows.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search name, code, or passengers…"
          filters={[
            {
              key: "active",
              label: "Status",
              value: activeFilter,
              onChange: setActiveFilter,
              options: [
                { value: "", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "inactive", label: "Inactive" },
              ],
            },
          ]}
          onExport={exportTypes}
          exportDisabled={!filteredRows.length}
        />
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Code</th>
              <th className="p-3">Passengers</th>
              <th className="p-3">Status</th>
              <th className="p-3 w-56">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((r) => {
              const active = Boolean(r.is_active);
              return (
              <tr key={r.id} className={`border-t ${active ? "" : "bg-slate-50"}`}>
                <td className="p-3 font-medium">
                  {r.name}
                  {r.passenger_count != null ? (
                    <span className="text-slate-500 font-normal"> · {r.passenger_count} pax</span>
                  ) : null}
                </td>
                <td className="p-3 font-mono text-xs">{r.code || "—"}</td>
                <td className="p-3">{r.passenger_count ?? "—"}</td>
                <td className="p-3">
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-semibold ${
                      active ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                    }`}
                  >
                    {active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="text-btt-navy font-medium hover:underline" onClick={() => rename(r)}>
                      Rename
                    </button>
                    <button
                      type="button"
                      className="text-btt-navy font-medium hover:underline"
                      onClick={() => editPassengers(r)}
                    >
                      Passengers
                    </button>
                    <button type="button" className="text-slate-700 font-medium hover:underline" onClick={() => toggleActive(r)}>
                      {active ? "Set inactive" : "Set active"}
                    </button>
                    <button type="button" className="text-red-700 font-medium hover:underline" onClick={() => remove(r)}>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
              );
            })}
            {!filteredRows.length && (
              <tr>
                <td colSpan={5} className="p-4 text-slate-500">
                  {rows.length ? "No types match your filter." : "No types yet — defaults will appear after first load."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
