import { DOC_STATUS_LABEL } from "../constants/vehicleDocs";
import { mediaUrl } from "../api";
import {
  PreviewIconButton,
  UPLOAD_ACCEPT_DOCS,
  UPLOAD_ACCEPT_IMAGES,
  previewFromFile,
} from "./DocumentPreviewPanel";

const DRIVER_DOC_ROWS = [
  { type: "DL", title: "Driving licence (DL)", imageOnly: false },
  { type: "POLICE", title: "Police verification certificate", imageOnly: false },
  { type: "DPHOTO", title: "Driver display picture", imageOnly: true },
  { type: "DAADHAAR", title: "Driver Aadhaar document", imageOnly: false },
];

function pickDoc(docs, type) {
  const matches = (docs || []).filter(
    (d) => String(d.doc_type || "").toUpperCase() === type && d.file_path
  );
  matches.sort((a, b) => {
    const ac = Number(a.is_current) === 1 ? 1 : 0;
    const bc = Number(b.is_current) === 1 ? 1 : 0;
    if (bc !== ac) return bc - ac;
    return Number(b.id) - Number(a.id);
  });
  return matches[0] || null;
}

/**
 * Admin edit: view and replace driver documents uploaded by the site manager.
 */
export default function DriverSavedDocsEditor({
  docs = [],
  busy = false,
  error = "",
  onUpload,
  onShowPreview,
}) {
  function previewDoc(doc, title) {
    if (!doc?.file_path) return;
    onShowPreview?.(previewFromFile(null, title, mediaUrl(doc.file_path)));
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-bold text-btt-navy">Driver documents</div>
        <span className="text-xs text-slate-500">View uploaded files or replace them</span>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="space-y-2">
        {DRIVER_DOC_ROWS.map((s) => {
          const doc = pickDoc(docs, s.type);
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
                    <span className="sr-only">Replace {s.title}</span>
                    <input
                      type="file"
                      accept={s.imageOnly ? UPLOAD_ACCEPT_IMAGES : UPLOAD_ACCEPT_DOCS}
                      className="block w-[11.5rem] text-[11px]"
                      disabled={busy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        const expiry = doc?.expiry_date ? String(doc.expiry_date).slice(0, 10) : "";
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
