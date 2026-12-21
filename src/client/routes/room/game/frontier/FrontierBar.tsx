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
  return (
    <div className="frontier-bar" title="Each ship on the Omen die sails the fleet one space. When it lands, the island's active wardens must match the number of towns.">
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
      {face === 'ship' ? <PirateShip /> : face ? <GuildMark /> : '?'}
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

/** The Omen die's guild face: a white castle on the guild's colour. */
function GuildMark() {
  return (
    <svg viewBox="-12 -12 24 24" className="guild-mark" aria-hidden="true">
      <path
        d="M-9,9 L-9,-3 L-9,-6 L-7,-6 L-7,-4 L-5,-4 L-5,-6 L-3,-6 L-3,-3 L-2,-3 L-2,-8 L0,-10 L2,-8 L2,-3 L3,-3 L3,-6 L5,-6 L5,-4 L7,-4 L7,-6 L9,-6 L9,9 Z"
        fill="#fff"
        stroke="rgba(0,0,0,.35)"
        strokeWidth={0.8}
        strokeLinejoin="round"
      />
      <path d="M-2.5,9 L-2.5,4 A2.5,2.5 0 0 1 2.5,4 L2.5,9 Z" fill="var(--gc)" />
      <rect x={-6.5} y={-1} width={2} height={3} rx={0.6} fill="var(--gc)" />
      <rect x={4.5} y={-1} width={2} height={3} rx={0.6} fill="var(--gc)" />
      <path d="M0,-10 L0,-13.5 L3.5,-12.3 L0,-11" fill="#fff" stroke="#fff" strokeWidth={0.6} />
    </svg>
  );
}

/** The Omen die's ship face: the raiders' black-sailed ship, one step closer. */
export function PirateShip() {
  return (
    <svg viewBox="-12 -12 24 24" className="pirate-ship" aria-hidden="true">
      <path d="M-11,9 Q0,11.5 11,9" stroke="#0e7fa6" strokeWidth={1.4} fill="none" strokeLinecap="round" />
      <path d="M-10,3 L10,3 L7,8.5 L-7,8.5 Z" fill="#3b2a1e" stroke="#1c140d" strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M0,-11 L0,3" stroke="#1c140d" strokeWidth={1.4} />
      <path d="M0.8,-9.5 Q7,-6 0.8,1 Z" fill="#111827" />
      <path d="M-0.8,-8 Q-7,-4 -0.8,1 Z" fill="#1f2937" />
      <circle cx={3.2} cy={-4.6} r={1.5} fill="#fff" />
      <path d="M2.3,-2.6 L4.1,-2.6" stroke="#fff" strokeWidth={0.9} strokeLinecap="round" />
      <path d="M0,-11 L4.5,-10 L0,-9" fill="#e11d48" />
    </svg>
  );
}
