import { useEffect, useMemo, useState } from "react";
import api, { mediaUrl } from "../../api";
import DonutChart from "../../components/DonutChart";
import ListToolbar from "../../components/ListToolbar";
import ResizableSplit from "../../components/ResizableSplit";
import {
  DOC_STATUS_LABEL,
  DRIVER_DOC_SECTIONS,
  VEHICLE_DOC_SECTIONS,
} from "../../constants/vehicleDocs";
import { ownershipLabel } from "../../constants/vehicleFields";
import { useLayoutChrome } from "../../layoutChrome";
import { downloadExcel, excelStamp } from "../../utils/exportExcel";
import { matchSearch } from "../../utils/listFilter";
import {
  addYearsMinusOneDay,
  fitnessUploadRequired,
  pucUploadRequired,
} from "../../utils/vehicleReg";

/** One current row per doc_type (prefer is_current, then highest id). */
function uniqueDocsByType(docs) {
  const map = new Map();
  for (const d of docs || []) {
    if (!d) continue;
    const t = String(d.doc_type || "").toUpperCase();
    if (!t) continue;
    const prev = map.get(t);
    if (!prev) {
      map.set(t, d);
      continue;
    }
    const curScore = Number(d.is_current) === 1 ? 1 : 0;
    const prevScore = Number(prev.is_current) === 1 ? 1 : 0;
    if (curScore > prevScore || (curScore === prevScore && Number(d.id) > Number(prev.id))) {
      map.set(t, d);
    }
  }
  return [...map.values()];
}

function isRcCoveredDocType(type, rcCoversFc, rcCoversPuc) {
  const t = String(type || "").toUpperCase();
  if (t === "FC" && rcCoversFc) return true;
  if (t === "PUC" && rcCoversPuc) return true;
  return false;
}

function dateStr(v) {
  if (!v) return "—";
  return String(v).slice(0, 10);
}

export default function AdminVehicleApprovals() {
  const { setSidebarCollapsed, toggleSidebar } = useLayoutChrome();
  const [rows, setRows] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [docs, setDocs] = useState([]);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [docReject, setDocReject] = useState(null); // { id, note }
  const [vehicleRejectOpen, setVehicleRejectOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [search, setSearch] = useState("");
  const [rejectedVehicleCount, setRejectedVehicleCount] = useState(0);

  async function load() {
    const [pending, dash] = await Promise.all([
      api.get("/admin/vehicles/pending-review"),
      api.get("/admin/dashboard/summary").catch(() => ({ data: null })),
    ]);
    setRows(pending.data || []);
    // Queue page cares about work left — not fleet-wide approved totals.
    const byApproval = dash.data?.charts?.by_approval || [];
    const rejected =
      byApproval.find((s) => s.label === "rejected")?.value ??
      dash.data?.totals?.rejected ??
      0;
    setRejectedVehicleCount(Number(rejected) || 0);
  }

  /** Donut for this page: waiting + rejected only (center = waiting count). */
  const queueChart = useMemo(() => {
    const waiting = rows.length;
    const rejected = rejectedVehicleCount;
    const segs = [{ label: "Waiting for review", value: waiting, color: "#d97706" }];
    if (rejected > 0) segs.push({ label: "Rejected", value: rejected, color: "#dc2626" });
    return segs;
  }, [rows.length, rejectedVehicleCount]);
  async function loadDocs(id) {
    if (!id) {
      setDocs([]);
      return [];
    }
    const { data } = await api.get(`/admin/vehicles/${id}/documents`);
    setDocs(data);
    return data || [];
  }

  useEffect(() => {
    load().catch(console.error);
  }, []);
  useEffect(() => {
    setPreviewDoc(null);
    loadDocs(selectedId).catch(console.error);
    setSidebarCollapsed(Boolean(selectedId));
    return () => setSidebarCollapsed(false);
  }, [selectedId, setSidebarCollapsed]);

  useEffect(() => {
    if (!docs.length) {
      setPreviewDoc(null);
      return;
    }
    setPreviewDoc((prev) => {
      if (prev && docs.some((d) => Number(d.id) === Number(prev.id))) {
        return docs.find((d) => Number(d.id) === Number(prev.id)) || prev;
      }
      // Prefer a pending doc that still blocks Approve (driver docs included).
      const pending = docs.find((d) => {
        if (d.status !== "pending" || !d.file_path) return false;
        const t = String(d.doc_type || "").toUpperCase();
        if (t === "OTHER" || t === "FC" || t === "PUC") return false;
        return true;
      });
      return pending || docs.find((d) => d.status === "pending") || docs[0];
    });
  }, [docs]);

  const selected = rows.find((r) => Number(r.id) === Number(selectedId));
  const regForProof = selected?.registered_date || selected?.registration_date || "";
  const fcUploadNeeded = fitnessUploadRequired(regForProof);
  const pucUploadNeeded = pucUploadRequired(regForProof);
  const rcCoversFc = Boolean(regForProof) && !fcUploadNeeded;
  const rcCoversPuc = Boolean(regForProof) && !pucUploadNeeded;

  /** Next checklist item still needing admin action after `afterDocId` (checklist order). */
  function nextPendingPreviewDoc(afterDocId, docsList, { preferUnverified = true } = {}) {
    const unique = uniqueDocsByType(docsList);
    const byType = {};
    for (const d of unique) byType[String(d.doc_type || "").toUpperCase()] = d;

    const ordered = [];
    for (const section of VEHICLE_DOC_SECTIONS) {
      if (isRcCoveredDocType(section.type, rcCoversFc, rcCoversPuc)) continue;
      if (section.type === "OTHER") continue;
      const d = byType[section.type];
      if (d?.file_path) ordered.push(d);
    }
    for (const section of DRIVER_DOC_SECTIONS) {
      const d = byType[section.type];
      if (d?.file_path) ordered.push(d);
    }

    const isCandidate = (d) => {
      if (!d) return false;
      const st = String(d.status || "");
      if (preferUnverified) return st === "pending";
      return st !== "approved";
    };
    const idx = ordered.findIndex((d) => Number(d.id) === Number(afterDocId));
    if (idx >= 0) {
      for (let i = idx + 1; i < ordered.length; i += 1) {
        if (isCandidate(ordered[i])) return ordered[i];
      }
      for (let i = 0; i < idx; i += 1) {
        if (isCandidate(ordered[i])) return ordered[i];
      }
      return null;
    }
    return ordered.find(isCandidate) || null;
  }

  function advancePreviewAfterDocAction(afterDocId, freshDocs) {
    const next = nextPendingPreviewDoc(afterDocId, freshDocs, { preferUnverified: true });
    if (next) {
      setPreviewDoc(next);
      requestAnimationFrame(() => {
        const el = document.getElementById(`approval-doc-${next.doc_type}`);
        el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      return;
    }
    const current = (freshDocs || []).find((d) => Number(d.id) === Number(afterDocId));
    if (current) setPreviewDoc(current);
  }

  const uniqueDocs = useMemo(() => uniqueDocsByType(docs), [docs]);

  /**
   * Uploaded docs that admin must Verify OK before Approve.
   * - One row per doc_type
   * - Skip FC/PUC while RC covers registration age
   * - Skip optional OTHER (upload is optional; do not block vehicle approve)
   */
  const docsNeedingVerify = useMemo(() => {
    return uniqueDocs.filter((d) => {
      const t = String(d.doc_type || "").toUpperCase();
      if (!d.file_path) return false;
      if (isRcCoveredDocType(t, rcCoversFc, rcCoversPuc)) return false;
      if (t === "OTHER") return false;
      return true;
    });
  }, [uniqueDocs, rcCoversFc, rcCoversPuc]);

  const verifiedOkCount = docsNeedingVerify.filter((d) => d.status === "approved").length;
  const pendingVerifyDocs = docsNeedingVerify.filter((d) => d.status !== "approved");
  const allDocsVerifiedOk =
    docsNeedingVerify.length > 0 && pendingVerifyDocs.length === 0;

  const checklistSections = useMemo(() => {
    const vehicleSections = VEHICLE_DOC_SECTIONS.map((section) => {
      if (section.type === "FC" && rcCoversFc) {
        return {
          ...section,
          rcCovered: true,
          optional: true,
          autoExpiry: addYearsMinusOneDay(regForProof, 2),
        };
      }
      if (section.type === "PUC" && rcCoversPuc) {
        return {
          ...section,
          rcCovered: true,
          optional: true,
          autoExpiry: addYearsMinusOneDay(regForProof, 1),
        };
      }
      return section;
    });
    // Always surface uploaded driver docs so Verify OK is reachable on this screen.
    const uploadedTypes = new Set(uniqueDocs.map((d) => String(d.doc_type || "").toUpperCase()));
    const driverSections = DRIVER_DOC_SECTIONS.filter((s) => uploadedTypes.has(s.type)).map((s) => ({
      ...s,
      group: "driver",
    }));
    return [...vehicleSections, ...driverSections];
  }, [regForProof, rcCoversFc, rcCoversPuc, uniqueDocs]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) =>
      matchSearch(r, search, [
        "registration_number",
        "client_name",
        "submitted_by_name",
        "make_model",
        "owner_name",
        "site_code",
      ])
    );
  }, [rows, search]);

  function exportPending() {
    downloadExcel({
      filename: `vehicle-approvals-${excelStamp()}.xlsx`,
      sheetName: "PendingReview",
      rows: filteredRows,
      columns: [
        { header: "Registration", value: (r) => r.registration_number || "" },
        { header: "Site", value: (r) => r.client_name || "" },
        { header: "Submitted by", value: (r) => r.submitted_by_name || "" },
        { header: "Owner", value: (r) => r.owner_name || "" },
        { header: "Type", value: (r) => r.make_model || r.vehicle_type_name || "" },
        { header: "Documents", value: (r) => r.doc_count ?? "" },
        { header: "Pending docs", value: (r) => r.pending_doc_count ?? "" },
        {
          header: "Submitted at",
          value: (r) => (r.submitted_at ? String(r.submitted_at).replace("T", " ").slice(0, 16) : ""),
        },
      ],
    });
  }

  const docsByType = useMemo(() => {
    const map = {};
    for (const d of uniqueDocs) {
      map[String(d.doc_type || "").toUpperCase()] = d;
    }
    return map;
  }, [uniqueDocs]);

  async function approve() {
    if (!selectedId) return;
    if (!allDocsVerifiedOk) {
      setErr("Mark Verify OK on every uploaded document before approving the vehicle.");
      return;
    }
    setErr("");
    setMsg("");
    try {
      await api.post(`/admin/vehicles/${selectedId}/approve`);
      setMsg("Vehicle approved. Site manager can now issue indents for this vehicle.");
      setSelectedId(null);
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function reject() {
    if (!selectedId) return;
    if (!note.trim()) return setErr("Please write a short reason for rejection.");
    setErr("");
    setMsg("");
    try {
      await api.post(`/admin/vehicles/${selectedId}/reject`, { rejection_note: note.trim() });
      setMsg("Vehicle rejected. Site manager can fix and send again.");
      setNote("");
      setVehicleRejectOpen(false);
      setSelectedId(null);
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function approveDoc(docId) {
    setErr("");
    try {
      await api.post(`/admin/vehicles/documents/${docId}/approve`);
      const fresh = await loadDocs(selectedId);
      advancePreviewAfterDocAction(docId, fresh);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function verifyAllPending() {
    const pending = pendingVerifyDocs.filter((d) => d.status === "pending");
    if (!pending.length) return;
    setErr("");
    try {
      for (const d of pending) {
        await api.post(`/admin/vehicles/documents/${d.id}/approve`);
      }
      await loadDocs(selectedId);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
      await loadDocs(selectedId).catch(() => {});
    }
  }

  async function rejectDoc() {
    if (!docReject?.id) return;
    if (!docReject.note?.trim()) return setErr("Write why this document is rejected.");
    const rejectedId = docReject.id;
    setErr("");
    try {
      await api.post(`/admin/vehicles/documents/${rejectedId}/reject`, {
        rejection_note: docReject.note.trim(),
      });
      setDocReject(null);
      const fresh = await loadDocs(selectedId);
      // Same as Verify OK — jump preview/focus to the next pending document.
      advancePreviewAfterDocAction(rejectedId, fresh);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  function closeReview() {
    setSelectedId(null);
    setSidebarCollapsed(false);
  }

  // Full-screen review workspace
  if (selected) {
    return (
      <div className="w-full min-w-0 -m-4 sm:-m-6 min-h-[calc(100dvh-0px)] flex flex-col bg-btt-soft">
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-white border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-btt-navy truncate">
              Review {selected.registration_number}
            </h2>
            <p className="text-xs text-slate-600">
              Checklist 40% · Preview 60% — drag the divider to resize. Left menu is hidden for space.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold text-btt-navy"
              onClick={toggleSidebar}
            >
              Toggle menu
            </button>
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold text-slate-700"
              onClick={closeReview}
            >
              Close review
            </button>
          </div>
        </div>

        {err && (
          <div className="mx-3 sm:mx-4 mt-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
            {err}
          </div>
        )}
        {msg && (
          <div className="mx-3 sm:mx-4 mt-2 p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">
            {msg}
          </div>
        )}

        <div className="flex-1 min-h-0 p-2 sm:p-3">
          <ResizableSplit
            initialLeftPercent={40}
            minLeftPercent={28}
            maxLeftPercent={58}
            className="h-full xl:h-[calc(100dvh-4.5rem)] items-stretch"
            left={
              <div className="h-full min-h-[50vh] xl:min-h-0 overflow-y-auto space-y-3 pr-1">
                <div className="grid sm:grid-cols-2 gap-2 text-xs rounded-xl bg-white border border-slate-200 p-3">
                  <div>
                    <span className="text-slate-500">Site</span>
                    <div className="font-semibold text-sm">
                      {selected.client_name || "—"}
                      {selected.site_code ? ` (${selected.site_code})` : ""}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Ownership</span>
                    <div className="font-semibold text-sm">{ownershipLabel(selected.ownership)}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Owner</span>
                    <div className="font-semibold text-sm">
                      {selected.owner_name || "—"}
                      {selected.owner_phone ? ` · ${selected.owner_phone}` : ""}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Driver</span>
                    <div className="font-semibold text-sm">
                      {selected.driver_name || "—"}
                      {selected.driver_phone ? ` · ${selected.driver_phone}` : ""}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Registered date</span>
                    <div className="font-semibold text-sm">{dateStr(regForProof)}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Engine</span>
                    <div className="font-semibold font-mono">{selected.engine_number || "—"}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Chassis</span>
                    <div className="font-semibold font-mono">{selected.chassis_number || "—"}</div>
                  </div>
                </div>

                {(rcCoversFc || rcCoversPuc) && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    RC Book covers{" "}
                    {[rcCoversFc ? "FC" : null, rcCoversPuc ? "PUC" : null].filter(Boolean).join(" and ")}
                    {" "}for this registration age — separate upload not required for approval.
                  </p>
                )}

                <div className="space-y-2">
                  <h3 className="font-bold text-btt-navy text-sm sticky top-0 bg-btt-soft/95 py-1 z-10">
                    Documents checklist
                  </h3>
                  {checklistSections.map((section) => {
                    const d = docsByType[section.type];
                    const active = previewDoc?.id === d?.id;
                    const vehicleExpiry =
                      section.type === "FC"
                        ? selected.fitness_expiry
                        : section.type === "PUC"
                          ? selected.puc_expiry
                          : null;
                    const coveredExpiry = section.autoExpiry || dateStr(vehicleExpiry);
                    const showDriverHeading =
                      section.group === "driver" &&
                      section.type ===
                        checklistSections.find((s) => s.group === "driver")?.type;
                    return (
                      <div key={section.type}>
                      {showDriverHeading ? (
                        <h3 className="font-bold text-btt-navy text-sm sticky top-0 bg-btt-soft/95 py-1 z-10 mt-2">
                          Driver documents
                        </h3>
                      ) : null}
                      <div
                        id={`approval-doc-${section.type}`}
                        className={`rounded-xl border-2 p-3 bg-white ${
                          active
                            ? "border-btt-blue bg-btt-sky/40"
                            : section.rcCovered && !d
                              ? "border-dashed border-slate-200 bg-slate-50/60"
                              : !d
                                ? section.optional
                                  ? "border-dashed border-slate-200"
                                  : "border-slate-200"
                                : d.status === "approved"
                                  ? "border-green-300 bg-green-50/50"
                                  : d.status === "rejected"
                                    ? "border-red-300 bg-red-50/40"
                                    : "border-amber-200 bg-amber-50/30"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-btt-navy text-sm">
                              {section.title}
                              {section.rcCovered ? (
                                <span className="ml-2 text-[10px] font-semibold text-slate-500 uppercase">
                                  RC covers
                                </span>
                              ) : section.optional ? (
                                <span className="ml-2 text-[10px] font-semibold text-slate-500 uppercase">
                                  Optional
                                </span>
                              ) : null}
                            </div>
                            {d ? (
                              <>
                                <div className="text-xs mt-1 font-medium truncate">{d.original_filename}</div>
                                <div className="text-[11px] mt-0.5 font-semibold text-slate-700">
                                  {DOC_STATUS_LABEL[d.status] || d.status}
                                  {d.expiry_date ? ` · expiry ${dateStr(d.expiry_date)}` : ""}
                                  {section.rcCovered ? " · optional while RC covers" : ""}
                                </div>
                              </>
                            ) : section.rcCovered ? (
                              <div className="text-xs text-slate-600 mt-1">
                                Not required — RC accepted as proof until {coveredExpiry || "—"}.
                                {coveredExpiry ? (
                                  <span className="block mt-0.5 font-medium text-slate-700">
                                    Auto expiry (read-only): {coveredExpiry}
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <div className="text-xs text-slate-500 mt-1">
                                {section.optional ? "Not uploaded (optional)" : "Not uploaded"}
                              </div>
                            )}
                          </div>
                          {d && (
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                className="px-2.5 py-1.5 rounded-lg bg-white border text-xs font-semibold text-btt-navy"
                                onClick={() => setPreviewDoc(d)}
                              >
                                Preview
                              </button>
                              {d.status === "pending" && (
                                <>
                                  <button
                                    type="button"
                                    className="px-2.5 py-1.5 rounded-lg bg-green-700 text-white text-xs font-semibold"
                                    onClick={() => approveDoc(d.id)}
                                  >
                                    Verify OK
                                  </button>
                                  <button
                                    type="button"
                                    className="px-2.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold"
                                    onClick={() => setDocReject({ id: d.id, note: "" })}
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      </div>
                    );
                  })}
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2 sticky bottom-0">
                  {!allDocsVerifiedOk ? (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-2">
                      <p>
                        Click Verify OK on each uploaded document ({verifiedOkCount}/
                        {docsNeedingVerify.length}) before Approve is enabled
                        {rcCoversFc || rcCoversPuc ? " · FC/PUC skipped (RC covers)" : ""}.
                        Verify OK advances the preview to the next pending document.
                      </p>
                      {pendingVerifyDocs.some((d) => d.status === "pending") ? (
                        <button
                          type="button"
                          onClick={verifyAllPending}
                          className="px-2.5 py-1.5 rounded-lg bg-green-700 text-white text-xs font-semibold"
                        >
                          Verify OK on all pending
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={approve}
                      disabled={!allDocsVerifiedOk}
                      className="flex-1 min-w-[120px] bg-green-700 text-white px-3 py-2.5 rounded-xl font-bold text-sm disabled:opacity-40"
                    >
                      Approve vehicle
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setErr("");
                        setNote("");
                        setVehicleRejectOpen(true);
                      }}
                      className="flex-1 min-w-[120px] bg-red-700 text-white px-3 py-2.5 rounded-xl font-bold text-sm"
                    >
                      Reject vehicle
                    </button>
                  </div>
                </div>
              </div>
            }
            right={
              <aside className="h-full min-h-[50vh] xl:min-h-0 rounded-xl border border-slate-200 bg-slate-50 p-2 sm:p-3 flex flex-col w-full min-w-0">
                <div className="shrink-0 flex items-center justify-between gap-2 mb-2">
                  <div className="text-sm font-bold text-btt-navy">Document preview</div>
                  {previewDoc ? (
                    <div className="text-xs text-slate-600 truncate max-w-[60%]">{previewDoc.original_filename}</div>
                  ) : null}
                </div>
                <div className="flex-1 min-h-0 rounded-lg bg-white border overflow-hidden">
                  {previewDoc ? (
                    /\.pdf($|\?)/i.test(previewDoc.original_filename || previewDoc.file_path || "") ? (
                      <iframe
                        title="Document preview"
                        src={mediaUrl(previewDoc.file_path)}
                        className="w-full h-full min-h-[60vh] xl:min-h-0"
                      />
                    ) : (
                      <div className="w-full h-full min-h-[60vh] xl:min-h-0 overflow-auto flex items-center justify-center p-2">
                        <img
                          src={mediaUrl(previewDoc.file_path)}
                          alt={previewDoc.original_filename || "Document"}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                    )
                  ) : (
                    <div className="h-full min-h-[40vh] flex items-center justify-center text-sm text-slate-400">
                      Select Preview on a document in the checklist
                    </div>
                  )}
                </div>
              </aside>
            }
          />
        </div>

        {docReject && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl">
              <h3 className="text-lg font-bold text-btt-navy">Reject this document</h3>
              <p className="text-sm text-slate-600">Write a short reason so the site manager knows what to fix.</p>
              <textarea
                className="w-full border-2 rounded-xl px-3 py-3 text-base"
                rows={3}
                value={docReject.note}
                onChange={(e) => setDocReject({ ...docReject, note: e.target.value })}
                placeholder="Example: Photo is blurry"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button type="button" className="px-4 py-2 rounded-xl border" onClick={() => setDocReject(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl bg-red-700 text-white font-semibold"
                  onClick={rejectDoc}
                >
                  Reject document
                </button>
              </div>
            </div>
          </div>
        )}

        {vehicleRejectOpen && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl">
              <h3 className="text-lg font-bold text-btt-navy">Reject vehicle</h3>
              <p className="text-sm text-slate-600">
                Write a short reason so the site manager knows what to fix for {selected.registration_number}.
              </p>
              <textarea
                className="w-full border-2 rounded-xl px-3 py-3 text-base"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Example: Insurance expired / RC unclear"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl border"
                  onClick={() => {
                    setVehicleRejectOpen(false);
                    setNote("");
                    setErr("");
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl bg-red-700 text-white font-semibold"
                  onClick={reject}
                >
                  Reject vehicle
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-btt-navy">Vehicle approvals</h1>
        <p className="text-sm text-slate-600 mt-1">
          Open a vehicle to review documents full-screen. Checklist and preview use the full width with a
          resizable divider.
        </p>
      </div>
      {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">{msg}</div>}

      <div className="max-w-sm">
        <DonutChart
          title="Approval queue"
          segments={queueChart}
          centerLabel={rows.length}
          centerSubLabel="Waiting"
        />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <ListToolbar
          title="Waiting for your review"
          count={filteredRows.length}
          totalCount={rows.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search registration, client, site manager…"
          onExport={exportPending}
          exportDisabled={!filteredRows.length}
        />
        <ul className="divide-y">
          {filteredRows.map((r) => (
            <li key={r.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-lg text-btt-navy">{r.registration_number}</div>
                  <div className="text-sm text-slate-600 mt-1">
                    By {r.submitted_by_name || "—"} · {r.client_name}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {r.doc_count} document(s) · {r.pending_doc_count} waiting check ·{" "}
                    {r.submitted_at ? String(r.submitted_at).replace("T", " ").slice(0, 16) : ""}
                  </div>
                </div>
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-xl bg-btt-navy text-white font-semibold text-sm"
                  onClick={() => {
                    setSelectedId(r.id);
                    setNote("");
                    setErr("");
                    setMsg("");
                  }}
                >
                  Review documents
                </button>
              </div>
            </li>
          ))}
          {!filteredRows.length && (
            <li className="p-4 text-slate-500 text-sm">
              {rows.length ? "No vehicles match your search." : "No vehicles waiting."}
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
