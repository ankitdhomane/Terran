import { useState } from 'react';
import { bankCardsFor, tradeRate, type GameView } from '@shared/engine';
import { GOODS, RESOURCES, isGood, type Card, type Player } from '@shared/types';
import { splitCards } from './cards';
import { Avatar } from '@client/components/Avatar';
import { ResCard } from '@client/components/ResCard';
import { RES_NAME } from '@client/lib/resources';
import { asState } from '../state';
import type { Act } from '../types';
import { Icon } from '@client/components/Icon';

export function TradePanel({ v, me, act, close }: { v: GameView; me: Player; act: Act; close: () => void }) {
  // Frontier adds goods to both rows, for the bank and for other players.
  const cards: Card[] = me.frontier ? [...RESOURCES, ...GOODS] : [...RESOURCES];
  const none = () => Object.fromEntries(cards.map((c) => [c, 0])) as Record<Card, number>;
  const [give, setGive] = useState(none);
  const [get, setGet] = useState(none);
  const held = (c: Card) => (isGood(c) ? (me.frontier?.goods[c] ?? 0) : me.hand[c]);
  const bankHas = (c: Card) => (isGood(c) ? (v.frontier?.goodsBank[c] ?? 0) : (v.bank?.[c] ?? 1));
  const others = v.players.filter((p) => p.id !== me.id);
  const [to, setTo] = useState<string[]>(others.map((p) => p.id));
  const s = asState(v);
  const rate = Object.fromEntries(cards.map((c) => [c, tradeRate(s, me.id, c)])) as Record<Card, number>;

  const giveKinds = cards.filter((r) => give[r] > 0);
  const total = (c: Record<Card, number>) => cards.reduce((n, k) => n + c[k], 0);
  // The bank takes full lots at each card's rate, and gives 1 card of your choice per lot.
  const bankGives = bankCardsFor(give, (c) => rate[c]);
  const bankOk = !!bankGives && bankGives === total(get) && !cards.some((r) => get[r] && (give[r] || bankHas(r) < get[r]));
  const tradeBank = () => {
    const g = splitCards(give);
    const w = splitCards(get);
    act({ type: 'bankTradeMany', give: g.res, get: w.res, ...(g.goods && { giveGoods: g.goods }), ...(w.goods && { getGoods: w.goods }) }, reset);
  };
  const offerOk = total(give) > 0 && total(get) > 0 && to.length > 0 && !cards.some((r) => give[r] && get[r]);
  const offer = () => {
    const g = splitCards(give);
    const w = splitCards(get);
    act(
      { type: 'offerTrade', give: g.res, get: w.res, ...(g.goods && { giveGoods: g.goods }), ...(w.goods && { getGoods: w.goods }), to: to.length === others.length ? null : to },
      () => (reset(), close()),
    );
  };
  const reset = () => {
    setGive(none());
    setGet(none());
  };

  return (
    <div className="trade-panel">
      <div className="tp-head">
        <h3>Trade</h3>
        <button className="x" onClick={close} title="Close">
          ✕
        </button>
      </div>
      {/* What you ask for on top, what you hand over at the bottom. */}
      <div className="tp-row">
        <span className="tp-label">You get</span>
        <div className="tp-cards">
          {cards.map((r) => (
            <div key={r} className="tp-cell">
              <ResCard r={r} count={get[r] || undefined} onClick={() => setGet({ ...get, [r]: get[r] + 1 })} title={`Ask for ${RES_NAME[r]}`} />
              <button className="minus" disabled={!get[r]} onClick={() => setGet({ ...get, [r]: get[r] - 1 })}>
                −
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="tp-row">
        <span className="tp-label">You give</span>
        <div className="tp-cards">
          {cards.map((r) => (
            <div key={r} className="tp-cell">
              <ResCard r={r} count={give[r] || undefined} dim={!held(r)} disabled={give[r] >= held(r)} onClick={() => setGive({ ...give, [r]: give[r] + 1 })} title={`Add ${RES_NAME[r]} (you have ${held(r)})`} />
              <button className="minus" disabled={!give[r]} onClick={() => setGive({ ...give, [r]: give[r] - 1 })}>
                −
              </button>
              <small className={`rate ${rate[r] < 4 ? 'port' : ''}`}>{rate[r]}:1</small>
            </div>
          ))}
        </div>
      </div>
      <div className="tp-to">
        <span className="tp-label">Offer to</span>
        {others.map((p) => {
          const on = to.includes(p.id);
          return (
            <button key={p.id} className={`chip ${on ? 'on' : ''}`} style={{ '--pc': p.color } as React.CSSProperties} onClick={() => setTo(on ? to.filter((x) => x !== p.id) : [...to, p.id])}>
              <Avatar name={p.name} color={p.color} size={20} />
              {p.name}
            </button>
          );
        })}
      </div>
      <div className="tp-actions">
        <button
          className="primary grow"
          disabled={!offerOk}
          onClick={offer}
        >
          <Icon name="handshake" small /> Offer to {to.length === others.length ? 'everyone' : `${to.length} player${to.length === 1 ? '' : 's'}`}
        </button>
        <button
          className="bank-btn grow"
          disabled={!bankOk}
          title="Give the bank full sets at your rates and take 1 card for each set"
          onClick={tradeBank}
        >
          <Icon name="bank" small /> Trade with bank{giveKinds.length === 1 ? ` (${rate[giveKinds[0]]}:1)` : ''}
        </button>
      </div>
    </div>
  );
}
