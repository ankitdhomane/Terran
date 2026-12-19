import type { GameView } from '@shared/engine';
import { RANK_NAMES, canAct, canChase, moveSpots, promoteBlocker, pushTargets, robberLocked } from '@shared/frontier';
import { FRONTIER_COSTS, type Player } from '@shared/types';
import { CostDots } from '../dock/ActionBar';
import { affords, asState } from '../state';
import type { Act, Mode } from '../types';

/** What you can do with the warden you tapped. */
export function WardenPanel(p: { v: GameView; me: Player; vertex: number; mainPhase: boolean; canBuild: boolean; mode: Mode; setMode: (m: Mode) => void; act: Act; close: () => void }) {
  const { v, me, vertex, act } = p;
  const s = asState(v);
  const w = v.frontier?.wardens[vertex];
  if (!w || w.owner !== me.id) return null;
  const ready = p.mainPhase && canAct(s, w);
  const why = promoteBlocker(s, me.id, vertex);
  const state = w.active ? (canAct(s, w) ? 'Active' : 'Active from next turn') : 'Idle';
  return (
    <div className="warden-panel">
      <div className="tp-head">
        <h3>
          {RANK_NAMES[w.rank]} <small className="muted">{state}</small>
        </h3>
        <button className="x" onClick={p.close} title="Close">
          ✕
        </button>
      </div>
      {p.mode === 'moveWarden' || p.mode === 'pushWarden' ? (
        <div className="wp-row">
          <span className="muted">{p.mode === 'moveWarden' ? 'Tap an empty spot on your roads.' : 'Tap a weaker rival warden on your roads.'}</span>
          <button onClick={() => p.setMode(null)}>Cancel</button>
        </div>
      ) : (
        <div className="wp-row">
          {!w.active && (
            <button className="primary" disabled={!p.canBuild || !affords(me, FRONTIER_COSTS.activate)} onClick={() => act({ type: 'activateWarden', vertex })}>
              Activate <CostDots cost={FRONTIER_COSTS.activate} />
            </button>
          )}
          <button disabled={!p.canBuild || !!why || !affords(me, FRONTIER_COSTS.promote)} title={why ?? undefined} onClick={() => act({ type: 'promoteWarden', vertex })}>
            Promote <CostDots cost={FRONTIER_COSTS.promote} />
          </button>
          <button disabled={!ready || !moveSpots(s, me.id, vertex).length} onClick={() => p.setMode('moveWarden')}>
            Move
          </button>
          <button disabled={!ready || !pushTargets(s, me.id, vertex).length} onClick={() => p.setMode('pushWarden')}>
            Push
          </button>
          <button
            disabled={!ready || !canChase(s, vertex)}
            title={robberLocked(s) ? 'The Robber waits until the raiders first land' : undefined}
            onClick={() => act({ type: 'chaseRobber', vertex }, p.close)}
          >
            Chase Robber
          </button>
        </div>
      )}
    </div>
  );
}
