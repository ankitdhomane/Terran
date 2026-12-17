import { RESOURCES, type Resource } from '@shared/types';
import { RES_ICON, RES_NAME } from '@client/lib/resources';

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
