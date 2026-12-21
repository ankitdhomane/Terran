import { useEffect, useRef, useState } from 'react';
import { BOT_LEVELS, type BotLevel, type RoomInfo } from '@shared/protocol';
import { MAPS, mapAllows, suggestedMap } from '@shared/maps';
import { MODE_MAX_PLAYERS, MODE_POINTS, POINTS_RANGE, PLAYER_COLORS, type GameMode, type GameSettings, type MapId } from '@shared/types';
import { socket } from '@client/lib/socket';
import { Icon } from '@client/components/Icon';
import { Avatar } from '@client/components/Avatar';
import { MapThumb } from './MapThumb';
import { Stepper } from './Stepper';
import { Slider } from './Slider';
import { Toggle } from './Toggle';

const LEVEL_NAMES: Record<BotLevel, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

const TIMERS = [0, 30, 60, 90, 120, 180];
const PLAYER_COUNTS = [2, 3, 4, 5, 6, 7, 8];
const ALL_MAPS = Object.keys(MAPS) as MapId[];

/** Room page before the game starts: seats and bots on the left, the host's settings on the right. */
export function LobbyPage({ room }: { room: RoomInfo }) {
  const me = room.you;
  const isHost = !!me && room.hostId === me;
  const s = room.settings;
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/r/${room.code}`;
  const locked = !isHost;

  const set = (patch: Partial<GameSettings>) =>
    socket.emit('updateSettings', { ...s, ...patch }, (r) => setError(r.ok ? '' : r.error));
  // Switching mode moves points to win to that mode's default, unless the host already picked their own.
  const setMode = (mode: GameMode) =>
    set({
      mode,
      pointsToWin: s.pointsToWin === MODE_POINTS[s.mode] ? MODE_POINTS[mode] : s.pointsToWin,
      maxPlayers: Math.min(s.maxPlayers, MODE_MAX_PLAYERS[mode]),
    });
  const maxSeats = MODE_MAX_PLAYERS[s.mode];
  // Frontier points come slowly (buildings, shields, Capitals), so very high targets drag on.
  const FRONTIER_LONG_GAME = 16;
  const tooManyForFrontier = room.members.length > MODE_MAX_PLAYERS.frontier;
  const start = () => socket.emit('startGame', (r) => setError(r.ok ? '' : r.error));
  const addBot = () => socket.emit('addBot', (r) => setError(r.ok ? '' : r.error));
  const removeBot = (id: string) => socket.emit('removeBot', id, (r) => setError(r.ok ? '' : r.error));
  const nextLevel = (level: BotLevel = 'normal') => BOT_LEVELS[(BOT_LEVELS.indexOf(level) + 1) % BOT_LEVELS.length];
  const setBotLevel = (id: string, level: BotLevel) => socket.emit('setBotLevel', id, level, (r) => setError(r.ok ? '' : r.error));
  const leave = () => socket.emit('leaveRoom'); // the root layout takes you home once you're out

  const copy = async () => {
    await navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const share = () => navigator.share?.({ title: 'Join my Terran game', url: link }).catch(() => {});

  const open = Math.max(0, s.maxPlayers - room.members.length);
  // Best fit follows the people actually sitting down, so it changes as players join or leave.
  const seated = Math.max(2, room.members.length);
  const bestFit = suggestedMap(seated);
  const MAP_IDS = ALL_MAPS.filter((id) => mapAllows(id, s.mode));
  const fits = (id: MapId) => seated >= MAPS[id].minPlayers && seated <= MAPS[id].maxPlayers;
  const minPlayers = Math.max(2, room.members.length);
  // A map is only played by its own player range. The host may still pick any map; the lobby warns,
  // and the game can't start until the players sitting down fit the map.
  const chosen = s.mapId in MAPS ? MAPS[s.mapId as MapId] : null;
  const mapMisfit = chosen && (room.members.length < chosen.minPlayers || room.members.length > chosen.maxPlayers) ? chosen : null;
  const mapWarning = !chosen
    ? null
    : mapMisfit
      ? `${chosen.name} is made for ${chosen.minPlayers}–${chosen.maxPlayers} players. With ${room.members.length} the game can't start: pick Best fit or another map.`
      : s.maxPlayers > chosen.maxPlayers
        ? `${chosen.name} is made for up to ${chosen.maxPlayers} players. If more join, you'll need another map.`
        : null;

  // Maps sit in one row that slides sideways with the ‹ › buttons, so the rules stay in view.
  const mapRow = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const checkEnds = () => {
    const el = mapRow.current;
    if (!el) return;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    setEnds({ start, end });
    el.classList.toggle('fade-start', !start);
    el.classList.toggle('fade-end', !end);
  };
  const slide = (dir: number) => mapRow.current?.scrollBy({ left: dir * mapRow.current.clientWidth * 0.8, behavior: 'smooth' });
  useEffect(() => {
    // Keep the chosen map in view, e.g. when the host picks it or the player count changes.
    mapRow.current?.querySelector('.choice.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    checkEnds();
  }, [s.mapId, s.maxPlayers]);

  return (
    <div className="lobby">
      <aside className="card seats">
        <div className="row spread">
          <h2>
            Players <span className="muted">{room.members.length}/{s.maxPlayers}</span>
          </h2>
          <button className="ghost-btn" onClick={leave} title="Leave the room">
            <Icon name="leave" small /> Leave
          </button>
        </div>
        <ul className="seat-list">
          {room.members.map((m, i) => (
            <li key={m.id} className="seat">
              <Avatar name={m.name} color={PLAYER_COLORS[i % PLAYER_COLORS.length]} size={34} />
              <span className="seat-name">
                <b>
                  {m.bot && <Icon name="bot" small />}
                  {m.name}
                </b>
                {m.bot ? (
                  isHost ? (
                    <button
                      className={`bot-level ${m.level ?? 'normal'}`}
                      title="How well this bot plays. Tap to change."
                      onClick={() => setBotLevel(m.id, nextLevel(m.level))}
                    >
                      {LEVEL_NAMES[m.level ?? 'normal']} ▾
                    </button>
                  ) : (
                    <small>Bot · {LEVEL_NAMES[m.level ?? 'normal']}</small>
                  )
                ) : (
                  <small>
                    {[m.id === me && 'You', m.id === room.hostId && 'Host', !m.connected && 'Reconnecting…']
                      .filter(Boolean)
                      .join(' · ') || 'Ready'}
                  </small>
                )}
              </span>
              {m.bot && isHost ? (
                <button className="seat-x" title="Remove this bot" aria-label={`Remove ${m.name}`} onClick={() => removeBot(m.id)}>
                  ✕
                </button>
              ) : (
                <span className={`seat-dot${m.connected ? '' : ' off'}`} title={m.connected ? 'Connected' : 'Reconnecting'} />
              )}
            </li>
          ))}
          {Array.from({ length: open }, (_, i) => (
            <li key={`open${i}`} className="seat open">
              {isHost ? (
                <button className="add-bot" onClick={addBot}>
                  <Icon name="bot" small /> Add bot
                </button>
              ) : (
                <span className="muted">Open seat</span>
              )}
            </li>
          ))}
        </ul>
        <p className="muted small">Friends join with the room link or code. Empty seats can be filled with bots.</p>
      </aside>

      <section className="card room-settings">
        <header className="room-head">
          <h2>
            Room <span className="room-code">{room.code}</span>
          </h2>
          <div className="invite">
            <span className="invite-label">Invite friends</span>
            <div className="invite-row">
              <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Room link" />
              <button className="primary" onClick={copy}>
                <Icon name={copied ? 'check' : 'copy'} small /> {copied ? 'Copied' : 'Copy'}
              </button>
              {'share' in navigator && (
                <button onClick={share} className="share-btn">
                  Share
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="settings-scroll">
          {locked && <p className="host-note">The host chooses the settings. You'll see changes here as they make them.</p>}

          <div className="set-title-row">
            <h3 className="set-title">Map</h3>
            <div className="stepper map-arrows">
              <button type="button" aria-label="Earlier maps" disabled={ends.start} onClick={() => slide(-1)}>
                ‹
              </button>
              <button type="button" aria-label="More maps" disabled={ends.end} onClick={() => slide(1)}>
                ›
              </button>
            </div>
          </div>
          <div className="choice-grid map-row scroll-fade" ref={mapRow} onScroll={checkEnds}>
            <button type="button" className={`choice${s.mapId === 'auto' ? ' on' : ''}`} disabled={locked} onClick={() => set({ mapId: 'auto' })}>
              <span className="choice-art">
                <MapThumb mapId={bestFit} />
                <span className="choice-badge"><Icon name="sparkle" small />Best fit</span>
              </span>
              <b>Best fit</b>
              <small>{MAPS[bestFit].name} for {seated} players</small>
            </button>
            {[...MAP_IDS.filter(fits), ...MAP_IDS.filter((id) => !fits(id))].map((id) => (
              <button
                type="button"
                key={id}
                className={`choice${s.mapId === id ? ' on' : ''}${fits(id) ? '' : ' dim'}`}
                disabled={locked}
                onClick={() => set({ mapId: id })}
                title={fits(id) ? MAPS[id].blurb : `Made for ${MAPS[id].minPlayers}–${MAPS[id].maxPlayers} players, not ${seated}`}
              >
                <span className="choice-art">
                  <MapThumb mapId={id} />
                </span>
                <b>{MAPS[id].name}</b>
                <small>
                  {!fits(id) && <span className="map-warn" aria-label="Doesn't fit this many players">⚠ </span>}
                  {MAPS[id].minPlayers}–{MAPS[id].maxPlayers} players
                </small>
              </button>
            ))}
            <button type="button" className={`choice${s.mapId === 'random' ? ' on' : ''}`} disabled={locked} onClick={() => set({ mapId: 'random' })}>
              <span className="choice-art">
                <MapThumb mapId={bestFit} mystery />
              </span>
              <b>Random</b>
              <small>Any map that fits</small>
            </button>
          </div>
          {mapWarning && <small className="setting-note map-note" role="status">⚠ {mapWarning}</small>}

          <h3 className="set-title">Game mode</h3>
          <div className="mode-grid">
            <button type="button" className={`choice mode${s.mode === 'classic' ? ' on' : ''}`} disabled={locked} onClick={() => setMode('classic')}>
              <b>Classic</b>
              <small>Build, trade and race to {MODE_POINTS.classic} points with Fortune cards.</small>
            </button>
            <button type="button" className={`choice mode${s.mode === 'frontier' ? ' on' : ''}`} disabled={locked || tooManyForFrontier} onClick={() => setMode('frontier')}>
              <b>Frontier</b>
              <small>
                Goods, guilds and wardens. Hold the island against the raiders' fleet. {MODE_POINTS.frontier} points, 2 to {MODE_MAX_PLAYERS.frontier} players.
              </small>
            </button>
          </div>

          <h3 className="set-title">Rules</h3>
          <div className="rule-grid">
            <Toggle label="Private game" hint="Only people with the link can join" icon={<Icon name="lock" />} value={s.privateGame} disabled={locked} onChange={(v) => set({ privateGame: v })} />
            <Toggle label="Hide bank cards" hint="Don't show what's left in the bank" icon={<Icon name="eyeOff" />} value={s.hideBankCards} disabled={locked} onChange={(v) => set({ hideBankCards: v })} />
            <Toggle label="Friendly Raider" hint="Can't target players with 2 or fewer points" icon={<Icon name="heart" />} value={s.friendlyRaider} disabled={locked} onChange={(v) => set({ friendlyRaider: v })} />
            <Toggle label="Balanced dice" hint="Rolls even out over a few games, never fully predictable" icon={<Icon name="dice" />} value={s.balancedDice} disabled={locked} onChange={(v) => set({ balancedDice: v })} />
            <Toggle label="Special build phase" hint="5+ players: raise a flag to build after a turn" icon={<Icon name="flag" />} value={s.extraBuildPhase} disabled={locked} onChange={(v) => set({ extraBuildPhase: v })} />
          </div>

          <h3 className="set-title">Game settings</h3>
          <div className="adv-grid">
            <Stepper
              label="Turn timer"
              icon={<Icon name="timer" small />}
              value={s.turnTimerSeconds}
              options={TIMERS}
              format={(t) => (t ? `${t}s` : 'Off')}
              disabled={locked}
              onChange={(v) => set({ turnTimerSeconds: v })}
            />
            <Stepper
              label="Max players"
              icon={<Icon name="users" small />}
              value={s.maxPlayers}
              options={PLAYER_COUNTS.filter((n) => (n >= minPlayers && n <= maxSeats) || n === s.maxPlayers)}
              format={(n) => `${n} / ${maxSeats}`}
              disabled={locked}
              onChange={(v) => set({ maxPlayers: v })}
            />
            <Slider label="Points to win" icon={<Icon name="star" small />} value={s.pointsToWin} min={POINTS_RANGE.min} max={POINTS_RANGE.max} disabled={locked} note={s.mode === 'frontier' && s.pointsToWin > FRONTIER_LONG_GAME ? 'Frontier games above 16 points can run very long.' : undefined} onChange={(v) => set({ pointsToWin: v })} />
            <Slider label="Discard limit on a 7" icon={<Icon name="cards" small />} value={s.discardLimit} min={5} max={20} disabled={locked} onChange={(v) => set({ discardLimit: v })} />
          </div>
        </div>

        <footer className="room-foot">
          {error && <div className="error">{error}</div>}
          {isHost ? (
            <button className="primary big" onClick={start} disabled={room.members.length < 2 || !!mapMisfit}>
              {room.members.length < 2
                ? 'Add a bot or wait for a friend to start'
                : mapMisfit
                  ? `${mapMisfit.name} needs ${mapMisfit.minPlayers}–${mapMisfit.maxPlayers} players`
                  : `Start game with ${room.members.length} players`}
            </button>
          ) : (
            <p className="muted waiting">Waiting for the host to start…</p>
          )}
        </footer>
      </section>
    </div>
  );
}
