import { useState } from 'react';
import type { GameView } from '@shared/engine';
import { RESOURCES, type Player } from '@shared/types';
import { Avatar } from '@client/components/Avatar';
import type { Act } from '../types';
import { CounterEditor } from './CounterEditor';
import { OfferRow } from './OfferRow';

export function TradeOffer({ v, me, act }: { v: GameView; me: Player; act: Act }) {
  const t = v.trade!;
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const mine = t.from === me.id;
  const from = v.players.find((p) => p.id === t.from)!;
  const forMe = !t.to || t.to.includes(me.id);
  if (!mine && !forMe) return null;
  const myResponse = t.responses[me.id];
  const canGive = RESOURCES.every((r) => me.hand[r] >= t.get[r]);
  const targets = v.players.filter((p) => p.id !== t.from && (!t.to || t.to.includes(p.id)));

  return (
    <div className={`trade-offer ${open ? '' : 'closed'}`}>
      <button className="offer-head" onClick={() => setOpen(!open)}>
        <Avatar name={from.name} color={from.color} size={30} />
        <b>{mine ? 'Your trade offer' : `${from.name} offers a trade`}</b>
        <span className="chev">{open ? '⌃' : '⌄'}</span>
      </button>
      {open && mine && (
        <div className="offer-list">
          {targets.map((p) => {
            const r = t.responses[p.id];
            const c = r === 'counter' ? t.counters?.[p.id] : null;
            const terms = c ?? t;
            return (
              <div key={p.id} className={`offer-box ${r ?? 'wait'}`}>
                <div className="offer-box-head">
                  <Avatar name={p.name} color={p.color} size={22} />
                  <b>{p.name}</b>
                  <span className="resp-label">{r === 'accept' ? 'accepts' : r === 'reject' ? 'declines' : r === 'counter' ? 'counter-offer' : 'thinking…'}</span>
                </div>
                {(r === 'accept' || r === 'counter') && (
                  <div className="offer-box-body">
                    <div>
                      <OfferRow who={p} dir="in" counts={terms.get} />
                      <OfferRow who={me} dir="out" counts={terms.give} />
                    </div>
                    <button className="sq ok" title={`Trade with ${p.name}`} onClick={() => act({ type: 'confirmTrade', with: p.id })}>
                      ✓
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <div className="offer-buttons">
            <button className="sq no wide" onClick={() => act({ type: 'cancelTrade' })}>
              ✕ Cancel offer
            </button>
          </div>
        </div>
      )}
      {open && !mine && !editing && (
        <div className="offer-main">
          <div>
            <OfferRow who={from} dir="in" counts={t.give} />
            <OfferRow who={me} dir="out" counts={t.get} />
          </div>
          <div className="offer-buttons">
            <button className="sq" title="Make a counter-offer" onClick={() => setEditing(true)} disabled={v.phase !== 'main'}>
              ✎
            </button>
            <button className={`sq no ${myResponse === 'reject' ? 'picked' : ''}`} title="Decline" onClick={() => act({ type: 'respondTrade', response: 'reject' })}>
              ✕
            </button>
            <button className={`sq ok ${myResponse === 'accept' ? 'picked' : ''}`} title="Accept" disabled={!canGive} onClick={() => act({ type: 'respondTrade', response: 'accept' })}>
              ✓
            </button>
          </div>
          {myResponse && <small className="muted">{myResponse === 'accept' ? 'You accepted. Waiting for ' + from.name + '.' : myResponse === 'counter' ? 'Counter-offer sent.' : 'You declined.'}</small>}
          {!canGive && !myResponse && <small className="muted">You don't have the cards they want. Try a counter-offer.</small>}
        </div>
      )}
      {open && !mine && editing && (
        <CounterEditor
          me={me}
          base={t}
          onCancel={() => setEditing(false)}
          onSend={(give, get) => act({ type: 'counterTrade', give, get }, () => setEditing(false))}
        />
      )}
    </div>
  );
}
