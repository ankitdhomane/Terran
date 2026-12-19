import { useState } from 'react';
import { bankRate, type GameView } from '@shared/engine';
import { goodRate } from '@shared/frontier';
import { GOODS, RESOURCES, countTotal, emptyCounts, isGood, type Card, type Player, type Resource } from '@shared/types';
import { Avatar } from '@client/components/Avatar';
import { ResCard } from '@client/components/ResCard';
import { RES_NAME } from '@client/lib/resources';
import { asState } from '../state';
import type { Act } from '../types';
import { Icon } from '@client/components/Icon';

export function TradePanel({ v, me, act, close }: { v: GameView; me: Player; act: Act; close: () => void }) {
  // Frontier adds goods to both rows. Goods can go to the bank; player offers stay resources only for now.
  const cards: Card[] = me.frontier ? [...RESOURCES, ...GOODS] : [...RESOURCES];
  const none = () => Object.fromEntries(cards.map((c) => [c, 0])) as Record<Card, number>;
  const [give, setGive] = useState(none);
  const [get, setGet] = useState(none);
  const held = (c: Card) => (isGood(c) ? (me.frontier?.goods[c] ?? 0) : me.hand[c]);
  const bankHas = (c: Card) => (isGood(c) ? (v.frontier?.goodsBank[c] ?? 0) : (v.bank?.[c] ?? 1));
  const others = v.players.filter((p) => p.id !== me.id);
  const [to, setTo] = useState<string[]>(others.map((p) => p.id));
  const s = asState(v);
  const rate = Object.fromEntries(cards.map((c) => [c, isGood(c) ? goodRate(s, me.id) : bankRate(s, me.id, c as Resource)])) as Record<Card, number>;

  // A bank trade is "rate x one resource" for "1 x another".
  const giveKinds = cards.filter((r) => give[r] > 0);
  const getKinds = cards.filter((r) => get[r] > 0);
  const bankOk =
    giveKinds.length === 1 &&
    getKinds.length === 1 &&
    giveKinds[0] !== getKinds[0] &&
    give[giveKinds[0]] === rate[giveKinds[0]] &&
    get[getKinds[0]] === 1 &&
    bankHas(getKinds[0]) >= 1;
  const hasGoods = GOODS.some((g) => give[g] || get[g]);
  const resOnly = (c: Record<Card, number>) => {
    const out = emptyCounts();
    for (const r of RESOURCES) out[r] = c[r];
    return out;
  };
  const offerOk = !hasGoods && countTotal(resOnly(give)) > 0 && countTotal(resOnly(get)) > 0 && to.length > 0 && !RESOURCES.some((r) => give[r] && get[r]);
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
          title={hasGoods ? 'Goods can only be traded with the bank for now' : undefined}
          onClick={() => act({ type: 'offerTrade', give: resOnly(give), get: resOnly(get), to: to.length === others.length ? null : to }, () => (reset(), close()))}
        >
          <Icon name="handshake" small /> Offer to {to.length === others.length ? 'everyone' : `${to.length} player${to.length === 1 ? '' : 's'}`}
        </button>
        <button
          className="bank-btn grow"
          disabled={!bankOk}
          title="Give the bank its rate of one resource for 1 of another"
          onClick={() => act({ type: 'bankTrade', give: giveKinds[0], get: getKinds[0] }, reset)}
        >
          <Icon name="bank" small /> Trade with bank{giveKinds.length === 1 ? ` (${rate[giveKinds[0]]}:1)` : ''}
        </button>
      </div>
    </div>
  );
}
