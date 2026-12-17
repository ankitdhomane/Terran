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
