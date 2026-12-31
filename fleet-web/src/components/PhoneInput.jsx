import { digits10 } from "../utils/phone";

const inputCls = "w-full border rounded-lg px-3 py-2 bg-white";

/** 10-digit numeric phone field — rejects letters and extra digits. */
export default function PhoneInput({
  value,
  onChange,
  className = inputCls,
  placeholder = "10-digit mobile",
  required = false,
  disabled = false,
  name,
  id,
}) {
  return (
    <input
      id={id}
      name={name}
      className={className}
      type="tel"
      inputMode="numeric"
      pattern="[0-9]{10}"
      maxLength={10}
      autoComplete="tel"
      placeholder={placeholder}
      value={digits10(value)}
      required={required}
      disabled={disabled}
      onChange={(e) => onChange(digits10(e.target.value))}
    />
  );
}
