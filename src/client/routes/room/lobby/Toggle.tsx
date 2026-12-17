export function Toggle(p: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={p.value} onChange={(e) => p.onChange(e.target.checked)} />
      <span>
        <b>{p.label}</b>
        <small>{p.hint}</small>
      </span>
    </label>
  );
}
