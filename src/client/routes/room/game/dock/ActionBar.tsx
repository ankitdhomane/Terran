import { legalRoadSpots, legalTownSpots, legalVillageSpots, type GameView } from '@shared/engine';
import { wardenCount, wardenSpots } from '@shared/frontier';
import { COSTS, FRONTIER_COSTS, FRONTIER_LIMITS, RESOURCES, type Player, type ResourceCounts } from '@shared/types';
import { Icon, ICONS } from '@client/components/Icon';
import { RES_COLOR } from '@client/lib/resources';
import { affords, asState } from '../state';
import type { Act, Mode, ModalKind } from '../types';

export function CostDots({ cost }: { cost: Partial<ResourceCounts> }) {
  return (
    <span className="cost">
      {RESOURCES.flatMap((r) => Array.from({ length: cost[r] ?? 0 }, (_, i) => <i key={r + i} style={{ background: RES_COLOR[r] }} />))}
    </span>
  );
}

export function ActionBar(p: {
  v: GameView;
  me: Player;
  myTurn: boolean;
  myBuildWindow: boolean;
  mode: Mode;
  setMode: (m: Mode) => void;
  act: Act;
  tradeOpen: boolean;
  guildsOpen?: boolean;
  openModal: (m: ModalKind) => void;
}) {
  const { v, me, myTurn, myBuildWindow, mode, setMode, act } = p;
  const s = asState(v);
  const toggle = (m: Mode) => setMode(mode === m ? null : m);
  const off = !myBuildWindow || v.phase === 'ended';
  const btn = (key: string, label: string, icon: keyof typeof ICONS, disabled: boolean, onClick: () => void, opts: { on?: boolean; left?: number; cost?: Partial<ResourceCounts>; piece?: boolean } = {}) => (
    <button
      key={key}
      className={`build ${key} ${opts.on ? 'on' : ''} ${opts.piece ? 'piece' : ''}`}
      style={opts.piece ? ({ '--pc': me.color } as React.CSSProperties) : undefined}
      disabled={disabled}
      onClick={onClick}
      title={label}
    >
      <Icon name={icon} />
      <span className="build-label">{label}</span>
      {opts.cost && <CostDots cost={opts.cost} />}
      {opts.left !== undefined && <b className="left">{opts.left}</b>}
    </button>
  );
  return (
    <div className="actions">
      {btn('trade', 'Trade', 'trade', !(v.phase === 'main' && myTurn), () => p.openModal(p.tradeOpen ? null : 'trade'), { on: p.tradeOpen })}
      {v.frontier ? (
        <>
          {btn('guilds', 'Guilds', 'star', v.phase === 'ended', () => p.openModal(p.guildsOpen ? null : 'guilds'), { on: p.guildsOpen })}
          {btn('warden', 'Warden', 'shield', off || !affords(me, FRONTIER_COSTS.warden) || !wardenSpots(s, me.id).length || wardenCount(s, me.id, 1) >= FRONTIER_LIMITS.wardensPerRank, () => toggle('warden'), {
            on: mode === 'warden',
            left: FRONTIER_LIMITS.wardensPerRank - wardenCount(s, me.id, 1),
            cost: FRONTIER_COSTS.warden,
            piece: true,
          })}
        </>
      ) : (
        btn('fortune', 'Fortune', 'fortune', off || !affords(me, COSTS.fortune) || !v.fortuneDeckCount, () => act({ type: 'buyFortune' }), { cost: COSTS.fortune, left: v.fortuneDeckCount })
      )}
      {btn('road', 'Road', 'road', off || !affords(me, COSTS.road) || !legalRoadSpots(s, me.id).length, () => toggle('road'), { on: mode === 'road', left: me.roadsLeft, cost: COSTS.road, piece: true })}
      {btn('village', 'Village', 'village', off || !affords(me, COSTS.village) || !legalVillageSpots(s, me.id).length, () => toggle('village'), {
        on: mode === 'village',
        left: me.villagesLeft,
        cost: COSTS.village,
        piece: true,
      })}
      {btn('town', 'Town', 'town', off || !affords(me, COSTS.town) || !legalTownSpots(s, me.id).length, () => toggle('town'), { on: mode === 'town', left: me.townsLeft, cost: COSTS.town, piece: true })}
    </div>
  );
}
