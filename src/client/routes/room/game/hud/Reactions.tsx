import { useEffect, useRef, useState } from 'react';
import { REACTIONS, type Reaction, type ReactionKey } from '@shared/protocol';
import type { Card } from '@shared/types';
import { ResIcon } from '@client/components/ResIcon';
import { RES_NAME } from '@client/lib/resources';
import { Icon } from '@client/components/Icon';
import { socket } from '@client/lib/socket';

/** What each quick reaction shows: a picture and a word. No chat, just these. */
export const REACTION_FACE: Record<ReactionKey, { face: string; text: string }> = {
  nice: { face: '👍', text: 'Nice!' },
  ouch: { face: '😖', text: 'Ouch' },
  trade: { face: '🤝', text: 'Trade?' },
  gg: { face: '🏆', text: 'GG' },
  laugh: { face: '😂', text: 'Haha' },
  wow: { face: '😮', text: 'Wow' },
};

/** The smile button on the rail: opens the six reactions, and the "I need..." trade wishes. */
export function ReactionButton({ cards, wish }: { cards: Card[]; wish: Card | null }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const send = (key: ReactionKey) => {
    socket.emit('react', key);
    setOpen(false);
  };
  const ask = (card: Card | null) => {
    socket.emit('wish', card);
    setOpen(false);
  };
  return (
    <div className="react-wrap" ref={box}>
      <button className={`rail-btn ${open ? 'on' : ''}`} title="Quick reaction" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="smile" />
        <span>React</span>
      </button>
      {open && (
        <div className="react-menu" role="menu">
          {REACTIONS.map((k) => (
            <button key={k} role="menuitem" onClick={() => send(k)} title={REACTION_FACE[k].text}>
              <span className="react-face">{REACTION_FACE[k].face}</span>
              <small>{REACTION_FACE[k].text}</small>
            </button>
          ))}
          <div className="wish-row" role="group" aria-label="I need">
            <small>I need</small>
            {cards.map((c) => (
              <button key={c} className={`wish-pick ${wish === c ? 'on' : ''}`} onClick={() => ask(wish === c ? null : c)} title={wish === c ? 'Clear your wish' : `Tell everyone you need ${RES_NAME[c]}`}>
                <ResIcon r={c} />
              </button>
            ))}
            {wish && (
              <button className="wish-clear" onClick={() => ask(null)} title="Clear your wish">
                ✕
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type Shown = Reaction & { id: number; x: number; y: number };

/** Pops each reaction up as a bubble over that player's picture for a couple of seconds. */
export function ReactionLayer() {
  const [shown, setShown] = useState<Shown[]>([]);
  const next = useRef(0);
  useEffect(() => {
    const onReaction = (r: Reaction) => {
      // The player's picture that is on screen right now (phones and desktop lay cards out differently).
      const el = [...document.querySelectorAll<HTMLElement>(`[data-player="${CSS.escape(r.player)}"] .pcard-who`)].find((e) => e.offsetParent !== null);
      const rect = el?.getBoundingClientRect();
      const id = next.current++;
      const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const y = rect ? rect.top : 80;
      setShown((all) => [...all.slice(-7), { ...r, id, x, y }]);
      setTimeout(() => setShown((all) => all.filter((s) => s.id !== id)), 2600);
    };
    socket.on('reaction', onReaction);
    return () => {
      socket.off('reaction', onReaction);
    };
  }, []);
  return (
    <div className="react-layer" aria-live="polite">
      {shown.map((s) => (
        <div key={s.id} className="react-bubble" style={{ left: s.x, top: s.y }}>
          <span className="react-face">{REACTION_FACE[s.key].face}</span>
          {REACTION_FACE[s.key].text}
        </div>
      ))}
    </div>
  );
}
