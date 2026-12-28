import { useState } from 'react';
import { bankRate, type GameView } from '@shared/engine';
import { COSTS, RESOURCES, emptyPlayerStats } from '@shared/types';
import { affords, asState } from '../state';

/** What the guided first game says right now, from the game state and what you have already done. */
export function coachText(v: GameView): { text: string; done?: boolean } | null {
  const mine = v.players[v.current]?.id === v.you;
  const st = { ...emptyPlayerStats(), ...(v.stats?.players[v.you] ?? {}) };
  if (v.phase === 'ended') return null; // the results screen takes over
  if (v.phase === 'setup') {
    if (!mine) return { text: 'The bots place their pieces. Your second Village comes after theirs.' };
    const second = v.setupStep?.round === 1;
    if (v.setupStep?.expect === 'village')
      return {
        text: second
          ? 'Place your second Village. This one also hands you a card from each tile around it.'
          : 'Welcome! Tap a glowing spot to place your first Village. Spots touching numbers with more dots pay more often.',
      };
    return { text: 'Now tap a glowing edge to lay a road beside that Village. New Villages must touch your roads.' };
  }
  if (v.phase === 'discard') return v.pendingDiscards[v.you] ? { text: 'A 7! Anyone holding more than 7 cards gives up half. Tap the cards to give up.' } : { text: 'A 7! Players with too many cards are discarding.' };
  if (!mine) return st.rolls >= 2 ? null : { text: 'The bots are taking their turns. Yours comes next.' };
  if (v.phase === 'roll') return { text: st.rolls === 0 ? 'Your turn! Tap the dice to roll. Every tile with that number pays the Villages around it.' : 'Roll again: tap the dice.' };
  if (v.phase === 'moveRaider') return { text: 'You rolled a 7: move the Raider. Tap a tile, ideally one beside a rival. It pays nothing while the Raider sits there.' };
  if (v.phase === 'steal') return { text: 'Now pick whose card to take.' };
  if (v.phase === 'roadBuilding') return { text: 'Tap a glowing edge to lay the road.' };
  if (v.phase !== 'main') return null;
  // Only suggest what your cards still allow: you may have spent them on something else first.
  const me = v.players.find((p) => p.id === v.you);
  const canTrade = !!me && RESOURCES.some((r) => me.hand[r] >= bankRate(asState(v), v.you, r));
  const canRoad = !!me && affords(me, COSTS.road);
  if (st.rolls === 1 && !st.bankTrades && canTrade)
    return { text: 'Your cards are in your hand below. Try a bank trade: tap Trade, pick 1 card under You get, then tap a card under You give as many times as its rate (4:1, less with a harbor), and Trade with bank.' };
  if (st.rolls === 1 && !st.roadsBuilt && canRoad) return { text: 'Build a road: tap Road (it costs timber and clay), then a glowing edge.' };
  if (st.rolls === 1) return { text: `${st.roadsBuilt ? 'Nice road! ' : ''}Tap End turn and watch the bots play.` };
  return {
    text: 'You know the basics! Villages are 1 point and Towns 2. Trade, build and race to 10 points. Tap Rules on the left any time.',
    done: true,
  };
}

/** The coach bubble of the guided first game. It never blocks the board. */
export function Coach({ v }: { v: GameView }) {
  const [hidden, setHidden] = useState(false);
  const c = coachText(v);
  if (!c || (hidden && c.done)) return null;
  return (
    <div className="coach" role="status" aria-live="polite">
      <b>Guide</b>
      <p>{c.text}</p>
      {c.done && (
        <button className="primary" onClick={() => setHidden(true)}>
          Got it
        </button>
      )}
    </div>
  );
}
