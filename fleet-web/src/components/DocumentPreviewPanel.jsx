/** Shared right-side document preview for add/edit vehicle forms. */

export const UPLOAD_ACCEPT_DOCS = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
export const UPLOAD_ACCEPT_IMAGES = ".jpg,.jpeg,.png,image/jpeg,image/png";

const ALLOWED_EXT = new Set(["pdf", "jpg", "jpeg", "png"]);
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
]);

export function isAllowedUploadFile(file, { imageOnly = false } = {}) {
  if (!file) return false;
  const name = String(file.name || "");
  const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  const mime = String(file.type || "").toLowerCase();
  if (imageOnly) {
    return (
      ["jpg", "jpeg", "png"].includes(ext) ||
      mime === "image/jpeg" ||
      mime === "image/jpg" ||
      mime === "image/png"
    );
  }
  return ALLOWED_EXT.has(ext) || ALLOWED_MIME.has(mime);
}

export function isPdfPreview(url, file) {
  const mime = String(file?.type || "");
  if (mime.includes("pdf")) return true;
  return /\.pdf($|\?)/i.test(String(url || file?.name || ""));
}

/** Build preview state from a File (and optional existing object URL). */
export function previewFromFile(file, title, existingUrl = "") {
  if (!file && !existingUrl) return null;
  const url = existingUrl || (file ? URL.createObjectURL(file) : "");
  return {
    title: title || "Document",
    url,
    fileName: file?.name || title || "Document",
    file: file || null,
  };
}

/** Eye / preview icon button. */
export function PreviewIconButton({ onClick, disabled, title = "Preview" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="inline-flex items-center justify-center h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white text-btt-navy hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden
      >
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    </button>
  );
}

/** Clear / remove chosen upload next to file input + preview. */
export function ClearUploadButton({ onClick, disabled, title = "Clear upload" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="inline-flex items-center justify-center h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white text-red-700 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden
      >
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </svg>
    </button>
  );
}

/**
 * Fixed-style preview pane. Pass `preview` from parent:
 * { title, url, fileName, file } or null.
 */
export default function DocumentPreviewPanel({ preview, emptyHint }) {
  const url = preview?.url || "";
  const title = preview?.title || "Document preview";
  const fileName = preview?.fileName || "";
  const pdf = url ? isPdfPreview(url, preview?.file) : false;

  return (
    <aside className="rounded-2xl border border-slate-200 bg-slate-50 p-3 w-full min-w-0 min-h-[50vh] h-full xl:min-h-0 flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1 shrink-0">
        <div className="min-w-0">
          <div className="text-sm font-bold text-btt-navy truncate">{title}</div>
          {fileName ? (
            <div className="text-xs text-slate-500 truncate max-w-full" title={fileName}>
              {fileName}
            </div>
          ) : null}
        </div>
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-btt-navy underline shrink-0"
          >
            Open in new tab
          </a>
        ) : null}
      </div>
      <p className="text-xs text-slate-500 mb-3 shrink-0">
        Upload a file on the left to preview here, or click the eye icon on any uploaded section.
      </p>
      {url ? (
        pdf ? (
          <iframe
            title={title}
            src={url}
            className="w-full flex-1 min-h-0 rounded-lg bg-white border"
          />
        ) : (
          <div className="flex-1 min-h-0 rounded-lg bg-white border overflow-auto flex items-center justify-center">
            <img
              src={url}
              alt={fileName || title}
              className="max-w-full max-h-full object-contain"
            />
          </div>
        )
      ) : (
        <div className="flex-1 min-h-[16rem] flex items-center justify-center text-sm text-slate-400 border border-dashed rounded-lg bg-white px-4 text-center">
          {emptyHint ||
            "Choose a file (PDF, JPG, JPEG, PNG), then it appears here. Use the preview icon to switch documents."}
        </div>
      )}
    </aside>
  );
}
