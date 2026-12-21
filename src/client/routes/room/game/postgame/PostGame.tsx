import { useState } from 'react';
import type { GameView } from '@shared/engine';
import type { ReplayFrame, RoomInfo, Series } from '@shared/protocol';
import { RESOURCES, emptyPlayerStats, type FortuneType, type PlayerStats } from '@shared/types';
import { Avatar } from '@client/components/Avatar';
import { FortuneIcon } from '@client/components/ArtIcon';
import { Icon } from '@client/components/Icon';
import { ResIcon } from '@client/components/ResIcon';
import { socket } from '@client/lib/socket';
import { FORTUNE_INFO, RES_COLOR, RES_NAME } from '@client/lib/resources';
import { LogText } from '@client/components/LogText';
import { BarChart, PointsChart } from './charts';
import { ACHIEVEMENTS, type AchievementId } from '@client/lib/record';
import { highlights, shareCard } from './shareCard';

type Tab = 'overview' | 'dice' | 'resources' | 'fortunes' | 'activity' | 'log';
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'dice', label: 'Dice' },
  { key: 'resources', label: 'Resources' },
  { key: 'fortunes', label: 'Fortune cards' },
  { key: 'activity', label: 'Activity' },
  { key: 'log', label: 'Game log' },
];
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

  const count = (id: string, kind: 'village' | 'town') => Object.values(v.buildings).filter((b) => b.owner === id && b.kind === kind).length;
  const vpCards = (id: string) => {
    const pl = v.players.find((x) => x.id === id)!;
    return [...pl.fortunes, ...pl.newFortunes].filter((f) => f === 'victoryPoint').length;
  };
  const diceTotal = (v.stats?.dice ?? []).reduce((a, b) => a + b, 0);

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
          {TABS.map((t) => (
            <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </nav>

        <section className="pg-body">
          {tab === 'overview' && (
            <>
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th />
                      <th title="Victory points">Points</th>
                      <th title="Villages on the board">Villages</th>
                      <th title="Towns on the board">Towns</th>
                      <th title="Victory Point cards">VP cards</th>
                      <th title="Longest road (Grand Route gives 2 points)">Longest road</th>
                      <th title="Robber cards played (Most Robbers gives 2 points)">Robbers played</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((pl) => (
                      <tr key={pl.id}>
                        <td>{playerCell(pl.id)}</td>
                        <td className="big-num">{v.points[pl.id]}</td>
                        <td>{count(pl.id, 'village')}</td>
                        <td>{count(pl.id, 'town')}</td>
                        <td>{vpCards(pl.id)}</td>
                        <td className={v.grandRoute === pl.id ? 'award' : ''}>{pl.longestRoad}</td>
                        <td className={v.strongestGuard === pl.id ? 'award' : ''}>{pl.guardsPlayed}</td>
                      </tr>
                    ))}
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
              <p className="muted">Cards collected from dice rolls.</p>
              <BarChart
                bars={RESOURCES.map((r) => ({
                  key: r,
                  label: <ResIcon r={r} className="pg-res" />,
                  title: RES_NAME[r],
                  value: v.players.reduce((n, pl) => n + stat(pl.id).produced[r], 0),
                  color: RES_COLOR[r],
                }))}
              />
              <div className="pg-table-wrap">
                <table className="pg-table">
                  <thead>
                    <tr>
                      <th />
                      {RESOURCES.map((r) => (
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
                          {RESOURCES.map((r) => (
                            <td key={r}>{st.produced[r]}</td>
                          ))}
                          <td className="big-num">{RESOURCES.reduce((n, r) => n + st.produced[r], 0)}</td>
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

          {tab === 'fortunes' && (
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
                    <th title="Cards taken with Monopoly">Monopoly</th>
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
                        <td>{st.monopolyTaken}</td>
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
