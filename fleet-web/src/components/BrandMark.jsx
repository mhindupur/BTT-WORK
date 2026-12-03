import { useCallback } from "react";
import { BRAND } from "../constants/branding";
import logoSrc from "../assets/nuclick-logo.png";

/**
 * Official NUCLICK by BTT mark.
 * Artwork includes wordmark + caption. Download deterrents applied (not foolproof).
 * variant: "full" | "compact" | "stack"
 */
export default function BrandMark({
  variant = "full",
  className = "",
  title = BRAND.name,
}) {
  const heights = {
    full: "h-24",
    compact: "h-14",
    stack: "h-28",
  };

  const blockMenu = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    return false;
  }, []);

  const blockDrag = useCallback((e) => {
    e.preventDefault();
    return false;
  }, []);

  return (
    <div
      className={`brand-logo-wrap flex items-center ${className}`}
      title={title}
      aria-label={title}
      role="img"
      onContextMenu={blockMenu}
      onDragStart={blockDrag}
    >
      <img
        src={logoSrc}
        alt=""
        draggable={false}
        className={`brand-logo-img ${heights[variant] || heights.full} w-auto max-w-full object-contain rounded-md`}
      />
      <span className="sr-only">{BRAND.name}</span>
    </div>
  );
}
