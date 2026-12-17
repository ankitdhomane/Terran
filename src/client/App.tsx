import { useEffect, useState } from 'react';
import { MAPS } from '../shared/maps';
import type { PublicRoom, RoomInfo } from '../shared/protocol';
import type { GameSettings, MapId } from '../shared/types';
import { Game } from './Game';
import { playerId, saveName, savedName, socket, useServer } from './socket';

export function App() {
  const { connected, room, game } = useServer();

  return (
    <>
      {!connected && <div className="banner">Connecting to the server…</div>}
      {!room && <Home />}
      {room && !game && <Lobby room={room} />}
      {room && game && <Game room={room} update={game} />}
    </>
  );
}

function Home() {
  const [name, setName] = useState(savedName());
  const [code, setCode] = useState(() => location.pathname.match(/^\/r\/([A-Za-z0-9]+)/)?.[1]?.toUpperCase() ?? '');
  const [error, setError] = useState('');
  const [rooms, setRooms] = useState<PublicRoom[]>([]);

  useEffect(() => {
    const load = () => socket.emit('listRooms', setRooms);
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  const needName = () => {
    if (!name.trim()) {
      setError('Pick a name first');
      return true;
    }
    saveName(name.trim());
    return false;
  };

  const create = () => {
    if (needName()) return;
    socket.emit('createRoom', { playerId, name }, (r) => {
      if (!r.ok) return setError(r.error);
      history.replaceState(null, '', `/r/${r.code}`);
    });
  };

  // Quick practice: a room with 3 bots that starts straight away.
  const practice = () => {
    if (needName()) return;
    socket.emit('createRoom', { playerId, name }, (r) => {
      if (!r.ok) return setError(r.error);
      history.replaceState(null, '', `/r/${r.code}`);
      const addOne = (left: number) => {
        if (!left) return socket.emit('startGame', (s) => !s.ok && setError(s.error));
        socket.emit('addBot', (b) => (b.ok ? addOne(left - 1) : setError(b.error)));
      };
      addOne(3);
    });
  };

  const join = (c = code) => {
    if (needName()) return;
    socket.emit('joinRoom', { code: c, playerId, name }, (r) => {
      if (!r.ok) return setError(r.error);
      history.replaceState(null, '', `/r/${c.toUpperCase()}`);
    });
  };

  return (
    <div className="home">
      <h1 className="logo">
        <span className="hex">⬢</span> Terran
      </h1>
      <p className="tagline">Settle the island, trade, and build. Free for 2 to 8 players.</p>
      <div className="card">
        <label>
          Your name
          <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ankit" />
        </label>
        <button className="primary big" onClick={create}>
          Create a game
        </button>
        <button className="big" onClick={practice}>
          🤖 Practice against 3 bots
        </button>
        <div className="or">or join with a code</div>
        <div className="row">
          <input
            value={code}
            maxLength={6}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ROOM CODE"
            className="code-input"
          />
          <button onClick={() => join()} disabled={!code}>
            Join
          </button>
        </div>
        {error && <div className="error">{error}</div>}
      </div>
      {rooms.length > 0 && (
        <div className="card">
          <h3>Open games</h3>
          {rooms.map((r) => (
            <div className="row spread" key={r.code}>
              <span>
                {r.host}'s game · {r.players}/{r.maxPlayers}
              </span>
              <button onClick={() => join(r.code)}>Join</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const MAP_OPTIONS: { value: GameSettings['mapId']; label: string }[] = [
  { value: 'auto', label: 'Best fit for player count' },
  { value: 'random', label: 'Random' },
  ...(Object.keys(MAPS) as MapId[]).map((id) => ({
    value: id,
    label: `${MAPS[id].name} (${MAPS[id].minPlayers}–${MAPS[id].maxPlayers} players)`,
  })),
];

function Lobby({ room }: { room: RoomInfo }) {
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
  const leave = () => {
    socket.emit('leaveRoom');
    history.replaceState(null, '', '/');
  };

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
                {m.bot ? '🤖 ' : ''}
                {m.name}
                {m.id === room.hostId && <span className="badge">host</span>}
                {m.id === playerId && <span className="badge">you</span>}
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
            🤖 Add a bot {full && <span className="muted">(room full)</span>}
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
            label="Extra build phase"
            hint="With 5+ players, everyone can build after each turn"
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

function Stepper(p: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <span>{p.label}</span>
      <div className="row">
        <button type="button" onClick={() => p.onChange(Math.max(p.min, p.value - 1))} disabled={p.value <= p.min}>
          −
        </button>
        <b>{p.value}</b>
        <button type="button" onClick={() => p.onChange(Math.min(p.max, p.value + 1))} disabled={p.value >= p.max}>
          +
        </button>
      </div>
    </div>
  );
}

function Toggle(p: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={p.value} onChange={(e) => p.onChange(e.target.checked)} />
      <span>
        <b>{p.label}</b>
        <small>{p.hint}</small>
      </span>
    </label>
  );
}
