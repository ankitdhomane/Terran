import { useParams } from 'react-router';
import { HomePage } from '../home/HomePage';
import { useServerState } from '../RootLayout';
import { GamePage } from './game/GamePage';
import { LobbyPage } from './lobby/LobbyPage';

/** `/r/:code`: the lobby before the game starts, then the game itself. */
export function RoomPage() {
  const { code = '' } = useParams();
  const { room, game } = useServerState();
  // Not in this room (yet): a shared link, or a reload while we rejoin. Offer the join form with the code filled in.
  if (!room || room.code !== code.toUpperCase()) return <HomePage initialCode={code} />;
  if (!game) return <LobbyPage room={room} />;
  return <GamePage room={room} update={game} />;
}
