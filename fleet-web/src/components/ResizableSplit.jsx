import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Horizontal split with a drag handle.
 * leftPercent default 40 (form) / 60 (preview).
 */
export default function ResizableSplit({
  left,
  right,
  initialLeftPercent = 40,
  minLeftPercent = 28,
  maxLeftPercent = 65,
  className = "",
}) {
  const [leftPct, setLeftPct] = useState(initialLeftPercent);
  const dragging = useRef(false);
  const rootRef = useRef(null);

  const onMove = useCallback(
    (clientX) => {
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 40) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.min(maxLeftPercent, Math.max(minLeftPercent, pct)));
    },
    [maxLeftPercent, minLeftPercent]
  );

  useEffect(() => {
    function onPointerMove(e) {
      if (!dragging.current) return;
      onMove(e.clientX);
    }
    function onPointerUp() {
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [onMove]);

  return (
    <div
      ref={rootRef}
      className={`flex flex-col xl:flex-row items-stretch w-full min-w-0 min-h-0 gap-0 xl:h-[calc(100dvh-5.5rem)] ${className}`}
    >
      <div
        className="@container min-w-0 w-full xl:w-auto xl:h-full min-h-0 xl:overflow-y-auto"
        style={{ flexBasis: `${leftPct}%`, flexGrow: 0, flexShrink: 0 }}
      >
        {left}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-valuenow={Math.round(leftPct)}
        tabIndex={0}
        className="hidden xl:flex w-3 shrink-0 cursor-col-resize items-center justify-center group touch-none select-none self-stretch"
        onPointerDown={(e) => {
          dragging.current = true;
          document.body.style.cursor = "col-resize";
          document.body.style.userSelect = "none";
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setLeftPct((p) => Math.max(minLeftPercent, p - 2));
          if (e.key === "ArrowRight") setLeftPct((p) => Math.min(maxLeftPercent, p + 2));
        }}
        title="Drag to resize"
      >
        <span className="h-16 w-1 rounded-full bg-slate-300 group-hover:bg-btt-navy group-active:bg-btt-green transition" />
      </div>
      <div className="min-w-0 flex-1 w-full mt-4 xl:mt-0 xl:h-full min-h-0 flex flex-col">
        {right}
      </div>
    </div>
  );
}
