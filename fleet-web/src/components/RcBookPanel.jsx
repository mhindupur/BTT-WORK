/** RC Book upload control; preview pane lives in DocumentPreviewPanel. */

import DocumentPreviewPanel, {
  ClearUploadButton,
  PreviewIconButton,
  UPLOAD_ACCEPT_DOCS,
  isAllowedUploadFile,
  previewFromFile,
} from "./DocumentPreviewPanel";
import { applyFormPatch } from "../utils/formState";

export { default as DocumentPreviewPanel } from "./DocumentPreviewPanel";

/** Right-pane preview: prefer explicit `preview` state; else fall back to RC on `value`. */
export function RcBookPreviewPanel({ preview, value }) {
  const resolved =
    preview ||
    (value?.rc_preview_url
      ? previewFromFile(value.rc_file, "RC Book", value.rc_preview_url)
      : null);
  return <DocumentPreviewPanel preview={resolved} />;
}

export function RcBookUploadField({ value, onChange, onShowPreview, className = "" }) {
  const url = value?.rc_preview_url || "";
  const hasFile = Boolean(value?.rc_file || url);

  function showRcPreview(file = value?.rc_file, previewUrl = url) {
    if (!file && !previewUrl) {
      window.alert("Choose an RC file first, then click preview.");
      return;
    }
    onShowPreview?.(previewFromFile(file, "RC Book", previewUrl || ""));
  }

  function clearUpload() {
    if (url && String(url).startsWith("blob:")) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }
    applyFormPatch(onChange, { rc_preview_url: "", rc_file: null }, value);
    onShowPreview?.(null);
  }

  function onFile(file) {
    if (!file) {
      clearUpload();
      return;
    }
    if (!isAllowedUploadFile(file)) {
      window.alert("RC Book must be PDF, JPG, JPEG, or PNG.");
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    // Functional merge — do not clobber other File fields with a stale `value` snapshot.
    applyFormPatch(onChange, { rc_preview_url: nextUrl, rc_file: file }, value);
    onShowPreview?.(previewFromFile(file, "RC Book", nextUrl));
  }

  return (
    <div className={className}>
      <span className="block text-sm font-semibold text-slate-700 mb-1">Upload RC Book</span>
      <div className="flex items-center gap-2">
        <input
          type="file"
          accept={UPLOAD_ACCEPT_DOCS}
          className="block w-full min-w-0 text-sm"
          onChange={(e) => {
            onFile(e.target.files?.[0] || null);
            e.target.value = "";
          }}
        />
        <PreviewIconButton
          disabled={!hasFile}
          title="Preview RC Book"
          onClick={() => showRcPreview()}
        />
        <ClearUploadButton
          disabled={!hasFile}
          title={hasFile ? "Clear RC Book" : "No RC Book to clear"}
          onClick={clearUpload}
        />
      </div>
      {hasFile && value?.rc_file?.name ? (
        <span className="mt-1 block text-[11px] text-slate-500 truncate" title={value.rc_file.name}>
          {value.rc_file.name}
        </span>
      ) : (
        <span className="mt-1 block text-[11px] text-slate-500">
          PDF, JPG, JPEG, or PNG — preview opens on the right (use the eye icon anytime)
        </span>
      )}
    </div>
  );
}
