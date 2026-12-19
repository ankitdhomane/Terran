/** A rule you switch on or off: a tile with an icon, a name and a one-line hint. */
export function Toggle(p: { label: string; hint: string; icon: React.ReactNode; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      className={`rule-tile${p.value ? ' on' : ''}`}
      aria-pressed={p.value}
      disabled={p.disabled}
      title={p.hint}
      onClick={() => p.onChange(!p.value)}
    >
      <span className="rule-icon">{p.icon}</span>
      <b>{p.label}</b>
      <small>{p.hint}</small>
      <span className="rule-check" aria-hidden="true">{p.value ? 'On' : 'Off'}</span>
    </button>
  );
}
