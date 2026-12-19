import { RESOURCES, type Resource } from '@shared/types';
import { RES_NAME } from '@client/lib/resources';
import { ResIcon } from './ResIcon';

export function ResourceChoice(p: { onPick: (r: Resource) => void; disabled?: (r: Resource) => boolean; selected?: Resource[] }) {
  return (
    <div className="res-choice">
      {RESOURCES.map((r) => (
        <button key={r} className={p.selected?.includes(r) ? 'picked' : ''} onClick={() => p.onPick(r)} disabled={p.disabled?.(r)}>
          <span className="res-icon">
            <ResIcon r={r} />
          </span>
          {RES_NAME[r]}
        </button>
      ))}
    </div>
  );
}
