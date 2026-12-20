import { useState } from 'react';
import type { GameView } from '@shared/engine';
import { GOOD_NAMES, publicPoints, wardensOf } from '@shared/frontier';
import { CARD_GUILD, CARD_NAMES, CARD_TEXT, cardBlocker } from '@shared/guildCards';
import { GOODS, RESOURCES, type Card, type CardParams, type Good, type GuildCardId, type Resource } from '@shared/types';
import { Modal } from '@client/components/Modal';
import { ResourceChoice } from '@client/components/ResourceChoice';
import { ResIcon } from '@client/components/ResIcon';
import { GUILD_COLOR, RES_NAME } from '@client/lib/resources';
import { asState } from '../state';
import type { Act } from '../types';
import { BOARD_NEEDS, DIALOG_NEEDS, type CardAim } from './cardPlay';
import { GuildIcon } from './GuildIcon';

/**
 * Shows a Guild card and asks for any choice it needs. Cards that point at the board hand over
 * to the board (`aim`); the rest are played straight from here.
 */
export function GuildCardModal(p: { v: GameView; card: GuildCardId; act: Act; aim: (a: CardAim) => void; close: () => void }) {
  const { v, card, act } = p;
  const s = asState(v);
  const me = v.you;
  const why = cardBlocker(s, me, card);
  const need = DIALOG_NEEDS[card];
  const board = BOARD_NEEDS[card];
  const [params, setParams] = useState<CardParams>(card === 'foresight' ? { dice: [3, 4] } : {});
  const set = (patch: CardParams) => setParams({ ...params, ...patch });

  const others = v.players.filter((x) => x.id !== me);
  const victims =
    need === 'richerVictim'
      ? others.filter((x) => publicPoints(s, x.id) > publicPoints(s, me) && v.handCounts[x.id] > 0)
      : need === 'cardVictim'
        ? others.filter((x) => v.guildCardCounts[x.id] > 0)
        : need === 'wardenVictim'
          ? others.filter((x) => wardensOf(s, x.id).length > 0)
          : [];
  const ready =
    !need ||
    (need === 'dice' && !!params.dice) ||
    (need === 'resource' && !!params.resource) ||
    (need === 'good' && !!params.good) ||
    (need === 'pick' && !!params.pick) ||
    (need.endsWith('Victim') && !!params.victim);

  const go = () => {
    if (board) {
      p.aim({ card, params, step: board });
      p.close();
    } else act({ type: 'playGuildCard', card, ...params }, p.close);
  };

  return (
    <Modal title={CARD_NAMES[card]} close={p.close}>
      <div className="fortune-confirm guild-confirm" style={{ '--rc': GUILD_COLOR[CARD_GUILD[card]] } as React.CSSProperties}>
        <span className="f-icon big guild-big">
          <GuildIcon guild={CARD_GUILD[card]} />
        </span>
        <p>{CARD_TEXT[card]}</p>
      </div>
      {why ? (
        <p className="muted">{why}.</p>
      ) : (
        <>
          {need === 'dice' && <DicePick dice={params.dice!} set={(dice) => set({ dice })} />}
          {need === 'resource' && (
            <>
              <p className="muted">{card === 'demand' ? 'Name the resource to take.' : 'Pick the resource you give each opponent.'}</p>
              <ResourceChoice selected={params.resource ? [params.resource] : []} onPick={(resource: Resource) => set({ resource })} />
            </>
          )}
          {need === 'good' && <GoodPick value={params.good} set={(good) => set({ good })} />}
          {need === 'pick' && (
            <>
              <p className="muted">Pick the card you will trade 2 for 1.</p>
              <CardPick value={params.pick} set={(pick) => set({ pick })} />
            </>
          )}
          {need?.endsWith('Victim') && (
            <div className="victims">
              {victims.map((x) => (
                <button key={x.id} className={params.victim === x.id ? 'picked' : ''} onClick={() => set({ victim: x.id })} style={{ '--pc': x.color } as React.CSSProperties}>
                  <span className="dot" /> {x.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div className="row modal-actions">
        <button onClick={p.close}>Cancel</button>
        <button className="primary" disabled={!!why || !ready} onClick={go}>
          {board ? 'Choose on the board' : `Play ${CARD_NAMES[card]}`}
        </button>
      </div>
    </Modal>
  );
}

function DicePick({ dice, set }: { dice: [number, number]; set: (d: [number, number]) => void }) {
  const row = (i: 0 | 1, label: string) => (
    <div className="dice-pick">
      <span>{label}</span>
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <button key={n} className={`${dice[i] === n ? 'picked' : ''} ${i === 1 ? 'red' : ''}`} onClick={() => set(i === 0 ? [n, dice[1]] : [dice[0], n])}>
          {n}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <p className="muted">
        Total <b>{dice[0] + dice[1]}</b>. The red die also decides who draws Guild cards.
      </p>
      {row(0, 'White')}
      {row(1, 'Red')}
    </>
  );
}

function GoodPick({ value, set }: { value?: Good; set: (g: Good) => void }) {
  return (
    <div className="res-choice">
      {GOODS.map((g) => (
        <button key={g} className={value === g ? 'picked' : ''} onClick={() => set(g)}>
          <span className="res-icon">
            <ResIcon r={g} />
          </span>
          {GOOD_NAMES[g]}
        </button>
      ))}
    </div>
  );
}

function CardPick({ value, set }: { value?: Card; set: (c: Card) => void }) {
  return (
    <div className="res-choice wrap">
      {[...RESOURCES, ...GOODS].map((c) => (
        <button key={c} className={value === c ? 'picked' : ''} onClick={() => set(c)}>
          <span className="res-icon">
            <ResIcon r={c} />
          </span>
          {RES_NAME[c]}
        </button>
      ))}
    </div>
  );
}
