// The game screen (board, Frontier, results, replays) is most of the code, so it is split off:
// the home screen and lobby appear first, and the game loads in the background once the page is idle.
export const loadGame = () => import('../routes/room/game/GamePage');

let started = false;
export function prefetchGame() {
  if (started) return;
  started = true;
  const idle = (window as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
  idle(() => void loadGame());
}
