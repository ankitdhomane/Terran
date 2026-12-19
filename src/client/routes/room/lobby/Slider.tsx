/** A labelled range slider that shows its value in the thumb's bubble. */
export function Slider(p: {
  label: string;
  icon?: React.ReactNode;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  /** A short warning shown under the slider. */
  note?: string;
  onChange: (v: number) => void;
}) {
  const pct = ((p.value - p.min) / (p.max - p.min)) * 100;
  return (
    <div className="setting-box">
      <span className="setting-label">{p.icon}{p.label}</span>
      <div className="slider">
        <span className="slider-end">{p.min}</span>
        <div className="slider-track" style={{ '--pct': `${pct}%` } as React.CSSProperties}>
          <input
            type="range"
            min={p.min}
            max={p.max}
            value={p.value}
            disabled={p.disabled}
            aria-label={p.label}
            onChange={(e) => p.onChange(Number(e.target.value))}
          />
          <span className="slider-value">{p.value}</span>
        </div>
        <span className="slider-end">{p.max}</span>
      </div>
      {p.note && <small className="setting-note">{p.note}</small>}
    </div>
  );
}
