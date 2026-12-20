import { useEffect, useRef, useState } from 'react';
import type { GameView } from '@shared/engine';
import type { Resource } from '@shared/types';
import { RES_COLOR } from '@client/lib/resources';
import { resIconMarkup } from '@client/components/ResIcon';
import { play } from '@client/lib/sound';
import { Avatar } from '@client/components/Avatar';
import { Icon } from '@client/components/Icon';
import { diffViews, type FxEvent } from './events';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const center = (el: Element | null) => {
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

/** Briefly add a class to an element, so a CSS animation plays once. */
function flash(el: Element | null, cls: string, ms: number) {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).getBoundingClientRect(); // restart the animation if it is already running
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

/** Where a card for this player lands: your own hand slot, or their row in the players list. */
function cardTarget(view: GameView, player: string, r: Resource) {
  if (player === view.you) return center(document.querySelector(`[data-hand-res="${r}"]`));
  return center(document.querySelector(`[data-player-cards="${player}"]`) ?? document.querySelector(`[data-player="${player}"]`));
}

/** Fly a small resource card across the screen, then remove it. */
function fly(layer: HTMLElement, r: Resource, from: { x: number; y: number }, to: { x: number; y: number }, delay: number) {
  const card = document.createElement('span');
  card.className = 'fx-card';
  card.innerHTML = resIconMarkup(r);
  card.style.setProperty('--rc', RES_COLOR[r]);
  card.style.left = `${from.x}px`;
  card.style.top = `${from.y}px`;
  layer.appendChild(card);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lift = Math.min(120, Math.hypot(dx, dy) * 0.3);
  const anim = card.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
      { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1, offset: 0.15 },
      { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - lift}px)) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7)`, opacity: 0.9 },
    ],
    { duration: 850, delay, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' },
  );
  anim.onfinish = () => card.remove();
  anim.oncancel = () => card.remove();
  return delay + 850;
}

type Award = { player: string; kind: 'route' | 'robbers'; key: number };

function run(events: FxEvent[], view: GameView, layer: HTMLElement, showBanner: (text: string) => void, showAward: (a: Award) => void) {
  const still = reducedMotion();
  const board = document.querySelector('svg.board');
  let soundAt = 0;
  const later = (ms: number, f: () => void) => (ms ? setTimeout(f, ms) : f());

  for (const e of events) {
    switch (e.type) {
      case 'roll':
        play('dice');
        if (e.total === 7) later(650, () => play('raider'));
        if (!still) for (const t of e.tiles) later(450, () => flash(board?.querySelector(`[data-tile="${t}"]`) ?? null, 'fx-produce', 1400));
        soundAt = 450;
        break;
      case 'produce': {
        let i = 0;
        let mine = 0;
        let landed = 0;
        for (const g of e.gains) {
          const from = center(board?.querySelector(`[data-tile="${g.tile}"] polygon`) ?? null);
          const to = cardTarget(view, g.player, g.resource);
          const target = g.player === view.you ? document.querySelector(`[data-hand-res="${g.resource}"]`) : document.querySelector(`[data-player-cards="${g.player}"]`);
          if (still || !from || !to) {
            const step = mine;
            if (g.player === view.you) mine++;
            later(soundAt + step * 90, () => {
              flash(target, 'fx-bump', 500);
              if (g.player === view.you) play('card', { step });
            });
            continue;
          }
          const end = fly(layer, g.resource, from, to, 450 + i * 90);
          const step = mine;
          if (g.player === view.you) mine++;
          later(end, () => {
            flash(target, 'fx-bump', 500);
            if (g.player === view.you) play('card', { step });
          });
          landed = Math.max(landed, end);
          i++;
        }
        if (mine > 1) later((still ? soundAt + mine * 90 : landed) + 120, () => play('cardsDone'));
        break;
      }
      case 'build': {
        const own = e.owner === view.you;
        play(e.kind, { mine: own, vol: own ? 1 : 0.55 });
        if (!still) {
          const sel = e.kind === 'road' ? `[data-edge="${e.edge}"]` : `[data-vertex="${e.vertex}"]`;
          flash(board?.querySelector(sel) ?? null, 'fx-pop', 600);
        }
        break;
      }
      case 'raider':
        if (!still) flash(board?.querySelector('.raider') ?? null, 'fx-hop', 700);
        break;
      case 'yourTurn':
        later(soundAt + 200, () => {
          play('yourTurn');
          showBanner(view.phase === 'setup' ? 'Your turn to place' : 'Your turn');
        });
        break;
      case 'offer':
        play('offer');
        break;
      case 'offerAnswer':
        play('offerAnswer');
        break;
      case 'bank':
        play('bank', { vol: e.player === view.you ? 1 : 0.45 });
        break;
      case 'steal':
        if (e.victim === view.you) play('robbed');
        else play('steal', { vol: e.thief === view.you ? 1 : 0.45 });
        break;
      case 'fortuneBuy':
        play('fortuneBuy', { vol: e.player === view.you ? 1 : 0.45 });
        break;
      case 'fortunePlay':
        play('fortunePlay', { vol: e.player === view.you ? 1 : 0.6 });
        break;
      case 'award':
        later(300, () => {
          play('award', { mine: e.player === view.you });
          showAward({ player: e.player, kind: e.kind, key: Date.now() + Math.random() });
        });
        break;
      case 'tradeDone': {
        play('tradeDone', { vol: e.from === view.you || e.with === view.you ? 1 : 0.5 });
        if (still) break;
        let i = 0;
        const send = (counts: Partial<Record<Resource, number>>, giver: string, taker: string) => {
          for (const [r, n] of Object.entries(counts) as [Resource, number][])
            for (let k = 0; k < n; k++) {
              const from = cardTarget(view, giver, r);
              const to = cardTarget(view, taker, r);
              if (from && to) fly(layer, r, from, to, i++ * 80);
            }
        };
        send(e.give, e.from, e.with);
        send(e.get, e.with, e.from);
        break;
      }
      case 'win':
        play(e.winner === view.you ? 'win' : 'lose');
        break;
      case 'warden': {
        const own = e.player === view.you;
        play(e.kind === 'place' ? 'wardenPlace' : e.kind === 'activate' ? 'wardenActivate' : 'wardenPromote', { mine: own, vol: own ? 1 : 0.55 });
        break;
      }
      case 'rampart': {
        const own = e.player === view.you;
        play('rampart', { mine: own, vol: own ? 1 : 0.55 });
        if (!still) flash(board?.querySelector(`[data-vertex="${e.vertex}"]`) ?? null, 'fx-pop', 600);
        break;
      }
      case 'guildUp':
        play('guildUp', { mine: e.player === view.you, vol: e.player === view.you ? 1 : 0.5 });
        break;
      case 'capital': {
        const own = e.player === view.you;
        later(soundAt + 150, () => play('capital', { mine: own, vol: own ? 1 : 0.6 }));
        if (!still) flash(board?.querySelector(`[data-vertex="${e.vertex}"]`) ?? null, 'fx-pop', 600);
        break;
      }
      case 'raidLands':
        play('raidLands');
        soundAt = Math.max(soundAt, 1200);
        break;
      case 'townLost': {
        const own = e.player === view.you;
        later(soundAt, () => play('townLost', { mine: own, vol: own ? 1 : 0.6 }));
        if (!still) flash(board?.querySelector(`[data-vertex="${e.vertex}"]`) ?? null, 'fx-pop', 600);
        break;
      }
    }
  }
}

/**
 * Watches each new view of the game and plays animations and sounds for what changed:
 * dice, cards flying to players, new pieces, the raider, turns and trades.
 */
export function Effects({ view }: { view: GameView }) {
  const prev = useRef<GameView | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [award, setAward] = useState<Award | null>(null);

  useEffect(() => {
    const events = diffViews(prev.current, view);
    prev.current = view;
    if (events.length && layer.current) run(events, view, layer.current, (text) => setBanner({ text, key: Date.now() }), setAward);
  }, [view]);

  useEffect(() => {
    if (!award) return;
    const t = setTimeout(() => setAward(null), 3200);
    return () => clearTimeout(t);
  }, [award]);

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 1500);
    return () => clearTimeout(t);
  }, [banner]);

  return (
    <div className="fx-layer" ref={layer} aria-hidden>
      {banner && (
        <div className="fx-banner" key={banner.key}>
          {banner.text}
        </div>
      )}
      {award && <AwardPopup key={award.key} view={view} award={award} />}
    </div>
  );
}

/** A short card announcing who took Grand Route or Most Robbers. */
function AwardPopup({ view, award }: { view: GameView; award: Award }) {
  const p = view.players.find((x) => x.id === award.player);
  if (!p) return null;
  const mine = p.id === view.you;
  const title = award.kind === 'route' ? 'Grand Route' : 'Most Robbers';
  const what = award.kind === 'route' ? 'Longest road' : 'Largest army';
  return (
    <div className="award-pop" style={{ '--pc': p.color } as React.CSSProperties} role="status">
      <span className="award-icon">
        <Icon name={award.kind === 'route' ? 'route' : 'shield'} />
      </span>
      <div>
        <b>
          {mine ? 'You take' : `${p.name} takes`} {title}
        </b>
        <small>{what} · +2 points</small>
      </div>
      <Avatar name={p.name} color={p.color} size={34} />
    </div>
  );
}
