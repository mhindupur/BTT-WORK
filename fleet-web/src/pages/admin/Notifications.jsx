import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api";

function dateTimeStr(v) {
  if (!v) return "—";
  return String(v).replace("T", " ").slice(0, 19);
}

function typeLabel(type) {
  const t = String(type || "");
  if (t === "vehicle_submitted") return "Vehicle submission";
  if (t === "doc_expiry_reminder") return "Doc expiry";
  if (t === "driver_submitted") return "Driver submission";
  return t || "Notification";
}

export default function AdminNotifications() {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("all"); // all | unread | read
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [busyAll, setBusyAll] = useState(false);

  async function load() {
    const { data } = await api.get("/admin/notifications");
    setRows(data || []);
  }

  useEffect(() => {
    load().catch((e) => setErr(e.response?.data?.error || e.message));
  }, []);

  const filtered = useMemo(() => {
    if (filter === "unread") return rows.filter((n) => !Number(n.is_read));
    if (filter === "read") return rows.filter((n) => Number(n.is_read));
    return rows;
  }, [rows, filter]);

  const unreadCount = rows.filter((n) => !Number(n.is_read)).length;

  async function markRead(id) {
    setBusyId(id);
    setErr("");
    try {
      await api.post(`/admin/notifications/${id}/read`);
      setRows((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function markUnread(id) {
    setBusyId(id);
    setErr("");
    try {
      await api.post(`/admin/notifications/${id}/unread`);
      setRows((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 0 } : n)));
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    setBusyAll(true);
    setErr("");
    try {
      await api.post("/admin/notifications/read-all");
      setRows((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    } finally {
      setBusyAll(false);
    }
  }

  function deepLink(n) {
    if (n.entity_type === "vehicle" && n.entity_id) {
      if (String(n.type || "") === "vehicle_submitted") {
        return "/admin/vehicle-approvals";
      }
      return `/admin/vehicles`;
    }
    if (String(n.type || "") === "doc_expiry_reminder") {
      return "/admin/expiry-reminders";
    }
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-btt-navy">Notifications</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            All admin alerts in one place — vehicle submissions, document expiry reminders, and more.
            Mark items read or unread as needed.
          </p>
        </div>
        <button
          type="button"
          disabled={busyAll || unreadCount === 0}
          onClick={markAllRead}
          className="rounded-lg px-4 py-2 text-sm font-medium bg-btt-navy text-white disabled:opacity-60"
        >
          {busyAll ? "Updating…" : `Mark all read (${unreadCount})`}
        </button>
      </div>

      {err && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{err}</div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { id: "all", label: `All (${rows.length})` },
          { id: "unread", label: `Unread (${unreadCount})` },
          { id: "read", label: `Read (${rows.length - unreadCount})` },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold border ${
              filter === f.id
                ? "bg-btt-navy text-white border-btt-navy"
                : "bg-white text-slate-700 border-slate-200"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <ul className="divide-y">
          {filtered.map((n) => {
            const unread = !Number(n.is_read);
            const link = deepLink(n);
            return (
              <li
                key={n.id}
                className={`p-4 flex flex-wrap gap-3 justify-between items-start ${
                  unread ? "bg-amber-50/60" : "bg-white"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded ${
                        unread ? "bg-amber-200 text-amber-950" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {unread ? "Unread" : "Read"}
                    </span>
                    <span className="text-[11px] font-semibold uppercase text-slate-500">
                      {typeLabel(n.type)}
                    </span>
                    <span className="text-[11px] text-slate-400">{dateTimeStr(n.created_at)}</span>
                  </div>
                  <div className="font-semibold text-btt-navy">{n.title}</div>
                  {n.body ? <div className="text-sm text-slate-700 mt-0.5">{n.body}</div> : null}
                  {link ? (
                    <Link to={link} className="inline-block mt-2 text-xs font-semibold text-btt-accent underline">
                      Open related page
                    </Link>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {unread ? (
                    <button
                      type="button"
                      disabled={busyId === n.id}
                      onClick={() => markRead(n.id)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-60"
                    >
                      Mark read
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === n.id}
                      onClick={() => markUnread(n.id)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-60"
                    >
                      Mark unread
                    </button>
                  )}
                </div>
              </li>
            );
          })}
          {!filtered.length && (
            <li className="p-6 text-sm text-slate-500">No notifications in this view.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
