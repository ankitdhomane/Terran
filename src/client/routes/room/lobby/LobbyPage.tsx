import { useState } from 'react';
import type { RoomInfo } from '@shared/protocol';
import type { GameSettings } from '@shared/types';
import { playerId, socket } from '@client/lib/socket';
import { MAP_OPTIONS } from './mapOptions';
import { Stepper } from './Stepper';
import { Toggle } from './Toggle';
import { Icon } from '@client/components/Icon';

/** Room page before the game starts: players, bots and host settings. */
export function LobbyPage({ room }: { room: RoomInfo }) {
  const isHost = room.hostId === playerId;
  const s = room.settings;
  const [error, setError] = useState('');
  const link = `${location.origin}/r/${room.code}`;

  const set = (patch: Partial<GameSettings>) =>
    socket.emit('updateSettings', { ...s, ...patch }, (r) => setError(r.ok ? '' : r.error));

  const start = () => socket.emit('startGame', (r) => setError(r.ok ? '' : r.error));
  const addBot = () => socket.emit('addBot', (r) => setError(r.ok ? '' : r.error));
  const removeBot = (id: string) => socket.emit('removeBot', id, (r) => setError(r.ok ? '' : r.error));
  const full = room.members.length >= s.maxPlayers;
  const leave = () => socket.emit('leaveRoom'); // the root layout takes you home once you're out

  const share = async () => {
    if (navigator.share) await navigator.share({ title: 'Join my Terran game', url: link }).catch(() => {});
    else await navigator.clipboard?.writeText(link);
  };

  return (
    <div className="lobby">
      <div className="card">
        <div className="row spread">
          <h2>Room {room.code}</h2>
          <button onClick={leave}>Leave</button>
        </div>
        <p className="muted">Friends join with this code or link:</p>
        <div className="row">
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button onClick={share}>Share</button>
        </div>
        <h3>
          Players {room.members.length}/{s.maxPlayers}
        </h3>
        <ul className="members">
          {room.members.map((m) => (
            <li key={m.id} className="member">
              <span>
                {m.bot && <Icon name="bot" small />}
                {m.name}
                {m.id === room.hostId && <span className="badge">host</span>}
                {m.id === playerId && <span className="badge">you</span>}
                {!m.connected && <span className="badge">reconnecting…</span>}
              </span>
              {m.bot && isHost && (
                <button className="x" title="Remove this bot" onClick={() => removeBot(m.id)}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
        {isHost && (
          <button onClick={addBot} disabled={full} title={full ? 'Raise Max players to add more' : 'Add a computer player'}>
            <Icon name="bot" small /> Add a bot {full && <span className="muted">(room full)</span>}
          </button>
        )}
      </div>

      <div className="card settings">
        <h3>Game settings {!isHost && <span className="muted">(host chooses)</span>}</h3>
        <fieldset disabled={!isHost}>
          <label>
            Map
            <select value={s.mapId} onChange={(e) => set({ mapId: e.target.value as GameSettings['mapId'] })}>
              {MAP_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <Stepper label="Max players" value={s.maxPlayers} min={2} max={8} onChange={(v) => set({ maxPlayers: v })} />
          <Stepper label="Points to win" value={s.pointsToWin} min={3} max={20} onChange={(v) => set({ pointsToWin: v })} />
          <Stepper label="Discard limit on a 7" value={s.discardLimit} min={5} max={20} onChange={(v) => set({ discardLimit: v })} />
          <label>
            Turn timer
            <select value={s.turnTimerSeconds} onChange={(e) => set({ turnTimerSeconds: Number(e.target.value) })}>
              {[0, 30, 60, 90, 120, 180].map((t) => (
                <option key={t} value={t}>
                  {t ? `${t} seconds` : 'Off'}
                </option>
              ))}
            </select>
          </label>
          <Toggle label="Private game" hint="Only people with the code can join" value={s.privateGame} onChange={(v) => set({ privateGame: v })} />
          <Toggle
            label="Special build phase"
            hint="With 5+ players, raise a flag during someone's turn to build (no trading or Fortune cards) when it ends"
            value={s.extraBuildPhase}
            onChange={(v) => set({ extraBuildPhase: v })}
          />
          <Toggle label="Hide bank cards" hint="Don't show how many cards the bank has left" value={s.hideBankCards} onChange={(v) => set({ hideBankCards: v })} />
          <Toggle
            label="Friendly Raider"
            hint="The Raider can't target players with 2 or fewer points"
            value={s.friendlyRaider}
            onChange={(v) => set({ friendlyRaider: v })}
          />
          <Toggle label="Balanced dice" hint="Rolls even out over the game" value={s.balancedDice} onChange={(v) => set({ balancedDice: v })} />
        </fieldset>
        {isHost ? (
          <button className="primary big" onClick={start} disabled={room.members.length < 2}>
            {room.members.length < 2 ? 'Waiting for players…' : `Start game with ${room.members.length} players`}
          </button>
        ) : (
          <p className="muted">Waiting for the host to start…</p>
        )}
        {error && <div className="error">{error}</div>}
      </div>
    </div>
  );
}
