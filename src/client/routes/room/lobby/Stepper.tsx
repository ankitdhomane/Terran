/** A value you step through with ‹ and › buttons, like "60s" or "4 / 8". */
export function Stepper<T>(p: {
  label: string;
  icon?: React.ReactNode;
  value: T;
  options: T[];
  format?: (v: T) => string;
  disabled?: boolean;
  onChange: (v: T) => void;
}) {
  const i = p.options.indexOf(p.value);
  const fmt = p.format ?? String;
  return (
    <div className="setting-box">
      <span className="setting-label">{p.icon}{p.label}</span>
      <div className="stepper">
        <button type="button" aria-label={`Less ${p.label}`} disabled={p.disabled || i <= 0} onClick={() => p.onChange(p.options[i - 1])}>
          ‹
        </button>
        <b>{fmt(p.value)}</b>
        <button type="button" aria-label={`More ${p.label}`} disabled={p.disabled || i >= p.options.length - 1} onClick={() => p.onChange(p.options[i + 1])}>
          ›
        </button>
      </div>
    </div>
  );
}
