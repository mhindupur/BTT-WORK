/**
 * NUCLICK branding — official logo artwork includes title and caption.
 * Runtime logo is bundled via BrandMark (hashed asset URL).
 * Public fallback / favicon: /nuclick-logo.png
 */
export const BRAND = {
  name: "NUCLICK",
  tagline: "by BTT",
  /** Public path for favicon / meta only — UI uses the bundled asset in BrandMark. */
  logoSrc: "/nuclick-logo.png",
  colors: {
    blue: "#00529B",
    blueLight: "#00AEEF",
    blueDark: "#0B4F8C",
    green: "#28B446",
    greenDark: "#1E8B38",
  },
};

export const APP_DOCUMENT_TITLE = BRAND.name;
