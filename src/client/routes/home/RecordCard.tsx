import { MAPS } from '@shared/maps';
import { Icon } from '@client/components/Icon';
import { ACHIEVEMENTS, favouriteMap, loadRecord, type AchievementId } from '@client/lib/record';

/** Your games, wins, favourite map, best score and achievements, from this browser. Hidden until you have played. */
export function RecordCard() {
  const r = loadRecord();
  if (!r.games) return null;
  const fav = favouriteMap(r);
  const ids = Object.keys(ACHIEVEMENTS) as AchievementId[];
  return (
    <div className="card record-card">
      <h3>
        <Icon name="trophy" small /> Your record
      </h3>
      <div className="record-stats">
        <span>
          <b>{r.games}</b>
          <small>games</small>
        </span>
        <span>
          <b>{r.wins}</b>
          <small>wins ({Math.round((100 * r.wins) / r.games)}%)</small>
        </span>
        <span>
          <b>{r.bestPoints}</b>
          <small>best score</small>
        </span>
        {fav && MAPS[fav] && (
          <span>
            <b className="fav">{MAPS[fav].name}</b>
            <small>favourite map</small>
          </span>
        )}
      </div>
      <div className="record-ach">
        {ids.map((id) => (
          <span key={id} className={`ach-chip ${r.achievements[id] ? '' : 'locked'}`} title={ACHIEVEMENTS[id].how}>
            <Icon name="award" small /> {ACHIEVEMENTS[id].name}
          </span>
        ))}
      </div>
      <p className="muted small">Kept in this browser only.</p>
    </div>
  );
}
