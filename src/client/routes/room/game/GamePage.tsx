import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FLAG_PHASES, actingPlayers, specialBuildOn } from '@shared/engine';
import type { GameUpdate, ReplayFrame, RoomInfo } from '@shared/protocol';
import { Avatar } from '@client/components/Avatar';
import { socket } from '@client/lib/socket';
import { BoardView } from './board/BoardView';
import { PanZoom } from './board/PanZoom';
import { Icon } from '@client/components/Icon';
import { BankPanel } from './sidebar/BankPanel';
import { ActionBar } from './dock/ActionBar';
import { Fortunes } from './dock/Fortunes';
import { Hand } from './dock/Hand';
import { MeCard } from './dock/MeCard';
import { Countdown } from './hud/Countdown';
import { Dice } from './hud/Dice';
import { Rail } from './hud/Rail';
import { Effects } from './fx/Effects';
import { DiscardModal } from './modals/DiscardModal';
import { LeaveModal } from './modals/LeaveModal';
import { FortuneModal } from './modals/FortuneModal';
import { StealModal } from './modals/StealModal';
import { WinCelebration } from './postgame/WinCelebration';
import { ReplayBar, viewAtFrame, type ReplayState } from './postgame/ReplayBar';
import { SidePanel } from './sidebar/SidePanel';
import { asState } from './state';
import { TradeOffers } from './trade/TradeOffer';
import { TradePanel } from './trade/TradePanel';
import { TapGuard } from './tapGuard';
import { turnPrompt } from './turnPrompt';
import type { Act, Mode, ModalKind } from './types';
import { useWakeLock } from './useWakeLock';
import { useBoardHighlights } from './useBoardHighlights';
import { FleetRail, FrontierBar } from './frontier/FrontierBar';
import { GuildPanel } from './frontier/GuildPanel';
import { WardenPanel } from './frontier/WardenPanel';
import { WellspringModal } from './frontier/WellspringModal';
import { GoldModal } from './modals/GoldModal';
import { RobberNotice } from './frontier/RobberNotice';
import { GuildHand } from './frontier/GuildHand';
import { GuildCardModal } from './frontier/GuildCardModal';
import { ReactionButton, ReactionLayer } from './hud/Reactions';
import { RoomExtrasContext, type RoomExtras } from './roomContext';
import { StealNotice } from './hud/StealNotice';
import { RulesCard } from './hud/RulesCard';
import { Coach } from './hud/Coach';
import { recordGame, type AchievementId } from '@client/lib/record';
import { useScrollFade } from '@client/lib/useScrollFade';
import { discardLimitFor } from '@shared/frontier';
import { CardChoiceModal } from './frontier/CardChoiceModal';
import { CardPickModal } from './frontier/CardPickModal';
import { GuildDiscardModal } from './frontier/GuildDiscardModal';
import { AIM_HINT, aimHighlights, type CardAim } from './frontier/cardPlay';
import { GOODS, RESOURCES, type GuildCardId } from '@shared/types';

// The results screen only shows when a game ends.
const PostGame = lazy(() => import('./postgame/PostGame').then((m) => ({ default: m.PostGame })));

/** Room page once the game has started: board, hand, actions, trades and pop-ups. */
export function GamePage({ room, update }: { room: RoomInfo; update: GameUpdate }) {
  const v = update.view;
  const me = v.players.find((p) => p.id === v.you)!;
  const current = v.players[v.current];
  const myTurn = current.id === v.you;
  const acting = actingPlayers(asState(v));
  /** Frontier: you bought a Capital and pick its Town now, before anything else. */
  const placingCapital = v.phase !== 'ended' && v.frontier?.pendingCapital?.player === v.you;
  const myBuildWindow = !placingCapital && ((v.phase === 'main' && myTurn) || (v.phase === 'extraBuild' && v.extraBuilder !== null && v.players[v.extraBuilder].id === v.you));

  const isHost = room.hostId === v.you;
  const cardsRow = useScrollFade<HTMLDivElement>();
  const hostHere = room.members.find((m) => m.id === room.hostId)?.connected ?? false;

  const [mode, setMode] = useState<Mode>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  // Server time minus ours, measured when each update arrives, so wishes run out on time.
  const skew = useMemo(() => update.serverNow - Date.now(), [update]);
  // Re-render when the next trade wish runs out, so its bubble goes away.
  const [, setTick] = useState(0);
  useEffect(() => {
    const next = Math.min(...(update.wishes ?? []).map((w) => w.until - skew - Date.now()));
    if (!Number.isFinite(next)) return;
    const t = setTimeout(() => setTick((n) => n + 1), Math.max(0, next) + 50);
    return () => clearTimeout(t);
  }, [update, skew]);
  /** Frontier: the warden you tapped, if any. */
  const [selected, setSelected] = useState<number | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [error, setError] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const closeModal = () => setModal(null);
  /** Frontier: the Guild card you tapped, the card being aimed at the board, and the 5th-card discard. */
  const [cardModal, setCardModal] = useState<GuildCardId | null>(null);
  const [aim, setAim] = useState<CardAim | null>(null);
  const [cardDiscard, setCardDiscard] = useState(false);
  const myCards = me.frontier?.cards ?? [];

  // After the game: the results screen, and the replay built from the server's recorded moves.
  const ended = v.phase === 'ended';
  useWakeLock(!ended && !update.paused);
  const [resultsHidden, setResultsHidden] = useState(false);
  const [frames, setFrames] = useState<ReplayFrame[] | null>(null);
  const [replay, setReplay] = useState<ReplayState | null>(null);
  // Celebrate only when the game ends while you watch, not when you reload a finished game.
  const [celebrate, setCelebrate] = useState(false);
  const lastPhase = useRef(v.phase);
  useEffect(() => {
    if (v.phase === 'ended' && lastPhase.current !== 'ended' && v.winner) setCelebrate(true);
    if (v.phase !== 'ended') setCelebrate(false);
    lastPhase.current = v.phase;
  }, [v.phase, v.winner]);
  const endCelebration = useCallback(() => setCelebrate(false), []);
  useEffect(() => {
    if (!ended) {
      setResultsHidden(false);
      setFrames(null);
      setReplay(null);
      return;
    }
    socket.emit('getReplay', (r) => setFrames(r.ok ? r.frames : []));
  }, [ended]);
  // Your record and achievements, kept in this browser. Comeback needs the replay, so check again when it arrives.
  const [unlocked, setUnlocked] = useState<AchievementId[]>([]);
  useEffect(() => {
    if (!ended) return setUnlocked([]);
    const fresh = recordGame(room.code, v, frames);
    if (fresh.length) setUnlocked((u) => [...u, ...fresh]);
  }, [ended, frames]);
  const closeReplay = useCallback(() => {
    setReplay(null);
    setResultsHidden(false);
  }, []);
  const shown = replay ? viewAtFrame(v, replay) : v;

  useEffect(() => {
    if (!myBuildWindow) {
      setMode(null);
      setSelected(null);
    }
  }, [myBuildWindow]);
  // A card aimed at the board only makes sense in your own main phase.
  useEffect(() => {
    if (!(v.phase === 'main' && myTurn)) setAim(null);
    if (myCards.length <= 4) setCardDiscard(false);
  }, [v.phase, myTurn, myCards.length]);
  // A Capital to place comes first: close whatever is open so your Towns are in view.
  useEffect(() => {
    if (!placingCapital) return;
    setModal(null);
    setCardModal(null);
    setAim(null);
  }, [placingCapital]);
  // Drop the picked warden if it is gone (pushed, or moved to another spot).
  useEffect(() => {
    if (selected !== null && v.frontier?.wardens[selected]?.owner !== me.id) setSelected(null);
  }, [v, selected, me.id]);

  // Looking at a card before you roll holds the dice, so the 8-second auto-roll doesn't beat you to it.
  const lookingBeforeRoll = v.phase === 'roll' && myTurn && (!!modal || !!cardModal);
  const held = useRef(false);
  useEffect(() => {
    if (lookingBeforeRoll === held.current) return;
    held.current = lookingBeforeRoll;
    socket.emit('holdRoll', lookingBeforeRoll);
  }, [lookingBeforeRoll]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const [taps] = useState(() => new TapGuard());
  const act: Act = (a, after) => {
    const settle = taps.move(Date.now());
    socket.emit('action', a, (r) => {
      settle(r.ok, Date.now());
      if (!r.ok) setError(r.error);
      else {
        setError('');
        after?.();
      }
    });
  };

  // The opening Village can't be taken back and its spots are small under a finger, so on touch screens
  // the first tap shows it there and a second tap on the same spot places it.
  const openingVillage = v.phase === 'setup' && myTurn && v.setupStep?.expect === 'village';
  const [preview, setPreview] = useState<number | null>(null);
  useEffect(() => setPreview(null), [openingVillage, v.setupStep?.round]);

  const boardHighlights = useBoardHighlights(v, me, myTurn, myBuildWindow, mode, selected);
  const highlights = aim ? aimHighlights(v, me.id, aim) : boardHighlights;

  /** A tap on the board while a Guild card is aimed: fill in the next choice, and play it once it has all it needs. */
  const aimAt = (id: number) => {
    if (!aim) return;
    const params = aim.params;
    const send = (extra: object) => act({ type: 'playGuildCard', card: aim.card, ...params, ...extra }, () => setAim(null));
    switch (aim.step) {
      case 'vertex':
        return send({ vertex: id });
      case 'vertices': {
        const vertices = [...(params.vertices ?? []), id];
        return vertices.length >= 2 ? send({ vertices }) : setAim({ ...aim, params: { ...params, vertices } });
      }
      case 'tiles': {
        const tiles = [...(params.tiles ?? []), id];
        return tiles.length >= 2 ? send({ tiles: [tiles[0], tiles[1]] }) : setAim({ ...aim, params: { ...params, tiles: tiles as unknown as [number, number] } });
      }
      case 'tile':
        return send({ tile: id });
      case 'edge':
        // Your own road can go back somewhere else.
        return v.roads[id] === me.id ? setAim({ ...aim, params: { ...params, edge: id }, step: 'rebuild' }) : send({ edge: id });
      case 'rebuild':
        return send({ rebuild: id });
    }
  };

  // Defector: the victim taps the warden they give up, then the card's player taps where theirs goes.
  const choice = v.phase === 'cardChoice' && v.frontier?.cardChoice?.queue[0] === me.id ? v.frontier.cardChoice : null;
  const wardenChoice = !replay && (choice?.kind === 'defector' || choice?.kind === 'defectorPlace') ? choice.kind : null;
  const onVertex = (vertex: number) => {
    if (placingCapital) return act({ type: 'placeCapital', vertex });
    if (aim) return aimAt(vertex);
    if (wardenChoice) return act({ type: 'answerCard', vertex });
    if (v.phase === 'setup') {
      if (window.matchMedia('(pointer: coarse)').matches && preview !== vertex) return setPreview(vertex);
      return act({ type: 'placeVillage', vertex });
    }
    if (v.phase === 'raidLoss') return act({ type: 'loseTown', vertex });
    if (v.phase === 'pushRelocate') return act({ type: 'relocateWarden', vertex });
    if (mode === 'warden') return act({ type: 'buildWarden', vertex }, () => setMode(null));
    if (mode === 'rampart') return act({ type: 'buildRampart', vertex }, () => setMode(null));
    if (mode === 'moveWarden' && selected !== null) return act({ type: 'moveWarden', from: selected, to: vertex }, () => (setMode(null), setSelected(vertex)));
    if (mode === 'pushWarden' && selected !== null) return act({ type: 'pushWarden', from: selected, target: vertex }, () => (setMode(null), setSelected(vertex)));
    if (mode === 'village') return act({ type: 'buildVillage', vertex }, () => setMode(null));
    if (mode === 'town') return act({ type: 'buildTown', vertex }, () => setMode(null));
    // Built straight from the board: your own village becomes a town, an empty spot gets a village.
    return act(v.buildings[vertex] ? { type: 'buildTown', vertex } : { type: 'buildVillage', vertex });
  };
  const onEdge = (edge: number) => {
    if (aim) return aimAt(edge);
    if (v.phase === 'setup') return act({ type: 'placeRoad', edge });
    if (v.phase === 'roadBuilding') return act({ type: 'buildRoad', edge });
    return act({ type: 'buildRoad', edge }, () => setMode(null));
  };
  const onTile = (tile: number) => (aim ? aimAt(tile) : act({ type: 'moveRaider', tile }));
  const onWarden = (vertex: number) => {
    if (aim) return aimAt(vertex);
    if (wardenChoice === 'defector') return act({ type: 'answerCard', vertex });
    setMode(null);
    setSelected(selected === vertex ? null : vertex);
  };
  const myWardens = v.frontier && (myBuildWindow || wardenChoice === 'defector') && !replay ? Object.entries(v.frontier.wardens).filter(([, w]) => w.owner === me.id).map(([k]) => Number(k)) : [];

  // Special build phase (5+ players): raise your flag during someone else's turn to build when it ends.
  // In the special build phase the prompt is about whoever is building, not whose turn it is.
  const promptPlayer = v.phase === 'extraBuild' && v.extraBuilder !== null ? v.players[v.extraBuilder] : current;
  const canFlag = !replay && specialBuildOn(v) && !myTurn && FLAG_PHASES.includes(v.phase);
  const flagged = v.buildRequests?.includes(me.id) ?? false;

  const isMyRoll = v.phase === 'roll' && myTurn;
  // Rolling is done by tapping the dice themselves, which beat while it is your roll.
  const extras: RoomExtras = { series: room.series, wishes: update.wishes ?? [], skew };
  const primary: { label: string; action: () => void } | null =
    v.phase === 'main' && myTurn && !placingCapital
      ? { label: 'End turn', action: () => (myCards.length > 4 ? setCardDiscard(true) : act({ type: 'endTurn' }, closeModal)) }
      : v.phase === 'extraBuild' && myBuildWindow
        ? { label: 'Done building', action: () => act({ type: 'passExtraBuild' }) }
        : null;
  // End turn keeps its place for the whole of your turn, so the dice don't jump and put it under your finger.
  const holdPlace = myTurn && !primary && !ended && !replay && v.phase !== 'setup';

  return (
    <RoomExtrasContext.Provider value={extras}>
      {/* Keyboard presses have no position (detail 0), so only real taps are checked for double taps. */}
      <div className="game" onClickCapture={(e) => e.detail > 0 && !taps.tap(e.clientX, e.clientY, Date.now()) && e.stopPropagation()}>
        <Rail code={room.code} onLeave={() => setModal('leave')}>
          <button className={`rail-btn ${rulesOpen ? 'on' : ''}`} title="Rules at a glance" onClick={() => setRulesOpen(true)}>
            <Icon name="help" />
            <span>Rules</span>
          </button>
          {!ended && (
            <ReactionButton
              cards={v.frontier ? [...RESOURCES, ...GOODS] : [...RESOURCES]}
              wish={extras.wishes.find((w) => w.player === v.you && w.until > Date.now() + skew)?.card ?? null}
            />
          )}
          {!ended && (isHost || (update.paused && !hostHere)) && (
            <button className={`rail-btn ${update.paused ? 'on' : ''}`} title={update.paused ? 'Resume the game' : 'Pause the game for everyone'} onClick={() => socket.emit('pause', !update.paused, (r) => !r.ok && setError(r.error))}>
              <Icon name={update.paused ? 'play' : 'pause'} />
              <span>{update.paused ? 'Resume' : 'Pause'}</span>
            </button>
          )}
          <BankPanel v={shown} className="rail-bank" />
          {shown.frontier && <FleetRail v={shown} />}
        </Rail>

        <main className="stage">
          <PanZoom>
            <BoardView
              view={shown}
              highlights={replay ? {} : highlights}
              preview={openingVillage && !replay && preview !== null ? { vertex: preview, color: me.color } : null}
              onVertex={onVertex}
              onEdge={onEdge}
              onTile={onTile}
              onWarden={onWarden}
              tappableWardens={myWardens}
              selectedWarden={selected}
            />
          </PanZoom>
          <button className={`log-toggle ${logOpen ? 'on' : ''}`} title="Game log" onClick={() => setLogOpen(!logOpen)}>
            <Icon name="log" />
          </button>
          {/* The replay bar has its own caption; the live prompt would say who won while you watch turn 3. */}
          {!replay && (
            <div className={`prompt ${acting.includes(me.id) ? 'mine' : ''}`} style={{ '--pc': promptPlayer.color } as React.CSSProperties}>
              <Avatar name={promptPlayer.name} color={promptPlayer.color} size={26} />
              {openingVillage && preview !== null ? 'Tap again to place it here' : turnPrompt(v, me, mode)}
            </div>
          )}
          {error && <div className="toast">{error}</div>}
          {aim && !replay && (
            <div className="aim-bar">
              <span>{AIM_HINT[aim.step](aim.card)}</span>
              {aim.step === 'vertices' && (aim.params.vertices?.length ?? 0) === 1 && (
                <button className="primary" onClick={() => act({ type: 'playGuildCard', card: aim.card, ...aim.params }, () => setAim(null))}>
                  Promote 1
                </button>
              )}
              {aim.step === 'rebuild' && (
                <button onClick={() => act({ type: 'playGuildCard', card: aim.card, ...aim.params, rebuild: null }, () => setAim(null))}>
                  Skip
                </button>
              )}
              <button onClick={() => setAim(null)}>Cancel</button>
            </div>
          )}
          {wardenChoice === 'defectorPlace' && (
            <div className="aim-bar">
              <span>Tap where your new warden goes, or skip</span>
              <button onClick={() => act({ type: 'answerCard', vertex: null })}>Skip</button>
            </div>
          )}
          {!replay && !error && v.frontier && <RobberNotice v={v} />}
          {!replay && <StealNotice v={v} />}
          {/* On phones the fleet bar sits over the top of the board, where it could hide a Town you want to pick. */}
          {shown.frontier && !placingCapital && <FrontierBar v={shown} />}
          {/* Timer on top, the dice under it, then the turn buttons. */}
          <div className="turn-box">
            <Countdown deadline={update.deadline} serverNow={update.serverNow} mine={!replay && acting.includes(me.id)} />
            <Dice dice={shown.dice} rollKey={replay ? String(replay.index) : String(v.hasRolled ? v.turnNumber : v.turnNumber - 1)} canRoll={isMyRoll} onRoll={() => act({ type: 'rollDice' })} omen={shown.frontier ? shown.frontier.omen : undefined} />
            <div className="turn-controls">
              {canFlag && (
                <button
                  className={`flag-btn ${flagged ? 'on' : ''}`}
                  aria-pressed={flagged}
                  title={flagged ? 'You will get a build window when this turn ends. Tap to cancel.' : 'Build when this turn ends (special build phase)'}
                  onClick={() => act({ type: 'requestExtraBuild', on: !flagged })}
                >
                  <Icon name="flag" /> {flagged ? 'Building next' : 'Build next'}
                </button>
              )}
              {primary && (
                <button className="primary turn-btn" onClick={primary.action}>
                  {primary.label}
                </button>
              )}
              {holdPlace && (
                <button className="primary turn-btn placeholder" disabled aria-hidden>
                  End turn
                </button>
              )}
              {ended && resultsHidden && !replay && (
                <button className="primary turn-btn" onClick={() => setResultsHidden(false)}>
                  Results
                </button>
              )}
            </div>
          </div>
          {modal === 'trade' && v.phase === 'main' && myTurn && <TradePanel v={v} me={me} act={act} close={closeModal} />}
          {!replay && <TradeOffers v={v} me={me} act={act} serverNow={update.serverNow} />}
          {modal === 'guilds' && v.frontier && <GuildPanel v={v} me={me} canBuild={myBuildWindow} act={act} setMode={setMode} close={closeModal} />}
          {selected !== null && myBuildWindow && !replay && (
            <WardenPanel
              v={v}
              me={me}
              vertex={selected}
              mainPhase={v.phase === 'main' && myTurn}
              canBuild={myBuildWindow}
              mode={mode}
              setMode={setMode}
              act={act}
              close={() => (setSelected(null), setMode(null))}
            />
          )}
        </main>

        <SidePanel v={shown} acting={replay ? [] : acting} members={room.members} logOpen={logOpen} closeLog={() => setLogOpen(false)} />

        <footer className={`dock ${replay ? 'in-replay' : ''}`}>
          <div className="dock-cards scroll-fade" ref={cardsRow}>
            <Hand me={me} limit={discardLimitFor(asState(v), me.id)} />
            {v.frontier ? (
              <GuildHand v={v} me={me} onPlay={(card) => (setAim(null), setCardModal(card))} />
            ) : (
              <Fortunes v={v} me={me} myTurn={myTurn} act={act} openModal={setModal} />
            )}
          </div>
          <ActionBar
            v={v}
            me={me}
            myTurn={myTurn && !placingCapital}
            myBuildWindow={myBuildWindow}
            mode={mode}
            setMode={(m) => (setMode(m), m === 'warden' && setSelected(null))}
            act={act}
            tradeOpen={modal === 'trade'}
            guildsOpen={modal === 'guilds'}
            openModal={setModal}
          />
        </footer>
        <MeCard v={shown} me={me} acting={replay ? [] : acting} members={room.members} />

        <Effects view={v} />
        {modal === 'leave' && <LeaveModal code={room.code} close={closeModal} />}
        {(modal === 'guard' || modal === 'roadBuilder' || modal === 'windfall' || modal === 'monopoly') && !replay && <FortuneModal card={modal} v={v} act={act} close={closeModal} />}
        {v.phase === 'discard' && v.pendingDiscards[me.id] && <DiscardModal me={me} need={v.pendingDiscards[me.id]} act={act} />}
        {v.phase === 'steal' && myTurn && <StealModal v={v} act={act} />}
        {v.phase !== 'ended' && v.frontier?.pendingWellspring.includes(me.id) && <WellspringModal v={v} act={act} />}
        {v.phase !== 'ended' && !replay && !!v.pendingGold?.[me.id] && <GoldModal v={v} act={act} left={v.pendingGold[me.id]} />}
        {cardModal && !replay && v.phase !== 'ended' && <GuildCardModal v={v} card={cardModal} act={act} aim={setAim} close={() => setCardModal(null)} />}
        {v.phase === 'cardPick' && v.frontier?.cardPick?.by === me.id && <CardPickModal v={v} act={act} />}
        {choice && !replay && !wardenChoice && <CardChoiceModal key={`${choice.kind}-${choice.queue.length}`} v={v} act={act} />}
        {v.phase !== 'ended' && (v.frontier?.pendingCardDiscard?.includes(me.id) || cardDiscard) && myCards.length > 4 && (
          <GuildDiscardModal me={me} act={act} close={cardDiscard ? () => setCardDiscard(false) : undefined} />
        )}
        {replay && <ReplayBar r={replay} set={setReplay} close={closeReplay} />}
        {celebrate && v.winner && (
          <WinCelebration winner={v.players.find((p) => p.id === v.winner)!} points={v.points[v.winner]} you={v.you} onDone={endCelebration} />
        )}
        {ended && !resultsHidden && !replay && !celebrate && (
          <Suspense fallback={null}>
            <PostGame
              v={v}
              room={room}
              frames={frames}
              onReplay={() => frames?.length && setReplay({ frames, index: 0, playing: true, speed: 1 })}
              onHide={() => setResultsHidden(true)}
              unlocked={unlocked}
            />
          </Suspense>
        )}
        <ReactionLayer />
        {rulesOpen && <RulesCard v={v} close={() => setRulesOpen(false)} />}
        {room.tutorial && !replay && <Coach v={v} />}
        {update.paused && !ended && (
          <div className="paused-banner" role="status">
            <Icon name="pause" />
            <b>Game paused</b>
            <small>{isHost ? 'Tap Resume on the left when everyone is back.' : 'The host will resume it.'}</small>
          </div>
        )}
      </div>
    </RoomExtrasContext.Provider>
  );
}
