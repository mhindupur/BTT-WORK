/**
 * Safe form patch helper — always merges against the latest React state.
 * Avoids classic stale-closure races that wipe File objects when multiple
 * set({...}) / useEffect patches run close together.
 *
 * Usage with useState setter:
 *   onChange={setForm}
 *   applyFormPatch(setForm, { insurance_file: file })
 *
 * Or from a child that receives onChange={setForm}:
 *   applyFormPatch(onChange, patch)
 */
export function applyFormPatch(onChange, patch, fallback = {}) {
  if (typeof onChange !== "function") return;
  if (typeof patch === "function") {
    onChange(patch);
    return;
  }
  onChange((prev) => {
    const base = prev && typeof prev === "object" ? prev : fallback;
    return { ...base, ...patch };
  });
}
