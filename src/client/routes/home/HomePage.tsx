import { useEffect, useState } from 'react';
import type { MyGame, PublicRoom } from '@shared/protocol';
import { playerId, saveName, savedName, socket } from '@client/lib/socket';
import { LogoMark } from '@client/components/ArtIcon';
import { Icon } from '@client/components/Icon';
import { Link } from 'react-router';
import { RecordCard } from './RecordCard';

// Once the server seats you in a room, the root layout moves you to /r/<code>.

/** The landing page at `/`, also shown at `/r/:code` until you have joined that room. */
export function HomePage({ initialCode = '' }: { initialCode?: string }) {
  const [name, setName] = useState(savedName());
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [error, setError] = useState('');
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [mine, setMine] = useState<MyGame | null>(null);

  useEffect(() => {
    const load = () => {
      socket.emit('listRooms', setRooms);
      socket.emit('findMyGame', { playerId }, (r) => setMine(r.ok ? r.game : null));
    };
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
      if (!r.ok) setError(r.error);
    });
  };

  // Quick practice: a room with 3 bots that starts straight away.
  const practice = () => {
    if (needName()) return;
    socket.emit('createRoom', { playerId, name }, (r) => {
      if (!r.ok) return setError(r.error);
      const addOne = (left: number) => {
        if (!left) return socket.emit('startGame', (s) => !s.ok && setError(s.error));
        socket.emit('addBot', (b) => (b.ok ? addOne(left - 1) : setError(b.error)));
      };
      addOne(3);
    });
  };

  // The guided first game: two Easy bots, no timer, and a guide that walks you through a turn.
  const learn = () => {
    if (needName()) return;
    socket.emit('createRoom', { playerId, name }, (r) => {
      if (!r.ok) return setError(r.error);
      socket.emit('startTutorial', (s) => !s.ok && setError(s.error));
    });
  };

  // Back to the seat you already have, so no name is needed.
  const resume = () =>
    mine &&
    socket.emit('joinRoom', { code: mine.code, playerId, name }, (r) => {
      if (!r.ok) setError(r.error);
    });

  const join = (c = code) => {
    if (needName()) return;
    socket.emit('joinRoom', { code: c, playerId, name }, (r) => {
      if (!r.ok) setError(r.error);
    });
  };

  return (
    <div className="home">
      <h1 className="logo">
        <LogoMark size={56} />
        Terran
      </h1>
      <p className="tagline">Settle the island, trade, and build. Free for 2 to 8 players.</p>
      {mine && (
        <div className="card resume-card">
          <div>
            <b>Your game is still running</b>
            <small>
              Room {mine.code} with {mine.others.join(', ')}
            </small>
          </div>
          <button className="primary" onClick={resume}>
            Resume game
          </button>
        </div>
      )}
      <div className="card">
        <label>
          Your name
          <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ankit" />
        </label>
        <button className="primary big" onClick={create}>
          Create a game
        </button>
        <button className="big" onClick={practice}>
          Practice against 3 bots
        </button>
        <button className="big ghost-learn" onClick={learn}>
          New here? Learn to play (5 min)
        </button>
        <Link className="big-link" to="/maker">
          <Icon name="map" small /> Make your own map
        </Link>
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
      <RecordCard />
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
