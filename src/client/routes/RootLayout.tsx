import { useEffect, useRef } from 'react';
import { prefetchGame } from '@client/lib/prefetch';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { ConnectionBanner } from '@client/components/ConnectionBanner';
import { useServer, type ServerState } from '@client/lib/socket';

/** The room and game the server has seated you in, for any page under the root layout. */
export const useServerState = () => useOutletContext<ServerState>();

/**
 * Wraps every page. The server decides which room you are in, so this keeps the URL in step with it:
 * joining or creating a room takes you to /r/<code>, and leaving one takes you back to /.
 */
export function RootLayout() {
  const server = useServer();
  const { room } = server;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const wasInRoom = useRef(false);

  useEffect(prefetchGame, []);
  useEffect(() => {
    // The map maker can be open while you sit in a room (to make a map for it): stay there.
    if (pathname === '/maker') return;
    if (room) {
      wasInRoom.current = true;
      const path = `/r/${room.code}`;
      if (pathname !== path) navigate(path, { replace: true });
    } else if (wasInRoom.current) {
      wasInRoom.current = false;
      if (pathname !== '/') navigate('/', { replace: true });
    }
  }, [room, pathname, navigate]);

  return (
    <>
      <ConnectionBanner server={server} />
      <Outlet context={server} />
    </>
  );
}
