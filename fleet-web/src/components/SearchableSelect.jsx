import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Searchable dropdown. `options` items: { value, label, searchText? }.
 */
export default function SearchableSelect({
  options = [],
  value = "",
  onChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  disabled = false,
  required = false,
  emptyLabel = "No matches",
}) {
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = options.find((o) => String(o.value) === String(value)) || null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label || ""} ${o.searchText || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    function onDoc(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function pick(next) {
    onChange?.(next);
    setQuery("");
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-required={required}
        className="w-full flex items-center justify-between gap-2 border rounded-lg px-3 py-2 text-sm bg-white text-left disabled:opacity-60"
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
        }}
      >
        <span className={selected ? "text-slate-900 truncate" : "text-slate-400 truncate"}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="text-slate-400 shrink-0">{open ? "▴" : "▾"}</span>
      </button>

      {open ? (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <input
              autoFocus
              className="w-full border rounded-lg px-3 py-2 text-sm"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
                if (e.key === "Enter" && filtered[0]) {
                  e.preventDefault();
                  pick(String(filtered[0].value));
                }
              }}
            />
          </div>
          <ul className="max-h-56 overflow-y-auto py-1" role="listbox">
            {filtered.map((o) => {
              const active = String(o.value) === String(value);
              return (
                <li key={String(o.value)}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`w-full text-left px-3 py-2 text-sm hover:bg-slate-50 ${
                      active ? "bg-btt-soft font-semibold text-btt-navy" : "text-slate-800"
                    }`}
                    onClick={() => pick(String(o.value))}
                  >
                    {o.label}
                  </button>
                </li>
              );
            })}
            {!filtered.length ? (
              <li className="px-3 py-3 text-sm text-slate-500">{emptyLabel}</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
