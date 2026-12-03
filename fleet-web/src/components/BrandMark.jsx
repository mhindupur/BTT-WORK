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
  // Trimmed landscape logo — size by width so it fills login card / sidebar header.
  const sizes = {
    full: "h-20 sm:h-24 w-auto max-w-[min(100%,22rem)]",
    compact: "h-12 w-auto max-w-[13rem]",
    stack: "h-24 w-auto max-w-[22rem]",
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
        className={`brand-logo-img ${sizes[variant] || sizes.full} object-contain rounded-md`}
      />
      <span className="sr-only">{BRAND.name}</span>
    </div>
  );
}
