import { useEffect, useRef, useState } from 'react';
import type { GameView } from '@shared/engine';
import { diffViews } from '../fx/events';

const SHOW_MS = 4000;

/**
 * With only one player to rob there is nothing to choose, so the card is taken straight away.
 * This says so, or it looks like the choice went missing.
 */
export function StealNotice({ v }: { v: GameView }) {
  const prev = useRef(v);
  const [shown, setShown] = useState<{ name: string } | null>(null);

  useEffect(() => {
    const name = onlyVictim(prev.current, v);
    prev.current = v;
    if (name) setShown({ name });
  }, [v]);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [shown]);

  if (!shown) return null;
  return (
    <div className="robber-notice" role="status">
      You took a card from {shown.name}, the only player there with cards.
    </div>
  );
}

/** The player you just robbed without a choice (moving the Raider led straight to the steal), or null. */
export function onlyVictim(prev: GameView, next: GameView): string | null {
  if (prev.phase !== 'moveRaider' || prev.players[prev.current].id !== prev.you) return null;
  for (const e of diffViews(prev, next)) if (e.type === 'steal' && e.thief === next.you) return next.players.find((p) => p.id === e.victim)?.name ?? null;
  return null;
}
