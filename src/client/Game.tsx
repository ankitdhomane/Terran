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
import { CountsLine, CountsPicker, FORTUNE_INFO, RES_ICON, RES_NAME, ResourceChoice } from './ui';

type Mode = null | 'road' | 'village' | 'town';
type Modal = null | 'trade' | 'windfall' | 'monopoly';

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
    return {};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, mode, myTurn, myBuildWindow]);

  const onVertex = (vertex: number) => {
    if (v.phase === 'setup') return act({ type: 'placeVillage', vertex });
    if (mode === 'village') return act({ type: 'buildVillage', vertex }, () => setMode(null));
    if (mode === 'town') return act({ type: 'buildTown', vertex }, () => setMode(null));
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
        ? `Place your ${v.setupStep?.round === 1 ? 'second' : 'first'} ${v.setupStep?.expect === 'village' ? 'Village' : 'Road'}`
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
    if (mode) return `Tap a highlighted spot to build a ${mode === 'road' ? 'Road' : mode === 'village' ? 'Village' : 'Town'}`;
    return myTurn ? 'Trade, build, or end your turn' : `${current.name}'s turn`;
  })();

  return (
    <div className="game">
      <header className="topbar">
        <span className="room-code">⬢ {room.code}</span>
        <span className={`prompt ${acting.includes(me.id) ? 'mine' : ''}`}>{prompt}</span>
        <Dice dice={v.dice} />
        <Countdown deadline={update.deadline} serverNow={update.serverNow} />
      </header>

      <div className="layout">
        <div className="board-wrap">
          <BoardView view={v} highlights={highlights} onVertex={onVertex} onEdge={onEdge} onTile={onTile} />
          {error && <div className="toast">{error}</div>}
        </div>

        <aside className="side">
          <div className="tabs">
            <button className={tab === 'players' ? 'on' : ''} onClick={() => setTab('players')}>
              Players
            </button>
            <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>
              Log
            </button>
            {v.bank && (
              <span className="bank" title="Cards left in the bank">
                Bank {RESOURCES.map((r) => `${RES_ICON[r]}${v.bank![r]}`).join(' ')} · 🃏{v.fortuneDeckCount}
              </span>
            )}
          </div>
          {tab === 'players' ? <PlayersPanel v={v} acting={acting} members={room.members} /> : <LogPanel v={v} />}
        </aside>
      </div>

      <footer className="dock">
        <Hand me={me} />
        <Fortunes v={v} me={me} myTurn={myTurn} act={act} openModal={setModal} />
        <ActionBar v={v} me={me} myTurn={myTurn} myBuildWindow={myBuildWindow} mode={mode} setMode={setMode} act={act} openModal={setModal} />
      </footer>

      {v.trade && <TradeOffer v={v} me={me} act={act} />}
      {modal === 'trade' && <TradeModal v={v} me={me} act={act} close={() => setModal(null)} />}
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
            {v.stealCandidates.map((id) => (
              <button key={id} onClick={() => act({ type: 'steal', victim: id })}>
                {nameOf(id)} ({v.handCounts[id]} cards)
              </button>
            ))}
          </div>
        </Modal>
      )}
      {v.phase === 'ended' && <WinnerModal v={v} room={room} />}
    </div>
  );
}

function Dice({ dice }: { dice: [number, number] | null }) {
  const faces = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  if (!dice) return <span className="dice muted">🎲</span>;
  return (
    <span className="dice">
      {faces[dice[0]]}
      {faces[dice[1]]}
      <b>{dice[0] + dice[1]}</b>
    </span>
  );
}

function Countdown({ deadline, serverNow }: { deadline: number | null; serverNow: number }) {
  const offset = useRef(serverNow - Date.now());
  useEffect(() => {
    offset.current = serverNow - Date.now();
  }, [serverNow]);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, []);
  if (!deadline) return null;
  const left = Math.max(0, Math.ceil((deadline - (Date.now() + offset.current)) / 1000));
  return <span className={`timer ${left <= 10 ? 'low' : ''}`}>⏱ {left}s</span>;
}

function PlayersPanel({ v, acting, members }: { v: GameView; acting: string[]; members: RoomInfo['members'] }) {
  return (
    <ul className="players">
      {v.players.map((p, i) => {
        const online = members.find((m) => m.id === p.id)?.connected ?? false;
        return (
          <li key={p.id} className={`${i === v.current ? 'current' : ''} ${acting.includes(p.id) ? 'acting' : ''}`}>
            <span className="swatch" style={{ background: p.color }} />
            <span className="pname">
              {p.name}
              {p.id === v.you && ' (you)'}
              {!online && <span className="offline"> offline</span>}
            </span>
            <span className="vp" title="Victory points">
              ⭐{v.points[p.id]}
            </span>
            <span className="stats">
              <span title="Resource cards">🃏{v.handCounts[p.id]}</span>
              <span title="Fortune cards">🎴{v.fortuneCounts[p.id]}</span>
              <span title="Guards played" className={v.strongestGuard === p.id ? 'award' : ''}>
                🛡️{p.guardsPlayed}
              </span>
              <span title="Longest road" className={v.grandRoute === p.id ? 'award' : ''}>
                🛤️{p.longestRoad}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function LogPanel({ v }: { v: GameView }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo(0, ref.current.scrollHeight);
  }, [v.log.length]);
  const colorOf = Object.fromEntries(v.players.map((p) => [p.id, p.color]));
  return (
    <div className="log" ref={ref}>
      {v.log.map((l, i) => (
        <div key={i} style={l.player ? { borderLeftColor: colorOf[l.player] } : undefined}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

function Hand({ me }: { me: Player }) {
  return (
    <div className="hand">
      {RESOURCES.map((r) => (
        <div key={r} className={`card-res ${me.hand[r] ? '' : 'empty'}`} title={RES_NAME[r]}>
          <span className="res-icon">{RES_ICON[r]}</span>
          <b>{me.hand[r]}</b>
        </div>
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
        <button key={i} className="fortune" disabled={!canPlay(card, fresh)} onClick={() => play(card)} title={FORTUNE_INFO[card].text + (fresh ? ' (playable next turn)' : '')}>
          <span>{FORTUNE_INFO[card].icon}</span>
          <small>{FORTUNE_INFO[card].name}</small>
          {fresh && <small className="muted">new</small>}
        </button>
      ))}
    </div>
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
  openModal: (m: Modal) => void;
}) {
  const { v, me, myTurn, myBuildWindow, mode, setMode, act } = p;
  if (v.phase === 'ended') return null;
  const s = asState(v);
  const toggle = (m: Mode) => setMode(mode === m ? null : m);

  if (v.phase === 'roll' && myTurn)
    return (
      <div className="actions">
        <button className="primary big" onClick={() => act({ type: 'rollDice' })}>
          🎲 Roll dice
        </button>
      </div>
    );

  if (!myBuildWindow) return <div className="actions" />;

  return (
    <div className="actions">
      <button className={mode === 'road' ? 'on' : ''} disabled={!affords(me, COSTS.road) || !legalRoadSpots(s, me.id).length} onClick={() => toggle('road')} title="1 Timber, 1 Clay">
        Road <small>🪵🧱</small>
      </button>
      <button className={mode === 'village' ? 'on' : ''} disabled={!affords(me, COSTS.village) || !legalVillageSpots(s, me.id).length} onClick={() => toggle('village')} title="Timber, Clay, Wool, Grain">
        Village <small>🪵🧱🐑🌾</small>
      </button>
      <button className={mode === 'town' ? 'on' : ''} disabled={!affords(me, COSTS.town) || !legalTownSpots(s, me.id).length} onClick={() => toggle('town')} title="2 Grain, 3 Ore">
        Town <small>🌾🌾🪨🪨🪨</small>
      </button>
      <button disabled={!affords(me, COSTS.fortune) || !v.fortuneDeckCount} onClick={() => act({ type: 'buyFortune' })} title="Wool, Grain, Ore">
        Fortune <small>🐑🌾🪨</small>
      </button>
      {v.phase === 'main' && (
        <>
          <button onClick={() => p.openModal('trade')}>🤝 Trade</button>
          <button className="primary" onClick={() => act({ type: 'endTurn' })}>
            End turn
          </button>
        </>
      )}
      {v.phase === 'extraBuild' && (
        <button className="primary" onClick={() => act({ type: 'passExtraBuild' })}>
          Done
        </button>
      )}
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

function TradeModal({ v, me, act, close }: { v: GameView; me: Player; act: (a: Action, after?: () => void) => void; close: () => void }) {
  const [give, setGive] = useState(emptyCounts());
  const [get, setGet] = useState(emptyCounts());
  const [bankGive, setBankGive] = useState<Resource | null>(null);
  const s = asState(v);
  return (
    <Modal title="Trade" close={close}>
      <h4>Offer to players</h4>
      <p className="muted">You give</p>
      <CountsPicker value={give} onChange={setGive} max={me.hand} />
      <p className="muted">You want</p>
      <CountsPicker value={get} onChange={setGet} />
      <button
        className="primary"
        disabled={!countTotal(give) || !countTotal(get)}
        onClick={() => act({ type: 'offerTrade', give, get, to: null }, close)}
      >
        Send offer to everyone
      </button>

      <h4>Trade with the bank</h4>
      <p className="muted">Give</p>
      <div className="res-choice">
        {RESOURCES.map((r) => {
          const rate = bankRate(s, me.id, r);
          return (
            <button key={r} className={bankGive === r ? 'on' : ''} disabled={me.hand[r] < rate} onClick={() => setBankGive(r)}>
              <span className="res-icon">{RES_ICON[r]}</span>
              {rate}:1
            </button>
          );
        })}
      </div>
      {bankGive && (
        <>
          <p className="muted">Get 1</p>
          <ResourceChoice
            disabled={(r) => r === bankGive || (v.bank ? v.bank[r] < 1 : false)}
            onPick={(r) => act({ type: 'bankTrade', give: bankGive, get: r }, () => setBankGive(null))}
          />
        </>
      )}
    </Modal>
  );
}

function TradeOffer({ v, me, act }: { v: GameView; me: Player; act: (a: Action) => void }) {
  const t = v.trade!;
  const mine = t.from === me.id;
  const from = v.players.find((p) => p.id === t.from)!;
  const forMe = !t.to || t.to.includes(me.id);
  if (!mine && !forMe) return null;
  const myResponse = t.responses[me.id];
  const canGive = RESOURCES.every((r) => me.hand[r] >= t.get[r]);
  return (
    <div className="trade-offer">
      <div>
        <b>{mine ? 'Your offer' : `${from.name} offers`}</b>: <CountsLine counts={t.give} /> for <CountsLine counts={t.get} />
      </div>
      {mine ? (
        <div className="row wrap">
          {v.players
            .filter((p) => p.id !== me.id)
            .map((p) => {
              const r = t.responses[p.id];
              return (
                <button key={p.id} disabled={r !== 'accept'} className={r === 'accept' ? 'primary' : ''} onClick={() => act({ type: 'confirmTrade', with: p.id })}>
                  {p.name}: {r === 'accept' ? 'accept ✓ trade' : r === 'reject' ? 'no' : '…'}
                </button>
              );
            })}
          <button onClick={() => act({ type: 'cancelTrade' })}>Cancel</button>
        </div>
      ) : (
        <div className="row">
          <button className={myResponse === 'accept' ? 'primary' : ''} disabled={!canGive} onClick={() => act({ type: 'respondTrade', response: 'accept' })}>
            Accept
          </button>
          <button className={myResponse === 'reject' ? 'on' : ''} onClick={() => act({ type: 'respondTrade', response: 'reject' })}>
            Decline
          </button>
        </div>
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
        <button className="primary big" onClick={() => socket.emit('newGame', () => {})}>
          Back to lobby for a new game
        </button>
      ) : (
        <p className="muted">The host can start a new game.</p>
      )}
    </Modal>
  );
}
