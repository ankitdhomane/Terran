import { useEffect } from 'react';
import { LogText } from '@client/components/LogText';
import type { GameView } from '@shared/engine';
import type { ReplayFrame } from '@shared/protocol';

export interface ReplayState {
  frames: ReplayFrame[];
  index: number;
  playing: boolean;
  speed: 1 | 2 | 4;
}

const STEP_MS = 700;

/** The game view as it looked at one frame of the replay. */
export function viewAtFrame(v: GameView, r: ReplayState): GameView {
  const f = r.frames[r.index];
  const lines = r.frames.slice(Math.max(0, r.index - 60), r.index + 1).flatMap((fr) => fr.text.map((text) => ({ t: fr.t, text })));
  return {
    ...v,
    roads: f.roads,
    buildings: f.buildings,
    raiderTile: f.raiderTile,
    dice: f.dice,
    current: f.current,
    turnNumber: f.turn,
    grandRoute: f.grandRoute,
    strongestGuard: f.strongestGuard,
    points: f.points,
    handCounts: f.hands,
    trades: [],
    buildRequests: [],
    bank: null, // the bank's counts aren't recorded per move
    log: lines,
  };
}

/** Next/previous frame that starts a new turn. */
function turnJump(frames: ReplayFrame[], from: number, dir: 1 | -1) {
  const turn = frames[from].turn;
  let i = from;
  if (dir === 1) {
    while (i < frames.length - 1 && frames[i].turn === turn) i++;
    return i;
  }
  // Back to the start of this turn, or of the previous one if we're already there.
  while (i > 0 && frames[i - 1].turn === turn) i--;
  if (i === from && i > 0) {
    const prev = frames[i - 1].turn;
    i--;
    while (i > 0 && frames[i - 1].turn === prev) i--;
  }
  return i;
}

/** Play, pause, step and scrub through a finished game. */
export function ReplayBar({ r, set, close }: { r: ReplayState; set: (r: ReplayState) => void; close: () => void }) {
  const last = r.frames.length - 1;
  useEffect(() => {
    if (!r.playing) return;
    if (r.index >= last) return set({ ...r, playing: false });
    const t = setTimeout(() => set({ ...r, index: r.index + 1 }), STEP_MS / r.speed);
    return () => clearTimeout(t);
  }, [r, last, set]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') set({ ...r, playing: false, index: Math.min(last, r.index + 1) });
      if (e.key === 'ArrowLeft') set({ ...r, playing: false, index: Math.max(0, r.index - 1) });
      if (e.key === ' ') {
        e.preventDefault();
        set({ ...r, playing: !r.playing, index: r.index >= last ? 0 : r.index });
      }
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [r, last, set, close]);

  const f = r.frames[r.index];
  const go = (index: number) => set({ ...r, playing: false, index: Math.max(0, Math.min(last, index)) });
  return (
    <div className="replay-bar">
      <div className="replay-buttons">
        <button onClick={() => go(0)} title="Start" aria-label="Start">⏮</button>
        <button onClick={() => go(turnJump(r.frames, r.index, -1))} title="Previous turn" aria-label="Previous turn">⏪</button>
        <button onClick={() => go(r.index - 1)} title="Previous move (←)" aria-label="Previous move">◀</button>
        <button
          className="primary"
          onClick={() => set({ ...r, playing: !r.playing, index: r.index >= last ? 0 : r.index })}
          title="Play or pause (space)"
          aria-label={r.playing ? 'Pause' : 'Play'}
        >
          {r.playing ? '⏸' : '▶'}
        </button>
        <button onClick={() => go(r.index + 1)} title="Next move (→)" aria-label="Next move">▶︎|</button>
        <button onClick={() => go(turnJump(r.frames, r.index, 1))} title="Next turn" aria-label="Next turn">⏩</button>
        <button onClick={() => go(last)} title="End" aria-label="End">⏭</button>
        <button onClick={() => set({ ...r, speed: r.speed === 1 ? 2 : r.speed === 2 ? 4 : 1 })} title="Speed">
          {r.speed}x
        </button>
        <button onClick={close} title="Back to results (Esc)">Results</button>
      </div>
      <input
        type="range"
        min={0}
        max={last}
        value={r.index}
        onChange={(e) => go(Number(e.target.value))}
        aria-label="Replay position"
      />
      <div className="replay-caption">
        <b>{f.turn === 0 ? 'Opening placement' : `Turn ${f.turn}`}</b>
        <span className="muted">
          {' '}
          · move {r.index + 1} of {last + 1}
        </span>
        {f.text.length > 0 && (
          <span className="replay-text">
            {' '}
            · <LogText text={f.text[f.text.length - 1]} />
          </span>
        )}
      </div>
    </div>
  );
}
