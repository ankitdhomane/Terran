import { RESOURCES, type FortuneType, type Resource, type ResourceCounts } from '../shared/types';

export const RES_ICON: Record<Resource, string> = { timber: '🪵', clay: '🧱', wool: '🐑', grain: '🌾', ore: '🪨' };
export const RES_NAME: Record<Resource, string> = { timber: 'Timber', clay: 'Clay', wool: 'Wool', grain: 'Grain', ore: 'Ore' };

export const FORTUNE_INFO: Record<FortuneType, { name: string; icon: string; text: string }> = {
  guard: { name: 'Guard', icon: '🛡️', text: 'Move the Raider and steal a card' },
  victoryPoint: { name: 'Victory Point', icon: '⭐', text: 'Worth 1 hidden point' },
  roadBuilder: { name: 'Road Builder', icon: '🛤️', text: 'Build 2 free Roads' },
  windfall: { name: 'Windfall', icon: '🎁', text: 'Take any 2 resources from the bank' },
  monopoly: { name: 'Monopoly', icon: '💰', text: 'Take all of one resource from everyone' },
};

/** A row of +/- counters, one per resource. */
export function CountsPicker(p: {
  value: ResourceCounts;
  onChange: (v: ResourceCounts) => void;
  max?: Partial<ResourceCounts>;
}) {
  return (
    <div className="counts-picker">
      {RESOURCES.map((r) => {
        const max = p.max?.[r] ?? 99;
        return (
          <div key={r} className="count-cell">
            <button type="button" className="res-btn" onClick={() => p.value[r] < max && p.onChange({ ...p.value, [r]: p.value[r] + 1 })} disabled={p.value[r] >= max}>
              <span className="res-icon">{RES_ICON[r]}</span>
              <b>{p.value[r]}</b>
            </button>
            <button type="button" className="minus" onClick={() => p.onChange({ ...p.value, [r]: Math.max(0, p.value[r] - 1) })} disabled={!p.value[r]}>
              −
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function CountsLine({ counts }: { counts: ResourceCounts }) {
  const parts = RESOURCES.filter((r) => counts[r] > 0);
  if (!parts.length) return <span className="muted">nothing</span>;
  return (
    <span className="counts-line">
      {parts.map((r) => (
        <span key={r}>
          {counts[r]}
          {RES_ICON[r]}
        </span>
      ))}
    </span>
  );
}

export function ResourceChoice(p: { onPick: (r: Resource) => void; disabled?: (r: Resource) => boolean }) {
  return (
    <div className="res-choice">
      {RESOURCES.map((r) => (
        <button key={r} onClick={() => p.onPick(r)} disabled={p.disabled?.(r)}>
          <span className="res-icon">{RES_ICON[r]}</span>
          {RES_NAME[r]}
        </button>
      ))}
    </div>
  );
}

export const RES_COLOR: Record<Resource, string> = { timber: '#2f8a43', clay: '#cf6a3c', wool: '#8fcf5c', grain: '#e9bd3f', ore: '#8b95a3' };

/** A resource drawn as a playing card, with an optional count badge. */
export function ResCard(p: { r: Resource; count?: number; small?: boolean; dim?: boolean; onClick?: () => void; disabled?: boolean; title?: string }) {
  const body = (
    <>
      <span className="rc-icon">{RES_ICON[p.r]}</span>
      {p.count !== undefined && <b className="rc-count">{p.count}</b>}
    </>
  );
  const cls = `rescard ${p.small ? 'small' : ''} ${p.dim ? 'dim' : ''}`;
  const style = { '--rc': RES_COLOR[p.r] } as React.CSSProperties;
  return p.onClick ? (
    <button type="button" className={cls} style={style} onClick={p.onClick} disabled={p.disabled} title={p.title ?? RES_NAME[p.r]}>
      {body}
    </button>
  ) : (
    <span className={cls} style={style} title={p.title ?? RES_NAME[p.r]}>
      {body}
    </span>
  );
}

/** Coloured round badge with a player's initial. */
export function Avatar(p: { name: string; color: string; size?: number }) {
  const size = p.size ?? 36;
  return (
    <span className="avatar" style={{ background: p.color, color: isLight(p.color) ? '#2a2418' : '#fff', width: size, height: size, fontSize: size * 0.45 }}>
      {p.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** True for pale colours that need dark text on top. */
export function isLight(hex: string) {
  const m = hex.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 186;
}
