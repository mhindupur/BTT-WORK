import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api, { mediaUrl } from "../../api";
import DocUploadCard from "../../components/DocUploadCard";
import ListToolbar from "../../components/ListToolbar";
import ResizableSplit from "../../components/ResizableSplit";
import DocumentPreviewPanel from "../../components/DocumentPreviewPanel";
import { RcBookUploadField } from "../../components/RcBookPanel";
import VehicleInfoFields from "../../components/VehicleInfoFields";
import {
  COMPLIANCE_UPLOAD_SPECS,
  DRIVER_DOC_UPLOAD_SPECS,
  detailsPayload,
  emptyVehicleDetails,
} from "../../constants/vehicleFields";
import { useLayoutChrome } from "../../layoutChrome";
import { downloadExcel, excelStamp } from "../../utils/exportExcel";
import { isExpiryAfterToday } from "../../utils/dateRules";
import { useAuth } from "../../authContext";
import {
  effectiveSlaYears,
  fitnessUploadRequired,
  formatRegInput,
  isSlaExceeded,
  normalizeVehicleRegistration,
  pucUploadRequired,
} from "../../utils/vehicleReg";
import {
  APPROVAL_STATUS_LABEL,
  DRIVER_DOC_SECTIONS,
  OPTIONAL_DOC_SECTIONS,
  PRIMARY_DOC_SECTIONS,
  VEHICLE_DOC_SECTIONS,
} from "../../constants/vehicleDocs";

/** All sections the SM document wizard can open (vehicle + driver + optional). */
const SM_UPLOAD_SECTIONS = [
  ...PRIMARY_DOC_SECTIONS,
  ...DRIVER_DOC_SECTIONS,
  ...OPTIONAL_DOC_SECTIONS,
];

const STATUS_BADGE = {
  draft: "bg-slate-100 text-slate-800",
  pending_review: "bg-amber-100 text-amber-950",
  approved: "bg-green-100 text-green-900",
  rejected: "bg-red-100 text-red-900",
};

const emptyForm = () => ({
  registration_number: "",
  vehicle_type_id: "",
  ...emptyVehicleDetails(),
});

function dateStr(v) {
  if (!v) return "";
  return String(v).slice(0, 10);
}

/** Must live outside SmVehicles — defining it inside remounts inputs on every keystroke and steals focus. */
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function matchesSearch(r, q) {
  if (!q) return true;
  const hay = [
    r.registration_number,
    r.vehicle_serial,
    r.owner_name,
    r.ownership,
    r.engine_number,
    r.chassis_number,
    r.make_model,
    r.vehicle_type_name,
    r.approval_status,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export default function SmVehicles() {
  const { user } = useAuth();
  const { setSidebarCollapsed } = useLayoutChrome();
  const [searchParams, setSearchParams] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(() => emptyForm());
  const [docPreview, setDocPreview] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [docs, setDocs] = useState([]);
  const [docHistory, setDocHistory] = useState([]);
  const [expiryByType, setExpiryByType] = useState({});
  const [uploadingType, setUploadingType] = useState(null);
  const [docStep, setDocStep] = useState(0);
  const [includeOptional, setIncludeOptional] = useState(false);
  /** From Notifications deep-link: open this doc type in the wizard. */
  const [focusDocType, setFocusDocType] = useState("");
  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [gpsVendors, setGpsVendors] = useState([]);
  const [search, setSearch] = useState("");
  /** all | rejected | under_review */
  const [listTab, setListTab] = useState("all");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [reactivateOffer, setReactivateOffer] = useState(null);
  // Survives any accidental form-state File wipes until save completes.
  const pendingFilesRef = useRef({});

  const selected = rows.find((r) => Number(r.id) === Number(selectedId));
  const regForProof = selected?.registered_date || selected?.registration_date || "";
  const requiredDocSections = useMemo(() => {
    return PRIMARY_DOC_SECTIONS.filter((s) => {
      if (s.type === "FC" && regForProof && !fitnessUploadRequired(regForProof)) return false;
      if (s.type === "PUC" && regForProof && !pucUploadRequired(regForProof)) return false;
      return true;
    });
  }, [regForProof]);

  const activeSections = useMemo(
    () => [
      ...requiredDocSections,
      ...DRIVER_DOC_SECTIONS,
      ...(includeOptional ? OPTIONAL_DOC_SECTIONS : []),
    ],
    [includeOptional, requiredDocSections]
  );

  /** Site SLA from login profile, with fleet row fallback if /me is stale. */
  const siteSlaYears = useMemo(() => {
    if (user?.sla_max_age_years != null && user.sla_max_age_years !== "") {
      return effectiveSlaYears(user.sla_max_age_years);
    }
    const fromRow = rows.find((r) => r.sla_max_age_years != null && r.sla_max_age_years !== "");
    return effectiveSlaYears(fromRow?.sla_max_age_years);
  }, [user?.sla_max_age_years, rows]);

  async function load() {
    const { data } = await api.get("/sm/vehicles/mine");
    setRows(data);
  }
  async function loadDocs(id) {
    if (!id) {
      setDocs([]);
      setDocHistory([]);
      return;
    }
    const [cur, hist] = await Promise.all([
      api.get(`/sm/vehicles/${id}/documents`),
      api.get(`/sm/vehicles/${id}/documents`, { params: { history: 1 } }),
    ]);
    setDocs(cur.data);
    setDocHistory(hist.data);
  }

  useEffect(() => {
    load().catch(console.error);
    Promise.all([api.get("/vehicle-types"), api.get("/gps-vendors")])
      .then(([vt, gv]) => {
        setVehicleTypes(vt.data);
        setGpsVendors(gv.data);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    loadDocs(selectedId).catch(console.error);
    setDocStep(0);
    setIncludeOptional(false);
  }, [selectedId]);

  /** Open vehicle + doc wizard from Notifications: /sm/vehicles?vehicleId=…&doc=INS */
  useEffect(() => {
    if (!rows.length) return;
    const vid = searchParams.get("vehicleId") || searchParams.get("id");
    const regQ = String(searchParams.get("q") || searchParams.get("reg") || "")
      .trim()
      .toUpperCase();
    const doc = String(searchParams.get("doc") || "")
      .trim()
      .toUpperCase();
    if (!vid && !regQ) return;

    let target = null;
    if (vid) target = rows.find((r) => Number(r.id) === Number(vid));
    if (!target && regQ) {
      const want = normalizeVehicleRegistration(regQ) || regQ;
      target = rows.find((r) => {
        const reg =
          normalizeVehicleRegistration(r.registration_number) ||
          String(r.registration_number || "").toUpperCase();
        return (
          reg === want ||
          reg.includes(regQ) ||
          String(r.registration_number || "").toUpperCase() === regQ
        );
      });
    }
    if (!target) return;

    setShowAdd(false);
    setSelectedId(Number(target.id));
    if (doc) setFocusDocType(doc);
    setSearch(String(target.registration_number || regQ).toUpperCase());
    // Consume deep-link params so refresh does not keep re-selecting.
    setSearchParams({}, { replace: true });
  }, [rows, searchParams, setSearchParams]);

  const canEditDocs =
    selected && ["draft", "rejected", "pending_review", "approved"].includes(selected.approval_status);

  useEffect(() => {
    if (!selected) {
      setExpiryByType({});
      return;
    }
    const next = {};
    for (const s of [...VEHICLE_DOC_SECTIONS, ...DRIVER_DOC_SECTIONS]) {
      if (!s.needsExpiry) continue;
      const fromDoc = docs.find((d) => d.doc_type === s.type);
      const fromVehicle = s.vehicleDateField ? selected[s.vehicleDateField] : null;
      next[s.type] = dateStr(fromDoc?.expiry_date || fromVehicle || "");
    }
    setExpiryByType(next);
  }, [selectedId, selected?.id, docs]);

  const docsByType = useMemo(() => {
    const map = {};
    for (const d of docs) {
      if (!map[d.doc_type]) map[d.doc_type] = d;
    }
    return map;
  }, [docs]);

  const q = search.trim().toLowerCase();
  function hasRejectedDocsOnVehicle(r) {
    return Number(r?.rejected_doc_count || 0) > 0;
  }

  /** Vehicle-level reject OR any current document rejected (even while pending_review). */
  function needsRejectionAction(r) {
    return r.approval_status === "rejected" || hasRejectedDocsOnVehicle(r);
  }

  const approvedRows = useMemo(
    () => rows.filter((r) => r.approval_status === "approved" && matchesSearch(r, q)),
    [rows, q]
  );
  /** Waiting on admin — no rejected documents outstanding. */
  const pendingReviewRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.approval_status === "pending_review" &&
          !hasRejectedDocsOnVehicle(r) &&
          matchesSearch(r, q)
      ),
    [rows, q]
  );
  /** Rejected vehicle and/or rejected documents that SM must fix. */
  const rejectedRows = useMemo(
    () => rows.filter((r) => needsRejectionAction(r) && matchesSearch(r, q)),
    [rows, q]
  );
  const allTabRows = useMemo(
    () => rows.filter((r) => matchesSearch(r, q)),
    [rows, q]
  );
  const tabRows =
    listTab === "rejected"
      ? rejectedRows
      : listTab === "under_review"
        ? pendingReviewRows
        : allTabRows;

  function exportApproved() {
    downloadExcel({
      filename: `my-approved-vehicles-${excelStamp()}.xlsx`,
      sheetName: "ApprovedVehicles",
      rows: approvedRows,
      columns: [
        { header: "Registration", value: (r) => r.registration_number || "" },
        { header: "Serial", value: (r) => r.vehicle_serial || "" },
        { header: "Type", value: (r) => r.vehicle_type_name || r.make_model || "" },
        { header: "Owner", value: (r) => r.owner_name || "" },
        { header: "Owner phone", value: (r) => r.owner_phone || "" },
        { header: "Status", value: (r) => APPROVAL_STATUS_LABEL[r.approval_status] || r.approval_status },
        { header: "Documents", value: (r) => r.doc_count ?? 0 },
      ],
    });
  }

  const uploadedPrimary = requiredDocSections.filter((s) => docsByType[s.type]).length;
  const uploadedDriver = DRIVER_DOC_SECTIONS.filter(
    (s) => docsByType[s.type] && docsByType[s.type]?.status !== "rejected"
  ).length;
  const rejectedCurrentDocs = useMemo(
    () =>
      SM_UPLOAD_SECTIONS.map((s) => docsByType[s.type]).filter(
        (d) => d && d.status === "rejected"
      ),
    [docsByType]
  );
  const hasRejectedDocs = rejectedCurrentDocs.length > 0;
  /**
   * Submit only while draft/rejected. Once status is pending_review the green
   * button must hide and show “Waiting for admin approval” instead.
   */
  const canSubmitForReview =
    selected &&
    ["draft", "rejected"].includes(selected.approval_status) &&
    !hasRejectedDocs;
  const currentSection = activeSections[Math.min(docStep, Math.max(activeSections.length - 1, 0))];

  useEffect(() => {
    if (!selectedId) return;
    if (focusDocType) {
      const focusIdx = activeSections.findIndex((s) => s.type === focusDocType);
      if (focusIdx >= 0) {
        setDocStep(focusIdx);
        setFocusDocType("");
        return;
      }
      if (OPTIONAL_DOC_SECTIONS.some((s) => s.type === focusDocType)) {
        setIncludeOptional(true);
        return;
      }
      setFocusDocType("");
    }
    const idx = activeSections.findIndex(
      (s) => !docsByType[s.type] || docsByType[s.type]?.status === "rejected"
    );
    setDocStep(idx >= 0 ? idx : 0);
  }, [selectedId, docs, activeSections, docsByType, focusDocType]);

  function resetAddForm() {
    setForm(emptyForm());
    setDocPreview(null);
    setShowAdd(false);
    setReactivateOffer(null);
    setSidebarCollapsed(false);
  }

  useEffect(() => {
    setSidebarCollapsed(showAdd);
    return () => setSidebarCollapsed(false);
  }, [showAdd, setSidebarCollapsed]);

  function rememberFile(docType, file) {
    if (!docType) return;
    if (file instanceof File) pendingFilesRef.current[docType] = file;
    else if (file == null) delete pendingFilesRef.current[docType];
  }

  function syncPendingFilesFromForm(sourceForm) {
    if (!sourceForm || typeof sourceForm !== "object") return;
    if (Object.prototype.hasOwnProperty.call(sourceForm, "rc_file")) {
      rememberFile("RC", sourceForm.rc_file);
    }
    for (const spec of COMPLIANCE_UPLOAD_SPECS) {
      if (Object.prototype.hasOwnProperty.call(sourceForm, spec.fileKey)) {
        rememberFile(spec.docType, sourceForm[spec.fileKey]);
      }
    }
    for (const spec of DRIVER_DOC_UPLOAD_SPECS) {
      if (Object.prototype.hasOwnProperty.call(sourceForm, spec.fileKey)) {
        rememberFile(spec.docType, sourceForm[spec.fileKey]);
      }
    }
  }

  /** Drop-in setForm that remembers File objects outside React state. */
  function setFormAndRemember(next) {
    setForm((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      syncPendingFilesFromForm(resolved);
      return resolved;
    });
  }

  async function uploadDocsForVehicle(vehicleId, sourceForm) {
    syncPendingFilesFromForm(sourceForm);
    const bag = pendingFilesRef.current;
    const uploads = [];
    if (bag.RC instanceof File || sourceForm.rc_file instanceof File) {
      uploads.push({
        file: bag.RC || sourceForm.rc_file,
        docType: "RC",
        expiry: "",
      });
    }
    for (const spec of COMPLIANCE_UPLOAD_SPECS) {
      const file = bag[spec.docType] || sourceForm[spec.fileKey];
      if (!(file instanceof File)) continue;
      uploads.push({
        file,
        docType: spec.docType,
        expiry: sourceForm[spec.expiryKey] || "",
      });
    }
    for (const spec of DRIVER_DOC_UPLOAD_SPECS) {
      const file = bag[spec.docType] || sourceForm[spec.fileKey];
      if (!(file instanceof File)) continue;
      uploads.push({
        file,
        docType: spec.docType,
        expiry: spec.expiryKey ? sourceForm[spec.expiryKey] || "" : "",
      });
    }
    const ok = [];
    const failed = [];
    for (const u of uploads) {
      const fd = new FormData();
      fd.append("file", u.file, u.file.name || `${u.docType}.bin`);
      fd.append("doc_type", u.docType);
      if (u.expiry && isExpiryAfterToday(u.expiry)) fd.append("expiry_date", u.expiry);
      try {
        // Do NOT set Content-Type manually — browser must include multipart boundary.
        await api.post(`/sm/vehicles/${vehicleId}/documents`, fd);
        ok.push(u.docType);
        delete pendingFilesRef.current[u.docType];
      } catch (uploadEx) {
        const detail = uploadEx.response?.data?.error || uploadEx.message || "upload failed";
        failed.push(`${u.docType}: ${detail}`);
        console.error(`[sm/vehicles] ${u.docType} auto-upload failed`, uploadEx);
      }
    }
    return { attempted: uploads.length, ok, failed };
  }

  async function create(e) {
    e.preventDefault();
    setErr("");
    setMsg("");
    setReactivateOffer(null);
    setSaving(true);
    // Snapshot files before any state clears.
    syncPendingFilesFromForm(form);
    try {
      const reg = normalizeVehicleRegistration(form.registration_number);
      if (!reg) {
        setErr("Enter vehicle number in CAPS without hyphen, e.g. KA01MM1234");
        return;
      }
      const { data } = await api.post("/sm/vehicles", {
        registration_number: reg,
        vehicle_type_id: form.vehicle_type_id === "" ? null : Number(form.vehicle_type_id),
        ...detailsPayload(form),
      });
      let uploadSummary = { attempted: 0, ok: [], failed: [] };
      if (data?.id) {
        uploadSummary = await uploadDocsForVehicle(data.id, form);
      }

      const parts = [`Vehicle ${data.registration_number} saved as draft.`];
      if (uploadSummary.attempted === 0) {
        parts.push(
          "No files were attached on the form — open Upload docs below to add RC and compliance files."
        );
      } else if (uploadSummary.failed.length === 0) {
        parts.push(`Uploaded ${uploadSummary.ok.length} document(s): ${uploadSummary.ok.join(", ")}.`);
      } else {
        parts.push(
          `Uploaded ${uploadSummary.ok.length}/${uploadSummary.attempted}. Failed: ${uploadSummary.failed.join("; ")}. Re-upload the failed ones below.`
        );
      }

      if (!uploadSummary.failed.length) pendingFilesRef.current = {};
      setForm(emptyForm());
      setDocPreview(null);
      setShowAdd(false);
      setSidebarCollapsed(false);
      setSelectedId(data.id);
      setDocStep(0);
      await load();
      if (data?.id) await loadDocs(data.id);

      if (uploadSummary.failed.length) {
        setErr(parts.join(" "));
        setMsg("");
      } else {
        setMsg(parts.join(" "));
        setErr("");
      }
      window.setTimeout(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }, 50);
    } catch (ex) {
      const data = ex.response?.data;
      if (data?.can_reactivate && data?.inactive_vehicle_id) {
        setReactivateOffer(data);
        setErr(data.error || "Inactive vehicle found — you can re-register it.");
        return;
      }
      setErr(data?.error || ex.message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmReactivate(restoreValid) {
    if (!reactivateOffer?.inactive_vehicle_id) return;
    setErr("");
    setMsg("");
    try {
      const { data } = await api.post(`/sm/vehicles/${reactivateOffer.inactive_vehicle_id}/reactivate`, {
        ...detailsPayload(form),
        vehicle_type_id: form.vehicle_type_id === "" ? null : Number(form.vehicle_type_id),
        restore_valid_docs: Boolean(restoreValid),
        restore_doc_ids: restoreValid
          ? (reactivateOffer.reusable_documents || []).map((d) => d.id)
          : [],
      });
      setMsg(data.message || `Vehicle ${data.registration_number} re-activated for review.`);
      setReactivateOffer(null);
      setForm(emptyForm());
      setShowAdd(false);
      setSidebarCollapsed(false);
      setSelectedId(data.id);
      setDocStep(0);
      await load();
      await loadDocs(data.id);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function uploadForType(section, file) {
    if (!selectedId) return setErr("Select or create a vehicle first");
    setErr("");
    setMsg("");
    setUploadingType(section.type);
    const fd = new FormData();
    fd.append("file", file, file.name || `${section.type}.bin`);
    fd.append("doc_type", section.type);
    const exp = expiryByType[section.type];
    if (exp && isExpiryAfterToday(exp)) fd.append("expiry_date", exp);
    try {
      // Do NOT set Content-Type manually — browser must include multipart boundary.
      await api.post(`/sm/vehicles/${selectedId}/documents`, fd);
      rememberFile(section.type, null);
      setMsg(`${section.title} uploaded. Set expiry from the preview if required.`);
      await loadDocs(selectedId);
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    } finally {
      setUploadingType(null);
    }
  }

  async function saveDocExpiry(sectionType, expiry) {
    if (!selectedId) return;
    const doc = docsByType[sectionType];
    if (!doc?.id) {
      setExpiryByType((prev) => ({ ...prev, [sectionType]: expiry }));
      return;
    }
    if (!expiry) {
      setExpiryByType((prev) => ({ ...prev, [sectionType]: "" }));
      return;
    }
    if (!isExpiryAfterToday(expiry)) {
      setErr(`${sectionType} expiry must be after today.`);
      return;
    }
    setErr("");
    setExpiryByType((prev) => ({ ...prev, [sectionType]: expiry }));
    try {
      await api.patch(`/sm/vehicles/${selectedId}/documents/${doc.id}`, { expiry_date: expiry });
      setMsg(`${sectionType} expiry saved.`);
      await loadDocs(selectedId);
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function removeDoc(doc) {
    if (!selectedId || !doc) return;
    if (!window.confirm(`Remove this file? You can upload again.`)) return;
    setErr("");
    setMsg("");
    try {
      await api.delete(`/sm/vehicles/${selectedId}/documents/${doc.id}`);
      setMsg("Document removed.");
      await loadDocs(selectedId);
      await load();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  async function submitForApproval() {
    if (!selectedId) return;
    if (hasRejectedDocs) {
      setErr(
        `Re-upload rejected document(s) first: ${rejectedCurrentDocs
          .map((d) => d.doc_type)
          .join(", ")}`
      );
      return;
    }
    setErr("");
    setMsg("");
    try {
      const { data } = await api.post(`/sm/vehicles/${selectedId}/submit`);
      // Flip local row immediately so Submit hides and Waiting shows without lag.
      if (data?.id) {
        setRows((prev) =>
          prev.map((r) =>
            Number(r.id) === Number(data.id)
              ? { ...r, ...data, approval_status: data.approval_status || "pending_review" }
              : r
          )
        );
      }
      setMsg("Submitted for review. Waiting for admin approval.");
      await load();
      await loadDocs(selectedId);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message);
    }
  }

  function toggleSelect(id) {
    if (Number(selectedId) === Number(id)) {
      setSelectedId(null);
    } else {
      setSelectedId(id);
      setMsg("");
      setErr("");
      setDocStep(0);
      setShowAdd(false);
    }
  }

  function renderUploadPanel() {
    if (!selected || !currentSection) return null;
    return (
      <div className="mt-3 space-y-3 border-t border-amber-200 pt-3">
        <div className="space-y-2">
          <h3 className="text-base font-bold text-btt-navy">
            Upload documents — {selected.registration_number}
          </h3>
          {selected.approval_status === "rejected" && selected.rejection_note ? (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900">
              <div className="font-bold text-xs uppercase tracking-wide mb-1">Vehicle rejected by admin</div>
              <div>{selected.rejection_note}</div>
            </div>
          ) : null}
          {hasRejectedDocs ? (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2">
              <div className="font-bold text-xs uppercase tracking-wide text-red-900">
                Documents rejected — fix and re-upload, then Submit for review
              </div>
              <ul className="space-y-2">
                {SM_UPLOAD_SECTIONS.map((s) => {
                  const d = docsByType[s.type];
                  if (!d || d.status !== "rejected") return null;
                  return (
                    <li key={s.type} className="text-sm text-red-900 bg-white/70 border border-red-100 rounded-lg p-2">
                      <div className="font-semibold">{s.title}</div>
                      <div className="mt-0.5">
                        {d.rejection_note ? (
                          <>
                            <span className="text-xs font-bold uppercase text-red-800">Reason: </span>
                            {d.rejection_note}
                          </>
                        ) : (
                          <span className="text-slate-700">No reason given — please re-upload a clearer file.</span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="mt-1 text-xs font-semibold text-btt-accent underline"
                        onClick={() => {
                          const idx = activeSections.findIndex((x) => x.type === s.type);
                          if (idx >= 0) setDocStep(idx);
                          else if (s.optional) {
                            setIncludeOptional(true);
                            setDocStep(requiredDocSections.length + DRIVER_DOC_SECTIONS.length);
                          }
                        }}
                      >
                        Open this document
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <p className="text-sm text-slate-600">
            Document {docStep + 1} of {activeSections.length}. Finish one, then tap Next.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {activeSections.map((s, i) => {
              const done = Boolean(docsByType[s.type]) && docsByType[s.type]?.status !== "rejected";
              return (
                <button
                  key={s.type}
                  type="button"
                  onClick={() => setDocStep(i)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                    i === docStep
                      ? "bg-btt-navy text-white border-btt-navy"
                      : done
                        ? "bg-green-100 text-green-800 border-green-300"
                        : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  {done ? "✓ " : `${i + 1}. `}
                  {s.title}
                  {s.optional ? " (optional)" : ""}
                </button>
              );
            })}
          </div>
          <div className="text-sm font-semibold text-slate-700">
            Required docs: {uploadedPrimary}/{requiredDocSections.length}
            <span className="ml-2 font-normal text-slate-600">
              · Driver docs: {uploadedDriver}/{DRIVER_DOC_SECTIONS.length}
            </span>
            {regForProof && !fitnessUploadRequired(regForProof) ? (
              <span className="ml-2 font-normal text-slate-500">· RC covers FC</span>
            ) : null}
            {regForProof && !pucUploadRequired(regForProof) ? (
              <span className="ml-2 font-normal text-slate-500">· RC covers PUC</span>
            ) : null}
          </div>
        </div>

        <DocUploadCard
          section={currentSection}
          index={docStep + 1}
          doc={docsByType[currentSection.type]}
          expiryValue={expiryByType[currentSection.type] || ""}
          onExpiryChange={(v) => saveDocExpiry(currentSection.type, v)}
          onUpload={(file) => uploadForType(currentSection, file)}
          onRemove={removeDoc}
          canEdit={Boolean(canEditDocs) || selected?.approval_status === "approved"}
          busy={uploadingType === currentSection.type}
        />

        {docHistory.filter((d) => d.doc_type === currentSection.type && !Number(d.is_current)).length > 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-xs font-bold uppercase text-slate-600 mb-2">
              Previous {currentSection.title} files
            </div>
            <ul className="space-y-1 text-sm">
              {docHistory
                .filter((d) => d.doc_type === currentSection.type && !Number(d.is_current))
                .map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate text-slate-700">
                      {d.original_filename}
                      {d.expiry_date ? ` · exp ${String(d.expiry_date).slice(0, 10)}` : ""}
                    </span>
                    <a
                      href={mediaUrl(d.file_path)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-btt-accent underline shrink-0"
                    >
                      Open old file
                    </a>
                  </li>
                ))}
            </ul>
          </div>
        ) : null}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={docStep <= 0}
            className="flex-1 py-3 rounded-xl border-2 border-slate-300 font-bold disabled:opacity-40 bg-white"
            onClick={() => setDocStep((s) => Math.max(0, s - 1))}
          >
            Back
          </button>
          <button
            type="button"
            disabled={docStep >= activeSections.length - 1}
            className="flex-1 py-3 rounded-xl bg-btt-navy text-white font-bold disabled:opacity-40"
            onClick={() => setDocStep((s) => Math.min(activeSections.length - 1, s + 1))}
          >
            Next
          </button>
        </div>

        {!includeOptional && (
          <button
            type="button"
            className="w-full py-2 text-sm font-semibold text-btt-accent"
            onClick={() => {
              setIncludeOptional(true);
              setDocStep(requiredDocSections.length + DRIVER_DOC_SECTIONS.length);
            }}
          >
            + Add optional Other document
          </button>
        )}

        {canSubmitForReview ? (
          <button
            type="button"
            onClick={submitForApproval}
            disabled={uploadedPrimary < 1}
            className="w-full bg-btt-accent text-white rounded-xl py-3.5 text-base font-bold disabled:opacity-40"
          >
            Submit for review
          </button>
        ) : null}
        {selected.approval_status === "pending_review" && hasRejectedDocs ? (
          <p className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl p-3">
            Admin rejected one or more documents. Re-upload the corrected files above — they go back to
            admin automatically for verification.
          </p>
        ) : null}
        {selected.approval_status === "pending_review" && !hasRejectedDocs ? (
          <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 font-semibold">
            Waiting for admin approval.
          </p>
        ) : null}
        {selected.approval_status === "rejected" && hasRejectedDocs ? (
          <p className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl p-3">
            Re-upload rejected documents above, then <strong>Submit for review</strong>.
          </p>
        ) : null}
        {selected.approval_status === "rejected" && !hasRejectedDocs ? (
          <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3">
            Documents updated. Click <strong>Submit for review</strong> so admin can verify again.
          </p>
        ) : null}
        {selected.approval_status === "approved" && (
          <p className="text-sm text-green-900 bg-green-50 border border-green-200 rounded-xl p-3">
            Approved — ready for issue indent.
          </p>
        )}
      </div>
    );
  }

  function renderVehicleRow(r) {
    const isOpen = Number(selectedId) === Number(r.id);
    const docsRejected = hasRejectedDocsOnVehicle(r);
    const waitingAdmin =
      r.approval_status === "pending_review" && !docsRejected;
    const needsDocs = ["draft", "rejected"].includes(r.approval_status) || docsRejected;
    const canManageDocs =
      needsDocs || r.approval_status === "approved" || (waitingAdmin && isOpen);
    const statusLabel =
      docsRejected && r.approval_status !== "rejected"
        ? `Docs rejected — fix (${r.rejected_doc_count})`
        : APPROVAL_STATUS_LABEL[r.approval_status] || r.approval_status;
    const statusBadgeCls =
      docsRejected || r.approval_status === "rejected"
        ? STATUS_BADGE.rejected
        : STATUS_BADGE[r.approval_status];
    return (
      <li
        key={r.id}
        className={`p-3 ${
          isOpen
            ? docsRejected || r.approval_status === "rejected"
              ? "bg-red-50/80"
              : "bg-amber-50/80"
            : isSlaExceeded(r)
              ? "bg-orange-50"
              : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-btt-navy font-mono">{r.registration_number}</div>
            {r.vehicle_serial ? (
              <div className="text-xs font-mono text-slate-600">Serial {r.vehicle_serial}</div>
            ) : null}
            {isSlaExceeded(r) ? (
              <span className="inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-orange-600 text-white">
                Over SLA age
              </span>
            ) : null}
            <span className={`inline-block mt-1 px-2 py-0.5 rounded text-xs font-semibold ${statusBadgeCls}`}>
              {statusLabel}
            </span>
            <div className="text-xs text-slate-500 mt-1">
              {r.make_model || r.vehicle_type_name || "—"} · {r.doc_count || 0} doc(s)
              {r.owner_name ? ` · ${r.owner_name}` : ""}
            </div>
          </div>
          {waitingAdmin && !isOpen ? (
            <span className="px-3 py-2 rounded-xl text-sm font-semibold bg-amber-100 text-amber-950 border border-amber-200">
              Waiting for approval
            </span>
          ) : canManageDocs ? (
            <button
              type="button"
              className={`px-3 py-2 rounded-xl font-semibold text-sm ${
                isOpen ? "bg-slate-700 text-white" : "bg-btt-accent text-white"
              }`}
              onClick={() => toggleSelect(r.id)}
            >
              {isOpen
                ? "Hide uploads"
                : needsDocs
                  ? "Upload docs"
                  : r.approval_status === "approved"
                    ? "View / renew docs"
                    : "View docs"}
            </button>
          ) : null}
        </div>
        {isOpen ? renderUploadPanel() : null}
      </li>
    );
  }

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-btt-navy">Vehicles</h1>
          <p className="text-sm text-slate-600 mt-1">
            Use the tabs to switch between all vehicles, rejections, and items under admin review. Use{" "}
            <strong>Add vehicle</strong> to submit a new one.
          </p>
        </div>
        <button
          type="button"
          className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold self-start ${
            showAdd ? "border border-slate-300 bg-white text-slate-700" : "bg-btt-navy text-white"
          }`}
          onClick={() => {
            setShowAdd((v) => {
              const next = !v;
              if (!next) {
                pendingFilesRef.current = {};
                setForm(emptyForm());
                setDocPreview(null);
              } else {
                pendingFilesRef.current = {};
                setDocPreview(null);
              }
              return next;
            });
            setErr("");
            setMsg("");
            if (showAdd) {
              pendingFilesRef.current = {};
              setForm(emptyForm());
            } else setSelectedId(null);
          }}
          aria-expanded={showAdd}
        >
          {showAdd ? "Hide add form" : "Add vehicle"}
        </button>
      </div>

      {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">{msg}</div>}

      {showAdd && (
        <ResizableSplit
          initialLeftPercent={40}
          left={
            <form
              onSubmit={create}
              className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-sm min-w-0 w-full h-full"
            >
              <h2 className="text-lg font-bold text-btt-navy">New vehicle</h2>
              <p className="text-sm text-slate-600">
                Step 1: vehicle details. After save, upload documents and expiry dates. Drag the divider to
                resize the RC preview.
              </p>
              <RcBookUploadField value={form} onChange={setFormAndRemember} onShowPreview={setDocPreview} />
              <Field label="Vehicle number (Reg No) *">
                <input
                  className="w-full border-2 border-slate-200 rounded-xl px-3 py-3 text-base uppercase font-mono"
                  placeholder="KA01MM1234"
                  value={form.registration_number}
                  onChange={(e) =>
                    setFormAndRemember((prev) => ({
                      ...prev,
                      registration_number: formatRegInput(e.target.value),
                    }))
                  }
                  required
                />
              </Field>
              {reactivateOffer ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-sm text-amber-950">
                  <div className="font-bold">Inactive vehicle found</div>
                  <p>
                    {reactivateOffer.inactive_vehicle?.registration_number} was inactive.
                    {(reactivateOffer.reusable_documents || []).length
                      ? ` ${reactivateOffer.reusable_documents.length} document(s) still have a valid expiry.`
                      : " No reusable valid documents found."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="px-3 py-2 rounded-lg bg-btt-navy text-white font-semibold"
                      onClick={() => confirmReactivate(true)}
                    >
                      Re-register + fetch valid docs
                    </button>
                    <button
                      type="button"
                      className="px-3 py-2 rounded-lg border border-amber-400 bg-white font-semibold"
                      onClick={() => confirmReactivate(false)}
                    >
                      Re-register without old docs
                    </button>
                  </div>
                  <p className="text-xs">Re-registration always goes through admin review again.</p>
                </div>
              ) : null}
              <VehicleInfoFields
                value={form}
                onChange={setFormAndRemember}
                vehicleTypes={vehicleTypes}
                gpsVendors={gpsVendors}
                showStatus={false}
                showComplianceDocs
                slaMaxAgeYears={siteSlaYears}
                onShowPreview={setDocPreview}
              />
              <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
                Compliance documents and vehicle photo uploaded here are saved with the vehicle. You can still
                replace files or add optional papers in the document steps after save.
              </p>
              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-xl border border-slate-300 font-medium"
                  onClick={resetAddForm}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-btt-navy text-white rounded-xl py-2.5 px-4 font-semibold disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Save & upload documents"}
                </button>
              </div>
            </form>
          }
          right={<DocumentPreviewPanel preview={docPreview} />}
        />
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="flex flex-wrap gap-1 p-2 border-b bg-slate-50">
          {[
            { id: "all", label: "All Vehicles", count: allTabRows.length },
            { id: "rejected", label: "Rejected", count: rejectedRows.length },
            { id: "under_review", label: "Under review", count: pendingReviewRows.length },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setListTab(t.id);
                setSelectedId(null);
              }}
              className={`px-3 py-2 rounded-xl text-sm font-semibold border ${
                listTab === t.id
                  ? t.id === "rejected"
                    ? "bg-red-700 text-white border-red-700"
                    : t.id === "under_review"
                      ? "bg-amber-700 text-white border-amber-700"
                      : "bg-btt-navy text-white border-btt-navy"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {t.label}
              <span className="ml-1.5 tabular-nums opacity-90">({t.count})</span>
            </button>
          ))}
        </div>

        <ListToolbar
          title={
            listTab === "rejected"
              ? "Rejected by admin"
              : listTab === "under_review"
                ? "Under admin review"
                : "All vehicles"
          }
          count={tabRows.length}
          totalCount={
            listTab === "rejected"
              ? rejectedRows.length
              : listTab === "under_review"
                ? pendingReviewRows.length
                : rows.length
          }
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search registration, serial, owner, type…"
          onExport={listTab === "all" ? exportApproved : undefined}
          exportDisabled={listTab === "all" ? !approvedRows.length : true}
        />

        {listTab === "rejected" ? (
          <p className="px-4 py-2 text-xs text-red-900 bg-red-50 border-b border-red-100">
            Vehicle or document rejected — fix / re-upload, then Submit for review when required.
          </p>
        ) : null}
        {listTab === "under_review" ? (
          <p className="px-4 py-2 text-xs text-amber-900 bg-amber-50 border-b border-amber-100">
            Sent to admin — waiting for document verification and approval.
          </p>
        ) : null}

        <ul className="divide-y">
          {tabRows.map(renderVehicleRow)}
          {!tabRows.length && (
            <li className="p-4 text-slate-500 text-sm">
              {listTab === "rejected"
                ? "No rejected vehicles right now."
                : listTab === "under_review"
                  ? "No vehicles waiting for admin review."
                  : rows.length
                    ? "No vehicles match your search."
                    : "No vehicles yet. Click Add vehicle to submit one."}
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
