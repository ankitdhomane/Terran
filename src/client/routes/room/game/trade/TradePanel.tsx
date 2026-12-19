import { useState } from 'react';
import { bankRate, type GameView } from '@shared/engine';
import { RESOURCES, countTotal, emptyCounts, type Player, type Resource } from '@shared/types';
import { Avatar } from '@client/components/Avatar';
import { ResCard } from '@client/components/ResCard';
import { RES_NAME } from '@client/lib/resources';
import { asState } from '../state';
import type { Act } from '../types';
import { Icon } from '@client/components/Icon';

export function TradePanel({ v, me, act, close }: { v: GameView; me: Player; act: Act; close: () => void }) {
  const [give, setGive] = useState(emptyCounts());
  const [get, setGet] = useState(emptyCounts());
  const others = v.players.filter((p) => p.id !== me.id);
  const [to, setTo] = useState<string[]>(others.map((p) => p.id));
  const s = asState(v);
  const rate = Object.fromEntries(RESOURCES.map((r) => [r, bankRate(s, me.id, r)])) as Record<Resource, number>;

  // A bank trade is "rate x one resource" for "1 x another".
  const giveKinds = RESOURCES.filter((r) => give[r] > 0);
  const getKinds = RESOURCES.filter((r) => get[r] > 0);
  const bankOk =
    giveKinds.length === 1 &&
    getKinds.length === 1 &&
    giveKinds[0] !== getKinds[0] &&
    give[giveKinds[0]] === rate[giveKinds[0]] &&
    get[getKinds[0]] === 1 &&
    (!v.bank || v.bank[getKinds[0]] >= 1);
  const offerOk = countTotal(give) > 0 && countTotal(get) > 0 && to.length > 0 && !RESOURCES.some((r) => give[r] && get[r]);
  const reset = () => {
    setGive(emptyCounts());
    setGet(emptyCounts());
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
          {RESOURCES.map((r) => (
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
          {RESOURCES.map((r) => (
            <div key={r} className="tp-cell">
              <ResCard r={r} count={give[r] || undefined} dim={!me.hand[r]} disabled={give[r] >= me.hand[r]} onClick={() => setGive({ ...give, [r]: give[r] + 1 })} title={`Add ${RES_NAME[r]} (you have ${me.hand[r]})`} />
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
          onClick={() => act({ type: 'offerTrade', give, get, to: to.length === others.length ? null : to }, () => (reset(), close()))}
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
