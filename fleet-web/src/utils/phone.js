/** Digits-only phone helpers (India mobile: max 10). */

export function digitsOnly(value, max = 10) {
  return String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, max);
}

export function digits10(value) {
  return digitsOnly(value, 10);
}

export function isValidMobile10(value) {
  return /^\d{10}$/.test(String(value ?? "").trim());
}
