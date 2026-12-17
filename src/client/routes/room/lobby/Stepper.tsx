export function Stepper(p: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <span>{p.label}</span>
      <div className="row">
        <button type="button" onClick={() => p.onChange(Math.max(p.min, p.value - 1))} disabled={p.value <= p.min}>
          −
        </button>
        <b>{p.value}</b>
        <button type="button" onClick={() => p.onChange(Math.min(p.max, p.value + 1))} disabled={p.value >= p.max}>
          +
        </button>
      </div>
    </div>
  );
}
