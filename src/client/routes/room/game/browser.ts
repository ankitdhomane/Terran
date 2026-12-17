import { socket } from '@client/lib/socket';

/** Leaves the room; the root layout then takes you back to the home page. */
export function leaveGame() {
  sessionStorage.removeItem('terran.room');
  socket.emit('leaveRoom');
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}
