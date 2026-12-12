import { DOC_STATUS_LABEL, PRIMARY_DOC_SECTIONS } from "../constants/vehicleDocs";
import { mediaUrl } from "../api";
import {
  PreviewIconButton,
  UPLOAD_ACCEPT_DOCS,
  previewFromFile,
} from "./DocumentPreviewPanel";
import {
  addYearsMinusOneDay,
  fitnessUploadRequired,
  pucUploadRequired,
} from "../utils/vehicleReg";

/**
 * One row per vehicle document type: current file + upload + preview (enabled only when a file exists).
 * Replaces separate "list" and "replace/upload" grids on admin edit.
 * FC/PUC rows are omitted while RC covers them (Registered Date windows).
 */
export default function VehicleSavedDocsEditor({
  docs = [],
  busy = false,
  error = "",
  registeredDate = "",
  onUpload,
  onShowPreview,
}) {
  const byType = {};
  for (const d of docs) {
    if (!byType[d.doc_type]) byType[d.doc_type] = d;
  }

  const reg = registeredDate || "";
  const fcNeeded = fitnessUploadRequired(reg);
  const pucNeeded = pucUploadRequired(reg);
  const sections = PRIMARY_DOC_SECTIONS.filter((s) => {
    if (s.type === "FC" && reg && !fcNeeded) return false;
    if (s.type === "PUC" && reg && !pucNeeded) return false;
    return true;
  });
  const rcCoversFc = Boolean(reg) && !fcNeeded;
  const rcCoversPuc = Boolean(reg) && !pucNeeded;

  function previewDoc(doc, title) {
    if (!doc?.file_path) return;
    onShowPreview?.(previewFromFile(null, title, mediaUrl(doc.file_path)));
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-bold text-btt-navy">Vehicle documents</div>
        <span className="text-xs text-slate-500">
          {docs.length ? `${docs.length} uploaded` : "None uploaded yet"}
        </span>
      </div>
      <p className="text-xs text-slate-500">
        Preview (eye) is enabled only when a file exists. Choose a file to upload or replace; it
        appears in the right panel.
      </p>
      {(rcCoversFc || rcCoversPuc) && (
        <p className="text-xs text-slate-600 rounded-lg border border-slate-200 bg-white px-3 py-2">
          {rcCoversFc
            ? `FC upload not required — RC covers until ${addYearsMinusOneDay(reg, 2)}.`
            : null}
          {rcCoversFc && rcCoversPuc ? " " : null}
          {rcCoversPuc
            ? `PUC upload not required — RC covers until ${addYearsMinusOneDay(reg, 1)}.`
            : null}
        </p>
      )}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="space-y-2">
        {sections.map((s) => {
          const doc = byType[s.type];
          const hasFile = Boolean(doc?.file_path);
          return (
            <div
              key={s.type}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800">{s.title}</div>
                  {hasFile ? (
                    <div
                      className="text-xs text-slate-500 truncate max-w-[16rem] sm:max-w-md"
                      title={doc.original_filename}
                    >
                      {doc.original_filename}
                      {doc.expiry_date ? ` · exp ${String(doc.expiry_date).slice(0, 10)}` : ""}
                      {doc.status ? ` · ${DOC_STATUS_LABEL[doc.status] || doc.status}` : ""}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">No file uploaded</div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="text-[11px] font-semibold text-slate-600 cursor-pointer">
                    <span className="sr-only">Upload {s.title}</span>
                    <input
                      type="file"
                      accept={UPLOAD_ACCEPT_DOCS}
                      className="block w-[11.5rem] text-[11px]"
                      disabled={busy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        const expiry = doc?.expiry_date
                          ? String(doc.expiry_date).slice(0, 10)
                          : "";
                        onUpload?.(s.type, file, expiry);
                      }}
                    />
                  </label>
                  <PreviewIconButton
                    disabled={!hasFile || busy}
                    title={hasFile ? `Preview ${s.title}` : `No ${s.title} uploaded yet`}
                    onClick={() => previewDoc(doc, s.title)}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
