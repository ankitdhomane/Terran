import { useState } from 'react';
import type { GameView } from '@shared/engine';
import type { ReplayFrame, RoomInfo, Series } from '@shared/protocol';
import { GOODS, GUILDS, GUILD_CARDS, RESOURCES, emptyGoods, emptyPlayerStats, type Card, type FortuneType, type GuildCardId, type PlayerStats } from '@shared/types';
import { CARD_NAMES, CARD_GUILD } from '@shared/guildCards';
import { GUILD_NAMES } from '@shared/frontier';
import { Avatar } from '@client/components/Avatar';
import { FortuneIcon } from '@client/components/ArtIcon';
import { Icon } from '@client/components/Icon';
import { ResIcon } from '@client/components/ResIcon';
import { socket } from '@client/lib/socket';
import { FORTUNE_INFO, GUILD_COLOR, RES_COLOR, RES_NAME } from '@client/lib/resources';
import { GuildIcon } from '../frontier/GuildIcon';
import { PirateShip } from '../frontier/FrontierBar';
import { pointSources, pointsBreakdown } from './points';
import { LogText } from '@client/components/LogText';
import { BarChart, PointsChart } from './charts';
import { ACHIEVEMENTS, type AchievementId } from '@client/lib/record';
import { highlights, shareCard } from './shareCard';

type Tab = 'overview' | 'dice' | 'resources' | 'fortunes' | 'activity' | 'log';
/** Frontier has Guild cards where Classic has Fortune cards, so the same tab shows those. */
const tabsFor = (frontier: boolean): { key: Tab; label: string }[] => [
  { key: 'overview', label: 'Overview' },
  { key: 'dice', label: 'Dice' },
  { key: 'resources', label: 'Resources' },
  { key: 'fortunes', label: frontier ? 'Guild cards' : 'Fortune cards' },
  { key: 'activity', label: 'Activity' },
  { key: 'log', label: 'Game log' },
];
/** Every Guild card in deck order: Learning, Commerce, Order. */
const GUILD_CARD_IDS = GUILDS.flatMap((g) => Object.keys(GUILD_CARDS[g]) as GuildCardId[]);
const FORTUNES: FortuneType[] = ['guard', 'victoryPoint', 'roadBuilder', 'windfall', 'monopoly'];

/** Odds of each dice total out of 36. */
const WAYS = [0, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1];

export function duration(ms: number) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s).padStart(2, '0')}`;
}

/** The end-of-game screen: who won, the stats in tabs, and the way to the next game or the replay. */
export function PostGame(p: { v: GameView; room: RoomInfo; frames: ReplayFrame[] | null; onReplay: () => void; onHide: () => void; unlocked?: AchievementId[] }) {
  const { v, room } = p;
  const [tab, setTab] = useState<Tab>('overview');
  const [error, setError] = useState('');
  const winner = v.players.find((x) => x.id === v.winner)!;
  const ranked = [...v.players].sort((a, b) => v.points[b.id] - v.points[a.id] || (a.id === v.winner ? -1 : 1));
  const stat = (id: string): PlayerStats => v.stats?.players[id] ?? emptyPlayerStats();
  const hostGone = !room.members.find((m) => m.id === room.hostId)?.connected;
  const isHost = room.hostId === v.you || hostGone;
  const startedAt = v.stats?.startedAt ?? v.log[0]?.t ?? 0;
  const endedAt = v.stats?.endedAt ?? v.log[v.log.length - 1]?.t ?? startedAt;
  const reply = (r: { ok: boolean; error?: string }) => setError(r.ok ? '' : (r.error ?? 'Something went wrong'));
  const [sharing, setSharing] = useState(false);
  const share = () => {
    setSharing(true);
    shareCard(v, p.frames)
      .catch((e: Error) => setError(e.message))
      .finally(() => setSharing(false));
  };

  const playerCell = (id: string) => {
    const pl = v.players.find((x) => x.id === id)!;
    return (
      <span className="pg-player">
        <Avatar name={pl.name} color={pl.color} size={28} />
        <span className="pg-name">{pl.name}</span>
        {id === v.winner && <Icon name="trophy" small />}
      </span>
    );
  };

  const vpCards = (id: string) => {
    const pl = v.players.find((x) => x.id === id)!;
    return [...pl.fortunes, ...pl.newFortunes].filter((f) => f === 'victoryPoint').length;
  };
  const diceTotal = (v.stats?.dice ?? []).reduce((a, b) => a + b, 0);
  const frontier = !!v.frontier;
  const sources = pointSources(v);
  // Classic shows the five resources; Frontier adds the three goods its towns make.
  const cards: Card[] = frontier ? [...RESOURCES, ...GOODS] : [...RESOURCES];
  const produced = (st: PlayerStats, c: Card) => ((GOODS as readonly Card[]).includes(c) ? (st.goodsProduced ?? emptyGoods())[c as (typeof GOODS)[number]] : st.produced[c as (typeof RESOURCES)[number]]);

  return (
    <div className="postgame-back">
      <div className="postgame" role="dialog" aria-label="Game results">
        <header className="pg-head">
          <div>
            <h2>
              <Icon name="trophy" /> {winner.name} wins!
            </h2>
            <p className="muted">
              Time {duration(endedAt - startedAt)} · {v.turnNumber} turns · first to {v.settings.pointsToWin} points
            </p>
            {v.frontier && <FleetLine v={v} />}
            {room.series && room.series.games > 1 && <SeriesLine series={room.series} />}
            {!!p.unlocked?.length && (
              <p className="pg-unlocked">
                {p.unlocked.map((a) => (
                  <span key={a} className="ach-chip" title={ACHIEVEMENTS[a].how}>
                    <Icon name="award" small /> {ACHIEVEMENTS[a].name}
                  </span>
                ))}
              </p>
            )}
          </div>
          <button className="x" onClick={p.onHide} title="Look at the board">
            ✕
          </button>
        </header>

        <nav className="pg-tabs">
          {tabsFor(frontier).map((t) => (
            <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </nav>

        <section className="pg-body">
          {tab === 'overview' && (
            <>
              <h4>Where the points came from</h4>
              <div className="pg-table-wrap">
                <table className="pg-table pg-points">
                  <thead>
                    <tr>
                      <th />
                      <th title="Victory points">Points</th>
                      {sources.map((src) => (
                        <th key={src.key} title={src.each}>
                          <i className="pg-swatch" style={{ background: src.color }} />
                          {src.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((pl) => {
                      const parts = pointsBreakdown(v, pl.id);
                      const total = v.points[pl.id] || 1;
                      return (
                        <tr key={pl.id}>
                          <td>{playerCell(pl.id)}</td>
                          <td className="big-num">
                            {v.points[pl.id]}
                            <span className="pg-split" aria-hidden="true">
                              {sources.map((src) =>
                                parts[src.key].points ? <i key={src.key} style={{ width: `${(parts[src.key].points / total) * 100}%`, background: src.color }} title={`${src.label}: ${parts[src.key].points}`} /> : null,
                              )}
                            </span>
                          </td>
                          {sources.map((src) => {
                            const part = parts[src.key];
                            return (
                              <td key={src.key} className={part.points ? '' : 'pg-zero'}>
                                <b>{part.points}</b>
                                {part.detail && <small>{part.detail}</small>}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="pg-highlights">
                {highlights(v).map((h) => (
                  <div key={h.title} className="pg-hl">
                    <small>{h.title}</small>
                    <b style={{ '--pc': h.color } as React.CSSProperties}>{h.who}</b>
                    <span>{h.detail}</span>
                  </div>
                ))}
              </div>
              <h4>Points over the game</h4>
              {p.frames ? <PointsChart frames={p.frames} players={v.players} /> : <p className="muted">Loading…</p>}
            </>
          )}

          {tab === 'dice' && (
            <>
              <p className="muted">
                {diceTotal} rolls. The outline shows how often each total is expected.
              </p>
              <BarChart
                bars={[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({
                  key: String(n),
                  label: String(n),
                  value: v.stats?.dice[n] ?? 0,
                  expected: (diceTotal * WAYS[n]) / 36,
                  color: n === 7 ? '#94a3b8' : 'var(--sea)',
                }))}
              />
            </>
          )}

          {tab === 'resources' && (
            <>
              <p className="muted">{frontier ? 'Resources and goods collected from dice rolls.' : 'Cards collected from dice rolls.'}</p>
              <BarChart
                bars={cards.map((r) => ({
                  key: r,
                  label: <ResIcon r={r} className="pg-res" />,
                  title: RES_NAME[r],
                  value: v.players.reduce((n, pl) => n + produced(stat(pl.id), r), 0),
                  color: RES_COLOR[r],
                }))}
              />
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th />
                      {cards.map((r) => (
                        <th key={r} title={RES_NAME[r]}>
                          <ResIcon r={r} className="pg-res small" />
                        </th>
                      ))}
                      <th title="All cards from dice rolls">From dice</th>
                      <th title="Cards from the second opening village">Starting</th>
                      <th title="Cards the Raider stopped you collecting">Blocked by Raider</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((pl) => {
                      const st = stat(pl.id);
                      return (
                        <tr key={pl.id}>
                          <td>{playerCell(pl.id)}</td>
                          {cards.map((r) => (
                            <td key={r}>{produced(st, r)}</td>
                          ))}
                          <td className="big-num">{cards.reduce((n, r) => n + produced(st, r), 0)}</td>
                          <td>{st.starting}</td>
                          <td>{st.blocked}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'fortunes' && frontier && <GuildCardsTab v={v} ranked={ranked} stat={stat} playerCell={playerCell} />}

          {tab === 'fortunes' && !frontier && (
            <>
              <p className="muted">Fortune cards played (Victory Point cards are counted when revealed at the end).</p>
              <BarChart
                bars={FORTUNES.map((f) => ({
                  key: f,
                  label: (
                    <span className="pg-fortune">
                      <FortuneIcon card={f} />
                    </span>
                  ),
                  title: FORTUNE_INFO[f].name,
                  value: f === 'victoryPoint' ? v.players.reduce((n, pl) => n + vpCards(pl.id), 0) : v.players.reduce((n, pl) => n + stat(pl.id).fortunesPlayed[f], 0),
                  color: '#7c3aed',
                }))}
              />
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th />
                      <th>Bought</th>
                      {FORTUNES.map((f) => (
                        <th key={f} title={FORTUNE_INFO[f].name}>
                          {FORTUNE_INFO[f].name}
                        </th>
                      ))}
                      <th>Unplayed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((pl) => {
                      const st = stat(pl.id);
                      const unplayed = [...pl.fortunes, ...pl.newFortunes].filter((f) => f !== 'victoryPoint').length;
                      return (
                        <tr key={pl.id}>
                          <td>{playerCell(pl.id)}</td>
                          <td className="big-num">{st.fortunesBought}</td>
                          {FORTUNES.map((f) => (
                            <td key={f}>{f === 'victoryPoint' ? vpCards(pl.id) : st.fortunesPlayed[f]}</td>
                          ))}
                          <td>{unplayed}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'activity' && (
            <div className="pg-table-wrap">
              <table className="pg-table">
                <thead>
                  <tr>
                    <th />
                    <th>Rolls</th>
                    <th>Player trades</th>
                    <th title="Cards given away / received in player trades">Cards out / in</th>
                    <th>Bank trades</th>
                    <th title="Cards stolen with the Raider">Stole</th>
                    <th title="Cards stolen from this player">Robbed</th>
                    <th title="Cards discarded on a 7">Discarded</th>
                    {frontier ? <th title="Towns the raiders knocked down to villages">Towns lost</th> : <th title="Cards taken with Monopoly">Monopoly</th>}
                    <th title="Roads, Villages and Towns built after the opening">Built</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((pl) => {
                    const st = stat(pl.id);
                    return (
                      <tr key={pl.id}>
                        <td>{playerCell(pl.id)}</td>
                        <td>{st.rolls}</td>
                        <td>{st.playerTrades}</td>
                        <td>
                          {st.cardsTradedAway} / {st.cardsTradedFor}
                        </td>
                        <td>{st.bankTrades}</td>
                        <td>{st.stole}</td>
                        <td>{st.robbedOf}</td>
                        <td>{st.discarded}</td>
                        <td>{frontier ? (st.townsLost ?? 0) : st.monopolyTaken}</td>
                        <td title={`${st.roadsBuilt} roads, ${st.villagesBuilt} villages, ${st.townsBuilt} towns`}>
                          {st.roadsBuilt} / {st.villagesBuilt} / {st.townsBuilt}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'log' && <FullLog v={v} frames={p.frames} />}
        </section>

        <footer className="pg-actions">
          <button className="big" onClick={p.onReplay} disabled={!p.frames?.length}>
            <Icon name="map" small /> Watch the replay
          </button>
          <button className="big" onClick={share} disabled={sharing}>
            <Icon name="share" small /> {sharing ? 'Drawing…' : 'Share result'}
          </button>
          {isHost ? (
            <>
              <button className="primary big" onClick={() => socket.emit('rematch', false, reply)}>
                <Icon name="refresh" small /> Play again (new map)
              </button>
              <button className="big" onClick={() => socket.emit('rematch', true, reply)}>
                Replay the same map
              </button>
              <button className="big" onClick={() => socket.emit('newGame', reply)}>
                Back to lobby
              </button>
            </>
          ) : (
            <p className="muted">Waiting for the host to start the next game…</p>
          )}
        </footer>
        {error && <div className="error">{error}</div>}
      </div>
    </div>
  );
}

/** "The raiders' fleet landed 4 times: the island held 3, fell 1." */
function FleetLine({ v }: { v: GameView }) {
  const n = v.frontier!.raids;
  const r = v.stats?.raids;
  const quiet = r ? n - r.held - r.fell : 0;
  return (
    <p className="pg-fleet">
      <PirateShip /> The raiders' fleet landed <b>{n === 1 ? 'once' : `${n} times`}</b>
      {r && n > 0 && (
        <>
          : the island held {r.held}, fell {r.fell}
          {quiet > 0 && `, ${quiet} with no towns to raid`}
        </>
      )}
      .
    </p>
  );
}

/** Frontier: Guild cards drawn by deck, played, kept, and which cards came out. */
function GuildCardsTab(p: { v: GameView; ranked: GameView['players']; stat: (id: string) => PlayerStats; playerCell: (id: string) => React.ReactNode }) {
  const { v, ranked, stat } = p;
  const drawn = (id: string) => stat(id).guildDrawn ?? { learning: 0, commerce: 0, order: 0 };
  const playedOf = (id: string, c: GuildCardId) => stat(id).guildPlayed?.[c] ?? 0;
  const playedBy = (id: string) => GUILD_CARD_IDS.reduce((n, c) => n + playedOf(id, c), 0);
  const used = GUILD_CARD_IDS.filter((c) => v.players.some((pl) => playedOf(pl.id, c) > 0));
  return (
    <>
      <p className="muted">Guild cards drawn from each deck (point cards included).</p>
      <BarChart
        bars={GUILDS.map((g) => ({
          key: g,
          label: (
            <span className="pg-guild" style={{ color: GUILD_COLOR[g] }}>
              <GuildIcon guild={g} />
            </span>
          ),
          title: GUILD_NAMES[g],
          value: v.players.reduce((n, pl) => n + drawn(pl.id)[g], 0),
          color: GUILD_COLOR[g],
        }))}
      />
      <div className="pg-table-wrap">
        <table className="pg-table">
          <thead>
            <tr>
              <th />
              {GUILDS.map((g) => (
                <th key={g} title={`Drawn from the ${GUILD_NAMES[g]} deck`}>
                  <i className="pg-swatch" style={{ background: GUILD_COLOR[g] }} />
                  {GUILD_NAMES[g]}
                </th>
              ))}
              <th>Played</th>
              <th title="Library and Charter, 1 point each">Point cards</th>
              <th title="Cards still in hand when the game ended">Unplayed</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((pl) => (
              <tr key={pl.id}>
                <td>{p.playerCell(pl.id)}</td>
                {GUILDS.map((g) => (
                  <td key={g}>{drawn(pl.id)[g]}</td>
                ))}
                <td className="big-num">{playedBy(pl.id)}</td>
                <td>{pl.frontier?.pointCards?.length ?? 0}</td>
                <td>{v.guildCardCounts[pl.id] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4>Cards played</h4>
      {used.length ? (
        <div className="pg-table-wrap">
          <table className="pg-table pg-cards">
            <thead>
              <tr>
                <th />
                {ranked.map((pl) => (
                  <th key={pl.id} title={pl.name}>
                    <Avatar name={pl.name} color={pl.color} size={24} />
                  </th>
                ))}
                <th>All</th>
              </tr>
            </thead>
            <tbody>
              {used.map((c) => (
                <tr key={c}>
                  <td>
                    <i className="pg-swatch" style={{ background: GUILD_COLOR[CARD_GUILD[c]] }} />
                    {CARD_NAMES[c]}
                  </td>
                  {ranked.map((pl) => (
                    <td key={pl.id} className={playedOf(pl.id, c) ? '' : 'pg-zero'}>
                      {playedOf(pl.id, c)}
                    </td>
                  ))}
                  <td className="big-num">{v.players.reduce((n, pl) => n + playedOf(pl.id, c), 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Nobody played a Guild card.</p>
      )}
    </>
  );
}

/** Every line of the game, turn by turn, from the replay record (the live log only keeps the latest lines). */
function FullLog({ v, frames }: { v: GameView; frames: ReplayFrame[] | null }) {
  if (!frames) return <p className="muted">Loading the log…</p>;
  const turns: { turn: number; player: number; lines: string[] }[] = [];
  for (const f of frames) {
    if (!f.text.length) continue;
    const last = turns[turns.length - 1];
    if (last && last.turn === f.turn) last.lines.push(...f.text);
    else turns.push({ turn: f.turn, player: f.current, lines: [...f.text] });
  }
  const byName = [...v.players].sort((a, b) => b.name.length - a.name.length);
  const colorOf = (line: string) => byName.find((p) => line.startsWith(p.name + ' '))?.color;
  return (
    <div className="pg-log">
      {turns.map((t, i) => {
        const p = v.players[t.player];
        return (
          <section key={i}>
            <h4>
              {t.turn === 0 ? 'Opening placement' : `Turn ${t.turn}`}
              {t.turn > 0 && p && (
                <span className="pg-log-who" style={{ color: p.color }}>
                  {' '}
                  · {p.name}
                </span>
              )}
            </h4>
            {t.lines.map((line, j) => (
              <div key={j} className="log-line">
                <span className="log-dot" style={{ background: colorOf(line) ?? 'transparent' }} />
                <span>
                  <LogText text={line} />
                </span>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

/** The room's running score after more than one game: "Room after 3 games: Ankit 2 · Riya 1". */
function SeriesLine({ series }: { series: Series }) {
  const ranked = Object.entries(series.wins).sort((a, b) => b[1] - a[1]);
  const lead = ranked[0][1] > (ranked[1]?.[1] ?? 0) ? ranked[0][0] : null;
  return (
    <p className="pg-series">
      <b>Room after {series.games} games:</b>{' '}
      {ranked.map(([id, wins], i) => (
        <span key={id}>
          {i > 0 && ' · '}
          {id === lead && <Icon name="crown" small />}
          {series.names[id]} {wins}
        </span>
      ))}
    </p>
  );
}
