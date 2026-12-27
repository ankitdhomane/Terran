/** How close (px) and how soon (ms after the server answered) a second tap counts as part of a double tap. */
const NEAR = 30;
const SOON = 500;
/** Stop waiting for an answer after this long, so a dropped connection never blocks a spot for good. */
const MAX_WAIT = 3_000;

interface Sent {
  x: number;
  y: number;
  at: number;
  /** When the server accepted the move, or null while it is on its way. */
  doneAt: number | null;
}

/**
 * Drops the second tap of a double tap when the first one made a move. The screen changes under your finger after
 * a move (End turn shows up by the dice, the steal choices open over the board, a new Village can become a Town),
 * so without this the second tap would make a move you never meant.
 */
export class TapGuard {
  private at = { x: -1e4, y: -1e4 };
  private sent: Sent | null = null;

  /** A tap is about to be handled. Returns false if it should be ignored. */
  tap(x: number, y: number, now: number): boolean {
    const s = this.sent;
    if (s && Math.hypot(x - s.x, y - s.y) <= NEAR && now < (s.doneAt === null ? s.at + MAX_WAIT : s.doneAt + SOON)) return false;
    this.at = { x, y };
    return true;
  }

  /** The last tap sent a move. Call the returned function with the server's answer. */
  move(now: number): (ok: boolean, now: number) => void {
    const sent: Sent = { ...this.at, at: now, doneAt: null };
    this.sent = sent;
    return (ok, doneAt) => {
      sent.doneAt = doneAt;
      // A refused move changed nothing, so trying again straight away is fine.
      if (!ok && this.sent === sent) this.sent = null;
    };
  }
}
