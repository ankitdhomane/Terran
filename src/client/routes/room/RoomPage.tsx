import { Suspense, lazy } from 'react';
import { useParams } from 'react-router';
import { HomePage } from '../home/HomePage';
import { useServerState } from '../RootLayout';
import { LobbyPage } from './lobby/LobbyPage';
import { loadGame } from '@client/lib/prefetch';

const GamePage = lazy(() => loadGame().then((m) => ({ default: m.GamePage })));

/** `/r/:code`: the lobby before the game starts, then the game itself. */
export function RoomPage() {
  const { code = '' } = useParams();
  const { room, game } = useServerState();
  // Not in this room (yet): a shared link, or a reload while we rejoin. Offer the join form with the code filled in.
  if (!room || room.code !== code.toUpperCase()) return <HomePage initialCode={code} />;
  if (!game) return <LobbyPage room={room} />;
  return (
    <Suspense fallback={<div className="game-loading">Loading the board…</div>}>
      <GamePage room={room} update={game} />
    </Suspense>
  );
}
