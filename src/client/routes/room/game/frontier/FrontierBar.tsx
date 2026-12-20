import type { GameView } from '@shared/engine';
import { islandDefence, raidStrength } from '@shared/frontier';
import { GUILD_COLOR } from '@client/lib/resources';
import { GUILD_NAMES } from '@shared/frontier';
import type { OmenFace } from '@shared/types';
import { asState } from '../state';

/** The raiders' fleet track, the last Omen die face, and raiders vs island strength. */
export function FrontierBar({ v }: { v: GameView }) {
  const f = v.frontier;
  if (!f) return null;
  const s = asState(v);
  const len = f.fleetLength;
  const raiders = raidStrength(s);
  const island = islandDefence(s);
  const omen = f.omen;
  return (
    <div className="frontier-bar" title="Each ship on the Omen die sails the fleet one space. When it lands, the island's active wardens must match the number of towns.">
      <OmenDie face={omen} />
      <div className="fleet">
        <div className="fleet-track" style={{ '--n': len } as React.CSSProperties}>
          {Array.from({ length: len + 1 }, (_, i) => (
            <span key={i} className={`fleet-dot ${i === len ? 'land' : ''} ${i === f.fleet ? 'here' : ''}`}>
              {i === f.fleet && <ShipIcon />}
            </span>
          ))}
        </div>
        <div className="fleet-score">
          <span className={raiders > island ? 'bad' : ''}>Raiders {raiders}</span>
          <span className={island >= raiders ? 'good' : ''}>Island {island}</span>
          {f.raids === 0 && <span className="muted">Robber waits</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * Desktop: the same fleet, bigger and upright in the left rail, so a coming raid is hard to miss.
 * The fleet sails down the column towards the landing space at the bottom.
 */
export function FleetRail({ v }: { v: GameView }) {
  const f = v.frontier;
  if (!f) return null;
  const s = asState(v);
  const len = f.fleetLength;
  const raiders = raidStrength(s);
  const island = islandDefence(s);
  const left = len - f.fleet;
  return (
    <div className={`fleet-rail ${left <= 2 ? 'close' : ''}`} title="Each ship on the Omen die sails the fleet one space. When it lands, the island's active wardens must match the number of towns.">
      <span className="fr-label">Omen</span>
      <OmenDie face={f.omen} />
      <span className="fr-label">Raiders' fleet</span>
      <div className="fr-track">
        {Array.from({ length: len + 1 }, (_, i) => (
          <span key={i} className={`fleet-dot ${i === len ? 'land' : ''} ${i === f.fleet ? 'here' : ''} ${i < f.fleet ? 'past' : ''}`}>
            {i === f.fleet && <ShipIcon />}
          </span>
        ))}
      </div>
      <span className="fr-left">{left === 0 ? 'Landed!' : `${left} to land`}</span>
      <div className="fr-score">
        <span className={raiders > island ? 'bad' : ''}>
          <b>{raiders}</b> Raiders
        </span>
        <span className={island >= raiders ? 'good' : ''}>
          <b>{island}</b> Island
        </span>
      </div>
      {f.raids === 0 && <span className="fr-label">Robber waits</span>}
    </div>
  );
}

export function OmenDie({ face }: { face: OmenFace | null }) {
  const label = face === null ? 'Omen die' : face === 'ship' ? 'Ship' : `${GUILD_NAMES[face]} omen`;
  return (
    <span className={`omen ${face ?? 'none'}`} title={label} style={face && face !== 'ship' ? ({ '--gc': GUILD_COLOR[face] } as React.CSSProperties) : undefined}>
      {face === 'ship' ? <ShipIcon /> : face ? <GuildMark /> : '?'}
    </span>
  );
}

function ShipIcon() {
  return (
    <svg viewBox="-12 -12 24 24" className="ship" aria-hidden="true">
      <path d="M-9,3 L9,3 L6,8 L-6,8 Z" fill="#3b2a1e" />
      <path d="M0,-9 L0,3" stroke="#3b2a1e" strokeWidth={1.6} />
      <path d="M1,-9 L8,1 L1,1 Z" fill="#e11d48" />
      <path d="M-1,-7 L-7,1 L-1,1 Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth={0.6} />
    </svg>
  );
}

/** A small hall: the Omen die's guild face. */
function GuildMark() {
  return (
    <svg viewBox="-12 -12 24 24" className="guild-mark" aria-hidden="true">
      <path d="M-8,8 L-8,-2 L0,-8 L8,-2 L8,8 Z" fill="#fff" />
      <rect x={-2.5} y={2} width={5} height={6} fill="var(--gc)" />
    </svg>
  );
}
