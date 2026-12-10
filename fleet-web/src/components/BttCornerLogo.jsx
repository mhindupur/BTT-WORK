import { useCallback } from "react";
import bttLogo from "../assets/btt-logo.png";

/**
 * Always-visible BTT mark fixed to the top-right of role shells
 * (Admin / Site Manager / Account Manager).
 */
export default function BttCornerLogo({ className = "" }) {
  const blockMenu = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    return false;
  }, []);

  return (
    <div
      className={`pointer-events-none fixed top-3 right-3 z-40 sm:top-4 sm:right-4 ${className}`}
      aria-hidden={false}
      role="img"
      aria-label="BTT"
      title="BTT"
      onContextMenu={blockMenu}
    >
      <div className="pointer-events-auto rounded-lg bg-white/90 backdrop-blur-sm border border-slate-200/80 px-2 py-1.5 shadow-sm">
        <img
          src={bttLogo}
          alt="BTT"
          draggable={false}
          className="h-8 sm:h-10 w-auto object-contain select-none"
        />
      </div>
    </div>
  );
}
