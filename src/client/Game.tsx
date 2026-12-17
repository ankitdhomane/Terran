import { useEffect, useMemo, useRef, useState } from 'react';
import {
  actingPlayers,
  bankRate,
  legalRaiderTiles,
  legalRoadSpots,
  legalTownSpots,
  legalVillageSpots,
  type GameView,
} from '../shared/engine';
import type { GameUpdate, RoomInfo } from '../shared/protocol';
import {
  COSTS,
  RESOURCES,
  countTotal,
  emptyCounts,
  type Action,
  type FortuneType,
  type GameState,
  type Player,
  type Resource,
  type ResourceCounts,
} from '../shared/types';
import { BoardView, type Highlights } from './BoardView';
import { socket } from './socket';
import { Avatar, CountsPicker, FORTUNE_INFO, RES_COLOR, RES_ICON, RES_NAME, ResCard, ResourceChoice } from './ui';

type Mode = null | 'road' | 'village' | 'town';
type Modal = null | 'trade' | 'windfall' | 'monopoly' | 'leave';

const asState = (v: GameView) => v as unknown as GameState;
const affords = (p: Player, cost: Partial<ResourceCounts>) => RESOURCES.every((r) => p.hand[r] >= (cost[r] ?? 0));

export function Game({ room, update }: { room: RoomInfo; update: GameUpdate }) {
  const v = update.view;
  const s = asState(v);
  const me = v.players.find((p) => p.id === v.you)!;
  const current = v.players[v.current];
  const myTurn = current.id === v.you;
  const acting = actingPlayers(s);
  const myBuildWindow = (v.phase === 'main' && myTurn) || (v.phase === 'extraBuild' && v.extraBuilder !== null && v.players[v.extraBuilder].id === v.you);
  const nameOf = (id: string) => v.players.find((p) => p.id === id)?.name ?? '?';

  const [mode, setMode] = useState<Mode>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'players' | 'log'>('players');

  useEffect(() => {
    if (!myBuildWindow) setMode(null);
  }, [myBuildWindow]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const act = (a: Action, after?: () => void) =>
    socket.emit('action', a, (r) => {
      if (!r.ok) setError(r.error);
      else {
        setError('');
        after?.();
      }
    });

  // What the board should highlight and what a click does.
  const highlights: Highlights = useMemo(() => {
    if (v.phase === 'setup' && myTurn)
      return v.setupStep?.expect === 'village' ? { vertices: legalVillageSpots(s, me.id) } : { edges: legalRoadSpots(s, me.id) };
    if (v.phase === 'roadBuilding' && myTurn) return { edges: legalRoadSpots(s, me.id) };
    if (v.phase === 'moveRaider' && myTurn) return { tiles: legalRaiderTiles(s) };
    if (myBuildWindow && mode === 'road') return { edges: legalRoadSpots(s, me.id) };
    if (myBuildWindow && mode === 'village') return { vertices: legalVillageSpots(s, me.id) };
    if (myBuildWindow && mode === 'town') return { vertices: legalTownSpots(s, me.id) };
    if (myBuildWindow && mode === null) {
      // No build button picked: show every spot you can afford, so you can build straight from the board.
      const vertices = [
        ...(affords(me, COSTS.village) ? legalVillageSpots(s, me.id) : []),
        ...(affords(me, COSTS.town) ? legalTownSpots(s, me.id) : []),
      ];
      const edges = affords(me, COSTS.road) ? legalRoadSpots(s, me.id) : [];
      return { vertices, edges };
    }
    return {};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, mode, myTurn, myBuildWindow]);

  const onVertex = (vertex: number) => {
    if (v.phase === 'setup') return act({ type: 'placeVillage', vertex });
    if (mode === 'village') return act({ type: 'buildVillage', vertex }, () => setMode(null));
    if (mode === 'town') return act({ type: 'buildTown', vertex }, () => setMode(null));
    // Built straight from the board: your own village becomes a town, an empty spot gets a village.
    return act(v.buildings[vertex] ? { type: 'buildTown', vertex } : { type: 'buildVillage', vertex });
  };
  const onEdge = (edge: number) => {
    if (v.phase === 'setup') return act({ type: 'placeRoad', edge });
    if (v.phase === 'roadBuilding') return act({ type: 'buildRoad', edge });
    return act({ type: 'buildRoad', edge }, () => setMode(null));
  };
  const onTile = (tile: number) => act({ type: 'moveRaider', tile });

  const prompt = (() => {
    if (v.phase === 'ended') return `${nameOf(v.winner!)} wins!`;
    if (v.phase === 'setup')
      return myTurn
        ? `Tap a bubble to place your ${v.setupStep?.round === 1 ? 'second' : 'first'} ${v.setupStep?.expect === 'village' ? 'Village' : 'Road'}`
        : `${current.name} is placing a ${v.setupStep?.expect === 'village' ? 'Village' : 'Road'}`;
    if (v.phase === 'roll') return myTurn ? 'Your turn: roll the dice' : `${current.name} is about to roll`;
    if (v.phase === 'discard')
      return v.pendingDiscards[me.id] ? `Rolled a 7: discard ${v.pendingDiscards[me.id]} cards` : 'Waiting for players to discard';
    if (v.phase === 'moveRaider') return myTurn ? 'Tap a tile to move the Raider' : `${current.name} is moving the Raider`;
    if (v.phase === 'steal') return myTurn ? 'Pick someone to steal from' : `${current.name} is stealing`;
    if (v.phase === 'roadBuilding') return myTurn ? `Place ${v.freeRoads} free Road${v.freeRoads > 1 ? 's' : ''}` : `${current.name} is building roads`;
    if (v.phase === 'extraBuild') {
      const who = v.players[v.extraBuilder!];
      return who.id === me.id ? 'Extra build phase: build now, or tap Done' : `${who.name} is in the extra build phase`;
    }
    if (mode) return `Tap a bubble to build a ${mode === 'road' ? 'Road' : mode === 'village' ? 'Village' : 'Town'}`;
    return myTurn ? 'Trade, build, or end your turn' : `${current.name}'s turn`;
  })();

  const isMyRoll = v.phase === 'roll' && myTurn;
  const primary: { label: string; action: () => void } | null = isMyRoll
    ? { label: 'Roll dice', action: () => act({ type: 'rollDice' }) }
    : v.phase === 'main' && myTurn
      ? { label: 'End turn', action: () => act({ type: 'endTurn' }, () => setModal(null)) }
      : v.phase === 'extraBuild' && myBuildWindow
        ? { label: 'Done building', action: () => act({ type: 'passExtraBuild' }) }
        : null;

  return (
    <div className="game">
      <nav className="rail">
        <button className="rail-btn leave" title="Leave game" onClick={() => setModal('leave')}>
          <Icon name="leave" />
          <span>Leave</span>
        </button>
        <button className="rail-btn" title="Full screen" onClick={toggleFullscreen}>
          <Icon name="fullscreen" />
          <span>Full screen</span>
        </button>
        <div className="rail-code" title="Room code">
          <small>Room</small>
          {room.code}
        </div>
      </nav>

      <main className="stage">
        <BoardView view={v} highlights={highlights} onVertex={onVertex} onEdge={onEdge} onTile={onTile} />
        <div className={`prompt ${acting.includes(me.id) ? 'mine' : ''}`} style={{ '--pc': current.color } as React.CSSProperties}>
          <Avatar name={current.name} color={current.color} size={26} />
          {prompt}
        </div>
        {error && <div className="toast">{error}</div>}
        <div className="turn-box">
          <Dice dice={v.dice} rollKey={`${v.turnNumber}-${v.log.length}`} canRoll={isMyRoll} onRoll={() => act({ type: 'rollDice' })} />
          <div className="turn-controls">
            <Countdown deadline={update.deadline} serverNow={update.serverNow} />
            {primary && (
              <button className="primary turn-btn" onClick={primary.action}>
                {primary.label}
              </button>
            )}
          </div>
        </div>
        {modal === 'trade' && v.phase === 'main' && myTurn && <TradePanel v={v} me={me} act={act} close={() => setModal(null)} />}
        {v.trade && <TradeOffer v={v} me={me} act={act} />}
      </main>

      <aside className="side">
        <div className="tabs">
          <button className={tab === 'players' ? 'on' : ''} onClick={() => setTab('players')}>
            Players
          </button>
          <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>
            Log
          </button>
        </div>
        <LogPanel v={v} hidden={tab !== 'log'} />
        <BankPanel v={v} hidden={tab !== 'log'} />
        <PlayersPanel v={v} acting={acting} members={room.members} hidden={tab !== 'players'} />
      </aside>

      <footer className="dock">
        <div className="dock-cards">
          <Hand me={me} />
          <Fortunes v={v} me={me} myTurn={myTurn} act={act} openModal={setModal} />
        </div>
        <ActionBar v={v} me={me} myTurn={myTurn} myBuildWindow={myBuildWindow} mode={mode} setMode={setMode} act={act} tradeOpen={modal === 'trade'} openModal={setModal} />
      </footer>

      {modal === 'leave' && (
        <Modal title="Leave this game?" close={() => setModal(null)}>
          <p>
            You will be marked offline and your turns will be played automatically when the timer runs out. You can come back with room code <b>{room.code}</b> while the game is still running.
          </p>
          <div className="row">
            <button className="danger grow" onClick={leaveGame}>
              Leave game
            </button>
            <button className="grow" onClick={() => setModal(null)}>
              Stay
            </button>
          </div>
        </Modal>
      )}
      {modal === 'windfall' && <WindfallModal v={v} act={act} close={() => setModal(null)} />}
      {modal === 'monopoly' && (
        <Modal title="Monopoly: pick a resource" close={() => setModal(null)}>
          <ResourceChoice onPick={(r) => act({ type: 'playMonopoly', resource: r }, () => setModal(null))} />
        </Modal>
      )}
      {v.phase === 'discard' && v.pendingDiscards[me.id] && <DiscardModal me={me} need={v.pendingDiscards[me.id]} act={act} />}
      {v.phase === 'steal' && myTurn && (
        <Modal title="Steal a card from…">
          <div className="col">
            {v.stealCandidates.map((id) => {
              const p = v.players.find((x) => x.id === id)!;
              return (
                <button key={id} className="steal-btn" onClick={() => act({ type: 'steal', victim: id })}>
                  <Avatar name={p.name} color={p.color} size={30} /> {p.name} <span className="muted">({v.handCounts[id]} cards)</span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}
      {v.phase === 'ended' && <WinnerModal v={v} room={room} />}
    </div>
  );
}

function leaveGame() {
  sessionStorage.removeItem('terran.room');
  history.replaceState(null, '', '/');
  socket.emit('leaveRoom');
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}

const ICONS: Record<string, React.ReactNode> = {
  leave: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l-4 4 4 4M5 12h11" />,
  fullscreen: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  road: <path d="M5 19L19 5" strokeWidth={4} />,
  village: <path d="M5 20V11l7-7 7 7v9z" />,
  town: <path d="M3 20v-9l5-6 5 6v-2h8v11z" />,
  fortune: <path d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 8.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z" />,
  trade: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" className="icon" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </svg>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function Die({ n, red }: { n: number | null; red?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={`die ${red ? 'red' : ''}`}>
      <rect x={4} y={4} width={92} height={92} rx={20} className="die-face" />
      {n ? PIPS[n].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={n === 1 ? 12 : 9.5} className="die-pip" />) : <text x={50} y={66} className="die-q">?</text>}
    </svg>
  );
}

function Dice({ dice, rollKey, canRoll, onRoll }: { dice: [number, number] | null; rollKey: string; canRoll: boolean; onRoll: () => void }) {
  return (
    <button className={`dice ${canRoll ? 'can-roll' : ''}`} disabled={!canRoll} onClick={onRoll} title={canRoll ? 'Roll the dice' : 'Last roll'}>
      <span className="dice-pair" key={dice ? rollKey : 'none'}>
        <Die n={dice?.[0] ?? null} />
        <Die n={dice?.[1] ?? null} red />
      </span>
    </button>
  );
}

function Countdown({ deadline, serverNow }: { deadline: number | null; serverNow: number }) {
  const offset = useRef(serverNow - Date.now());
  const span = useRef<{ deadline: number | null; total: number }>({ deadline: null, total: 1 });
  useEffect(() => {
    offset.current = serverNow - Date.now();
  }, [serverNow]);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  if (!deadline) return <div className="timer off">No timer</div>;
  const msLeft = Math.max(0, deadline - (Date.now() + offset.current));
  if (span.current.deadline !== deadline) span.current = { deadline, total: Math.max(msLeft, 1000) };
  const left = Math.ceil(msLeft / 1000);
  const frac = Math.min(1, msLeft / Math.max(1, span.current.total));
  const C = 2 * Math.PI * 20;
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className={`timer ${left <= 10 ? 'low' : ''}`} title="Time left for this step">
      <svg viewBox="0 0 48 48" className="timer-ring">
        <circle cx={24} cy={24} r={20} className="track" />
        <circle cx={24} cy={24} r={20} className="bar" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 24 24)" />
      </svg>
      <span className="timer-text">
        {mm}:{ss}
      </span>
    </div>
  );
}

function PlayersPanel({ v, acting, members, hidden }: { v: GameView; acting: string[]; members: RoomInfo['members']; hidden: boolean }) {
  // Show everyone else first, and yourself last, closest to your hand.
  const order = [...v.players.filter((p) => p.id !== v.you), ...v.players.filter((p) => p.id === v.you)];
  return (
    <ul className={`players ${hidden ? 'tab-hidden' : ''}`}>
      {order.map((p) => {
        const i = v.players.indexOf(p);
        const online = members.find((m) => m.id === p.id)?.connected ?? false;
        const isCurrent = i === v.current;
        return (
          <li
            key={p.id}
            className={`pcard ${isCurrent ? 'current' : ''} ${p.id === v.you ? 'me' : ''} ${online ? '' : 'away'}`}
            style={{ '--pc': p.color } as React.CSSProperties}
          >
            <div className="pcard-who">
              <Avatar name={p.name} color={p.color} size={40} />
              <span className="vp" title="Victory points">
                {v.points[p.id]}
              </span>
            </div>
            <div className="pcard-main">
              <div className="pname">
                {p.name}
                {p.id === v.you && <span className="tag">you</span>}
                {!online && <span className="tag off">offline</span>}
                {acting.includes(p.id) && <span className="tag act">{isCurrent ? 'playing' : 'deciding'}</span>}
              </div>
              <div className="stats">
                <span className="stat" title="Resource cards">
                  <span className="mini-card res" />
                  {v.handCounts[p.id]}
                </span>
                <span className="stat" title="Fortune cards">
                  <span className="mini-card fort" />
                  {v.fortuneCounts[p.id]}
                </span>
                <span className={`stat ${v.strongestGuard === p.id ? 'award' : ''}`} title={v.strongestGuard === p.id ? 'Strongest Guard (+2 points)' : 'Guards played'}>
                  🛡️ {p.guardsPlayed}
                </span>
                <span className={`stat ${v.grandRoute === p.id ? 'award' : ''}`} title={v.grandRoute === p.id ? 'Grand Route (+2 points)' : 'Longest road'}>
                  🛤️ {p.longestRoad}
                </span>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function BankPanel({ v, hidden }: { v: GameView; hidden: boolean }) {
  return (
    <div className={`bank-panel ${hidden ? 'tab-hidden' : ''}`} title="Cards left in the bank">
      <span className="bank-label">🏦 Bank</span>
      {RESOURCES.map((r) => (
        <ResCard key={r} r={r} small count={v.bank ? v.bank[r] : undefined} />
      ))}
      <span className="rescard small fortune-back" title="Fortune cards left">
        <span className="rc-icon">✦</span>
        <b className="rc-count">{v.fortuneDeckCount}</b>
      </span>
    </div>
  );
}

function LogPanel({ v, hidden }: { v: GameView; hidden: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo(0, ref.current.scrollHeight);
  }, [v.log.length, hidden]);
  const colorOf = Object.fromEntries(v.players.map((p) => [p.id, p.color]));
  return (
    <div className={`log ${hidden ? 'tab-hidden' : ''}`} ref={ref}>
      {v.log.slice(-120).map((l, i) => (
        <div key={i} className="log-line">
          {l.player && <span className="log-dot" style={{ background: colorOf[l.player] }} />}
          <span>{l.text}</span>
        </div>
      ))}
    </div>
  );
}

function Hand({ me }: { me: Player }) {
  return (
    <div className="hand">
      {RESOURCES.map((r) => (
        <ResCard key={r} r={r} count={me.hand[r]} dim={!me.hand[r]} />
      ))}
    </div>
  );
}

function Fortunes(p: { v: GameView; me: Player; myTurn: boolean; act: (a: Action) => void; openModal: (m: Modal) => void }) {
  const { v, me } = p;
  const all: { card: FortuneType; fresh: boolean }[] = [
    ...me.fortunes.map((card) => ({ card, fresh: false })),
    ...me.newFortunes.map((card) => ({ card, fresh: true })),
  ];
  if (!all.length) return null;
  const canPlay = (card: FortuneType, fresh: boolean) => {
    if (fresh || !p.myTurn || v.fortunePlayedThisTurn || card === 'victoryPoint') return false;
    if (card === 'guard') return v.phase === 'roll' || v.phase === 'main';
    return v.phase === 'main';
  };
  const play = (card: FortuneType) => {
    if (card === 'guard') p.act({ type: 'playGuard' });
    if (card === 'roadBuilder') p.act({ type: 'playRoadBuilder' });
    if (card === 'windfall') p.openModal('windfall');
    if (card === 'monopoly') p.openModal('monopoly');
  };
  return (
    <div className="fortunes">
      {all.map(({ card, fresh }, i) => (
        <button
          key={i}
          className={`fortune ${fresh ? 'fresh' : ''}`}
          disabled={!canPlay(card, fresh)}
          onClick={() => play(card)}
          title={FORTUNE_INFO[card].text + (fresh ? ' (playable next turn)' : '')}
        >
          <span className="f-icon">{FORTUNE_INFO[card].icon}</span>
          <small>{FORTUNE_INFO[card].name}</small>
          {fresh && <em>new</em>}
        </button>
      ))}
    </div>
  );
}

function CostDots({ cost }: { cost: Partial<ResourceCounts> }) {
  return (
    <span className="cost">
      {RESOURCES.flatMap((r) => Array.from({ length: cost[r] ?? 0 }, (_, i) => <i key={r + i} style={{ background: RES_COLOR[r] }} />))}
    </span>
  );
}

function ActionBar(p: {
  v: GameView;
  me: Player;
  myTurn: boolean;
  myBuildWindow: boolean;
  mode: Mode;
  setMode: (m: Mode) => void;
  act: (a: Action) => void;
  tradeOpen: boolean;
  openModal: (m: Modal) => void;
}) {
  const { v, me, myTurn, myBuildWindow, mode, setMode, act } = p;
  const s = asState(v);
  const toggle = (m: Mode) => setMode(mode === m ? null : m);
  const off = !myBuildWindow || v.phase === 'ended';
  const btn = (key: string, label: string, icon: keyof typeof ICONS, disabled: boolean, onClick: () => void, opts: { on?: boolean; left?: number; cost?: Partial<ResourceCounts> } = {}) => (
    <button key={key} className={`build ${opts.on ? 'on' : ''}`} disabled={disabled} onClick={onClick} title={label}>
      <Icon name={icon} />
      <span className="build-label">{label}</span>
      {opts.cost && <CostDots cost={opts.cost} />}
      {opts.left !== undefined && <b className="left">{opts.left}</b>}
    </button>
  );
  return (
    <div className="actions">
      {btn('trade', 'Trade', 'trade', !(v.phase === 'main' && myTurn), () => p.openModal(p.tradeOpen ? null : 'trade'), { on: p.tradeOpen })}
      {btn('fortune', 'Fortune', 'fortune', off || !affords(me, COSTS.fortune) || !v.fortuneDeckCount, () => act({ type: 'buyFortune' }), { cost: COSTS.fortune, left: v.fortuneDeckCount })}
      {btn('road', 'Road', 'road', off || !affords(me, COSTS.road) || !legalRoadSpots(s, me.id).length, () => toggle('road'), { on: mode === 'road', left: me.roadsLeft, cost: COSTS.road })}
      {btn('village', 'Village', 'village', off || !affords(me, COSTS.village) || !legalVillageSpots(s, me.id).length, () => toggle('village'), {
        on: mode === 'village',
        left: me.villagesLeft,
        cost: COSTS.village,
      })}
      {btn('town', 'Town', 'town', off || !affords(me, COSTS.town) || !legalTownSpots(s, me.id).length, () => toggle('town'), { on: mode === 'town', left: me.townsLeft, cost: COSTS.town })}
    </div>
  );
}

function Modal(p: { title: string; close?: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-back" onClick={p.close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row spread">
          <h3>{p.title}</h3>
          {p.close && (
            <button className="x" onClick={p.close}>
              ✕
            </button>
          )}
        </div>
        {p.children}
      </div>
    </div>
  );
}

function TradePanel({ v, me, act, close }: { v: GameView; me: Player; act: (a: Action, after?: () => void) => void; close: () => void }) {
  const [give, setGive] = useState(emptyCounts());
  const [get, setGet] = useState(emptyCounts());
  const others = v.players.filter((p) => p.id !== me.id);
  const [to, setTo] = useState<string[]>(others.map((p) => p.id));
  const s = asState(v);
  const rate = Object.fromEntries(RESOURCES.map((r) => [r, bankRate(s, me.id, r)])) as Record<Resource, number>;

  // A bank trade is "rate x one resource" for "1 x another".
  const giveKinds = RESOURCES.filter((r) => give[r] > 0);
  const getKinds = RESOURCES.filter((r) => get[r] > 0);
  const bankOk =
    giveKinds.length === 1 &&
    getKinds.length === 1 &&
    giveKinds[0] !== getKinds[0] &&
    give[giveKinds[0]] === rate[giveKinds[0]] &&
    get[getKinds[0]] === 1 &&
    (!v.bank || v.bank[getKinds[0]] >= 1);
  const offerOk = countTotal(give) > 0 && countTotal(get) > 0 && to.length > 0 && !RESOURCES.some((r) => give[r] && get[r]);
  const reset = () => {
    setGive(emptyCounts());
    setGet(emptyCounts());
  };

  return (
    <div className="trade-panel">
      <div className="tp-head">
        <h3>Trade</h3>
        <button className="x" onClick={close} title="Close">
          ✕
        </button>
      </div>
      <div className="tp-row">
        <span className="tp-label">You give</span>
        <div className="tp-cards">
          {RESOURCES.map((r) => (
            <div key={r} className="tp-cell">
              <ResCard r={r} count={give[r] || undefined} dim={!me.hand[r]} disabled={give[r] >= me.hand[r]} onClick={() => setGive({ ...give, [r]: give[r] + 1 })} title={`Add ${RES_NAME[r]} (you have ${me.hand[r]})`} />
              <button className="minus" disabled={!give[r]} onClick={() => setGive({ ...give, [r]: give[r] - 1 })}>
                −
              </button>
              <small className={`rate ${rate[r] < 4 ? 'port' : ''}`}>{rate[r]}:1</small>
            </div>
          ))}
        </div>
      </div>
      <div className="tp-row">
        <span className="tp-label">You get</span>
        <div className="tp-cards">
          {RESOURCES.map((r) => (
            <div key={r} className="tp-cell">
              <ResCard r={r} count={get[r] || undefined} onClick={() => setGet({ ...get, [r]: get[r] + 1 })} title={`Ask for ${RES_NAME[r]}`} />
              <button className="minus" disabled={!get[r]} onClick={() => setGet({ ...get, [r]: get[r] - 1 })}>
                −
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="tp-to">
        <span className="tp-label">Offer to</span>
        {others.map((p) => {
          const on = to.includes(p.id);
          return (
            <button key={p.id} className={`chip ${on ? 'on' : ''}`} style={{ '--pc': p.color } as React.CSSProperties} onClick={() => setTo(on ? to.filter((x) => x !== p.id) : [...to, p.id])}>
              <Avatar name={p.name} color={p.color} size={20} />
              {p.name}
            </button>
          );
        })}
      </div>
      <div className="tp-actions">
        <button
          className="primary grow"
          disabled={!offerOk}
          onClick={() => act({ type: 'offerTrade', give, get, to: to.length === others.length ? null : to }, () => (reset(), close()))}
        >
          🤝 Offer to {to.length === others.length ? 'everyone' : `${to.length} player${to.length === 1 ? '' : 's'}`}
        </button>
        <button
          className="bank-btn grow"
          disabled={!bankOk}
          title="Give the bank its rate of one resource for 1 of another"
          onClick={() => act({ type: 'bankTrade', give: giveKinds[0], get: getKinds[0] }, reset)}
        >
          🏦 Trade with bank{giveKinds.length === 1 ? ` (${rate[giveKinds[0]]}:1)` : ''}
        </button>
      </div>
    </div>
  );
}

function OfferRow({ who, dir, counts }: { who: Player; dir: 'in' | 'out'; counts: ResourceCounts }) {
  return (
    <div className="offer-row">
      <Avatar name={who.name} color={who.color} size={34} />
      <span className={`arrow ${dir}`} title={dir === 'in' ? 'You receive' : 'You give'}>
        {dir === 'in' ? '⬇' : '⬆'}
      </span>
      <span className="offer-cards">
        {RESOURCES.filter((r) => counts[r] > 0).map((r) => (
          <ResCard key={r} r={r} small count={counts[r]} />
        ))}
      </span>
    </div>
  );
}

/** Small +/- card pickers used to write a counter-offer. */
function CounterEditor({ me, base, onSend, onCancel }: { me: Player; base: { give: ResourceCounts; get: ResourceCounts }; onSend: (give: ResourceCounts, get: ResourceCounts) => void; onCancel: () => void }) {
  // From my side: I give what they asked for, and get what they offered.
  const [give, setGive] = useState({ ...base.get });
  const [get, setGet] = useState({ ...base.give });
  const row = (label: string, value: ResourceCounts, set: (c: ResourceCounts) => void, max?: ResourceCounts) => (
    <div className="ce-row">
      <span className="tp-label">{label}</span>
      {RESOURCES.map((r) => (
        <div key={r} className="ce-cell">
          <ResCard r={r} small count={value[r] || undefined} dim={!!max && !max[r]} disabled={!!max && value[r] >= max[r]} onClick={() => set({ ...value, [r]: value[r] + 1 })} />
          <button className="minus" disabled={!value[r]} onClick={() => set({ ...value, [r]: value[r] - 1 })}>
            −
          </button>
        </div>
      ))}
    </div>
  );
  const ok = countTotal(give) > 0 && countTotal(get) > 0 && RESOURCES.every((r) => give[r] <= me.hand[r]) && !RESOURCES.some((r) => give[r] && get[r]);
  return (
    <div className="counter-editor">
      {row('You give', give, setGive, me.hand)}
      {row('You get', get, setGet)}
      <div className="offer-buttons">
        <button className="sq" title="Back" onClick={onCancel}>
          ←
        </button>
        <button className="sq ok wide" disabled={!ok} onClick={() => onSend(give, get)}>
          Send counter
        </button>
      </div>
    </div>
  );
}

function TradeOffer({ v, me, act }: { v: GameView; me: Player; act: (a: Action, after?: () => void) => void }) {
  const t = v.trade!;
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const mine = t.from === me.id;
  const from = v.players.find((p) => p.id === t.from)!;
  const forMe = !t.to || t.to.includes(me.id);
  if (!mine && !forMe) return null;
  const myResponse = t.responses[me.id];
  const canGive = RESOURCES.every((r) => me.hand[r] >= t.get[r]);
  const targets = v.players.filter((p) => p.id !== t.from && (!t.to || t.to.includes(p.id)));

  return (
    <div className={`trade-offer ${open ? '' : 'closed'}`}>
      <button className="offer-head" onClick={() => setOpen(!open)}>
        <Avatar name={from.name} color={from.color} size={30} />
        <b>{mine ? 'Your trade offer' : `${from.name} offers a trade`}</b>
        <span className="chev">{open ? '⌃' : '⌄'}</span>
      </button>
      {open && mine && (
        <div className="offer-list">
          {targets.map((p) => {
            const r = t.responses[p.id];
            const c = r === 'counter' ? t.counters?.[p.id] : null;
            const terms = c ?? t;
            return (
              <div key={p.id} className={`offer-box ${r ?? 'wait'}`}>
                <div className="offer-box-head">
                  <Avatar name={p.name} color={p.color} size={22} />
                  <b>{p.name}</b>
                  <span className="resp-label">{r === 'accept' ? 'accepts' : r === 'reject' ? 'declines' : r === 'counter' ? 'counter-offer' : 'thinking…'}</span>
                </div>
                {(r === 'accept' || r === 'counter') && (
                  <div className="offer-box-body">
                    <div>
                      <OfferRow who={p} dir="in" counts={terms.get} />
                      <OfferRow who={me} dir="out" counts={terms.give} />
                    </div>
                    <button className="sq ok" title={`Trade with ${p.name}`} onClick={() => act({ type: 'confirmTrade', with: p.id })}>
                      ✓
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <div className="offer-buttons">
            <button className="sq no wide" onClick={() => act({ type: 'cancelTrade' })}>
              ✕ Cancel offer
            </button>
          </div>
        </div>
      )}
      {open && !mine && !editing && (
        <div className="offer-main">
          <div>
            <OfferRow who={from} dir="in" counts={t.give} />
            <OfferRow who={me} dir="out" counts={t.get} />
          </div>
          <div className="offer-buttons">
            <button className="sq" title="Make a counter-offer" onClick={() => setEditing(true)} disabled={v.phase !== 'main'}>
              ✎
            </button>
            <button className={`sq no ${myResponse === 'reject' ? 'picked' : ''}`} title="Decline" onClick={() => act({ type: 'respondTrade', response: 'reject' })}>
              ✕
            </button>
            <button className={`sq ok ${myResponse === 'accept' ? 'picked' : ''}`} title="Accept" disabled={!canGive} onClick={() => act({ type: 'respondTrade', response: 'accept' })}>
              ✓
            </button>
          </div>
          {myResponse && <small className="muted">{myResponse === 'accept' ? 'You accepted. Waiting for ' + from.name + '.' : myResponse === 'counter' ? 'Counter-offer sent.' : 'You declined.'}</small>}
          {!canGive && !myResponse && <small className="muted">You don't have the cards they want. Try a counter-offer.</small>}
        </div>
      )}
      {open && !mine && editing && (
        <CounterEditor
          me={me}
          base={t}
          onCancel={() => setEditing(false)}
          onSend={(give, get) => act({ type: 'counterTrade', give, get }, () => setEditing(false))}
        />
      )}
    </div>
  );
}

function DiscardModal({ me, need, act }: { me: Player; need: number; act: (a: Action) => void }) {
  const [cards, setCards] = useState(emptyCounts());
  return (
    <Modal title={`Discard ${need} cards`}>
      <p className="muted">Tap your cards to pick which ones to give up.</p>
      <CountsPicker value={cards} onChange={setCards} max={me.hand} />
      <button className="primary" disabled={countTotal(cards) !== need} onClick={() => act({ type: 'discard', cards })}>
        Discard {countTotal(cards)}/{need}
      </button>
    </Modal>
  );
}

function WindfallModal({ v, act, close }: { v: GameView; act: (a: Action, after?: () => void) => void; close: () => void }) {
  const [first, setFirst] = useState<Resource | null>(null);
  return (
    <Modal title={first ? `Windfall: ${RES_ICON[first]} and…` : 'Windfall: pick 2 resources'} close={close}>
      <ResourceChoice
        disabled={(r) => (v.bank ? v.bank[r] < (first === r ? 2 : 1) : false)}
        onPick={(r) => (first ? act({ type: 'playWindfall', resources: [first, r] }, close) : setFirst(r))}
      />
    </Modal>
  );
}

function WinnerModal({ v, room }: { v: GameView; room: RoomInfo }) {
  const winner = v.players.find((p) => p.id === v.winner)!;
  const ranked = [...v.players].sort((a, b) => v.points[b.id] - v.points[a.id]);
  const isHost = room.hostId === v.you;
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState('');
  if (hidden) return null;
  return (
    <Modal title={`🏆 ${winner.name} wins!`} close={() => setHidden(true)}>
      <ol>
        {ranked.map((p) => (
          <li key={p.id}>
            <span className="swatch" style={{ background: p.color }} /> {p.name}: {v.points[p.id]} points
          </li>
        ))}
      </ol>
      {isHost ? (
        <div className="col">
          <button className="primary big" onClick={() => socket.emit('rematch', false, (r) => setError(r.ok ? '' : r.error))}>
            🔄 Play again (new map)
          </button>
          <button className="big" onClick={() => socket.emit('rematch', true, (r) => setError(r.ok ? '' : r.error))}>
            🗺️ Replay the same map
          </button>
          <button onClick={() => socket.emit('newGame', (r) => setError(r.ok ? '' : r.error))}>Back to lobby to change settings</button>
          {error && <div className="error">{error}</div>}
        </div>
      ) : (
        <p className="muted">Waiting for the host to start the next game…</p>
      )}
    </Modal>
  );
}
