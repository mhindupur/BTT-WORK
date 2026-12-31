import { useCallback } from "react";
import bttLogo from "../assets/btt-logo.png";

/**
 * BTT mark for role shells (Admin / SM / AM).
 * Non-interactive — never blocks buttons underneath.
 * Parent layout places this in a dedicated top strip (not a fixed overlay).
 */
export default function BttCornerLogo({ className = "" }) {
  const blockMenu = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    return false;
  }, []);

  return (
    <div
      className={`pointer-events-none select-none ${className}`}
      role="img"
      aria-label="BTT"
      title="BTT"
      onContextMenu={blockMenu}
    >
      <img
        src={bttLogo}
        alt="BTT"
        draggable={false}
        className="h-9 sm:h-10 w-auto object-contain bg-transparent"
      />
    </div>
  );
}
