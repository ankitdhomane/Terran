import type { GameView } from '@shared/engine';
import { GOOD_NAMES, GUILD_NAMES, PERK_NAMES, earnsCapital, guildBlocker, guildPrice, rampartCount, rampartSpots } from '@shared/frontier';
import { FRONTIER_COSTS, FRONTIER_LIMITS, GUILDS, GUILD_GOOD, type Guild, type Player } from '@shared/types';
import { ResCard } from '@client/components/ResCard';
import { GUILD_COLOR } from '@client/lib/resources';
import { CostDots } from '../dock/ActionBar';
import { affords, asState } from '../state';
import type { Act, Mode } from '../types';

export const PERK_TEXT: Record<Guild, string> = {
  learning: 'When a roll gives you nothing, take 1 resource of your choice.',
  commerce: 'Trade goods with the bank at 2:1.',
  order: 'Promote Guards to Champions.',
};

/** Guild tracks, Capitals and Ramparts: everything you spend goods and towns on. */
export function GuildPanel(p: { v: GameView; me: Player; canBuild: boolean; act: Act; setMode: (m: Mode) => void; close: () => void }) {
  const { v, me, act } = p;
  const f = v.frontier!;
  const mine = me.frontier!;
  const s = asState(v);
  const ramparts = rampartSpots(s, me.id);
  return (
    <div className="trade-panel guild-panel">
      <div className="tp-head">
        <h3>Guilds</h3>
        <button className="x" onClick={p.close} title="Close">
          ✕
        </button>
      </div>
      {GUILDS.map((g) => {
        const level = mine.guilds[g];
        const why = guildBlocker(s, me.id, g);
        const cap = f.capitals[g];
        const holder = cap ? v.players.find((x) => x.id === cap.owner) : null;
        return (
          <div key={g} className="guild-row" style={{ '--gc': GUILD_COLOR[g] } as React.CSSProperties}>
            <ResCard r={GUILD_GOOD[g]} count={mine.goods[GUILD_GOOD[g]]} small />
            <div className="guild-info">
              <b>{GUILD_NAMES[g]}</b>
              <div className="guild-steps" aria-label={`Level ${level} of 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className={`step ${n <= level ? 'on' : ''} ${n === 3 ? 'perk' : ''} ${n === 4 ? 'cap' : ''}`} title={n === 3 ? PERK_NAMES[g] : n === 4 ? 'Capital' : `Level ${n}`} />
                ))}
              </div>
              <small>
                {level >= 3 ? `${PERK_NAMES[g]}: ${PERK_TEXT[g]}` : `Level 3: ${PERK_NAMES[g]}. ${PERK_TEXT[g]}`}
                {holder ? ` Capital: ${holder.id === me.id ? 'yours' : holder.name}.` : ' Level 4 raises the Capital (+2).'}
              </small>
            </div>
            <button className="primary guild-buy" disabled={!p.canBuild || !!why} title={why ?? undefined} onClick={() => {
                // A level that earns the Capital first asks which Town it goes on.
                if (!earnsCapital(s, me.id, g)) return act({ type: 'buyGuildLevel', guild: g });
                p.setMode(`capital-${g}`);
                p.close();
              }}
            >
              {level >= 5 ? 'Top' : `Level ${level + 1}`}
              {level < 5 && <small>{guildPrice(s, level)} {GOOD_NAMES[GUILD_GOOD[g]]}</small>}
            </button>
          </div>
        );
      })}
      <div className="guild-row rampart-row">
        <div className="guild-info">
          <b>Rampart</b>
          <small>
            Built under a Town. Each one lets you hold 2 more cards on a 7. {rampartCount(s, me.id)}/{FRONTIER_LIMITS.ramparts} built.
          </small>
        </div>
        <button
          className="guild-buy"
          disabled={!p.canBuild || !ramparts.length || !affords(me, FRONTIER_COSTS.rampart)}
          onClick={() => {
            p.setMode('rampart');
            p.close();
          }}
        >
          Build <CostDots cost={FRONTIER_COSTS.rampart} />
        </button>
      </div>
    </div>
  );
}
