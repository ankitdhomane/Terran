import { countTotal, RESOURCES, type ResourceCounts } from '@shared/types';
import { RES_NAME } from '@client/lib/resources';
import { ResIcon } from './ResIcon';

/** A row of +/- counters, one per resource. */
export function CountsPicker(p: {
  value: ResourceCounts;
  onChange: (v: ResourceCounts) => void;
  max?: Partial<ResourceCounts>;
  /** Most cards that can be picked in all, e.g. how many you have to discard. */
  total?: number;
}) {
  const full = p.total !== undefined && countTotal(p.value) >= p.total;
  return (
    <div className="counts-picker">
      {RESOURCES.map((r) => {
        const max = p.max?.[r] ?? 99;
        return (
          <div key={r} className="count-cell">
            <button type="button" className="res-btn" title={RES_NAME[r]} onClick={() => !full && p.value[r] < max && p.onChange({ ...p.value, [r]: p.value[r] + 1 })} disabled={full || p.value[r] >= max}>
              <span className="res-icon">
                <ResIcon r={r} />
              </span>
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
