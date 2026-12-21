import { useMemo, useState } from 'react';
import type { GameView } from '@shared/engine';
import type { Player, TradeOffer as Offer, TradeTerms } from '@shared/types';
import { Avatar } from '@client/components/Avatar';
import type { Act } from '../types';
import { CounterEditor } from './CounterEditor';
import { OfferRow } from './OfferRow';
import { heldOf, joinCards, splitCards, tradeCards } from './cards';

const giveOf = (t: TradeTerms) => joinCards(t.give, t.giveGoods);
const getOf = (t: TradeTerms) => joinCards(t.get, t.getGoods);

/** Every open offer you made or can answer, newest at the bottom. */
export function TradeOffers({ v, me, act, serverNow }: { v: GameView; me: Player; act: Act; serverNow: number }) {
  const shown = v.trades.filter((t) => t.from === me.id || !t.to || t.to.includes(me.id));
  if (!shown.length) return null;
  return (
    <div className="trade-offers">
      {/* Keyed by offer, so a new offer never inherits another one's open or editing state. */}
      {shown.map((t) => (
        <TradeOffer key={t.id} t={t} v={v} me={me} act={act} serverNow={serverNow} />
      ))}
    </div>
  );
}

/** A thin bar that runs out when unanswered players count as declining. */
function AnswerClock({ expiresAt, serverNow }: { expiresAt: number; serverNow: number }) {
  // Turn the server's deadline into local time once, so later updates don't restart the bar.
  const ms = useMemo(() => Math.max(0, expiresAt - serverNow), [expiresAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ms) return null;
  return (
    <div className="answer-clock" title="Players who don't answer in time decline">
      <span style={{ animationDuration: `${ms}ms` }} />
    </div>
  );
}

function TradeOffer({ t, v, me, act, serverNow }: { t: Offer; v: GameView; me: Player; act: Act; serverNow: number }) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const mine = t.from === me.id;
  const from = v.players.find((p) => p.id === t.from)!;
  const forMe = !t.to || t.to.includes(me.id);
  if (!mine && !forMe) return null;
  const myResponse = t.responses[me.id];
  const canGive = tradeCards(true).every((r) => heldOf(me, r) >= getOf(t)[r]);
  const targets = v.players.filter((p) => p.id !== t.from && (!t.to || t.to.includes(p.id)));

  return (
    <div className={`trade-offer ${open ? '' : 'closed'}`}>
      <button className="offer-head" onClick={() => setOpen(!open)}>
        <Avatar name={from.name} color={from.color} size={30} />
        <b>{mine ? 'Your trade offer' : `${from.name} offers a trade`}</b>
        <span className="chev">{open ? '⌃' : '⌄'}</span>
      </button>
      {targetsWaiting(t, v) && <AnswerClock expiresAt={t.expiresAt} serverNow={serverNow} />}
      {!open && mine && (
        <button className="sq no wide" onClick={() => act({ type: 'cancelTrade', trade: t.id })}>
          ✕ Cancel offer
        </button>
      )}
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
                      <OfferRow who={p} dir="in" counts={getOf(terms)} />
                      <OfferRow who={me} dir="out" counts={giveOf(terms)} />
                    </div>
                    <button className="sq ok" title={`Trade with ${p.name}`} onClick={() => act({ type: 'confirmTrade', trade: t.id, with: p.id })}>
                      ✓
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <div className="offer-buttons">
            <button className="sq no wide" onClick={() => act({ type: 'cancelTrade', trade: t.id })}>
              ✕ Cancel offer
            </button>
          </div>
        </div>
      )}
      {open && !mine && !editing && (
        <div className="offer-main">
          <div>
            <OfferRow who={from} dir="in" counts={giveOf(t)} />
            <OfferRow who={me} dir="out" counts={getOf(t)} />
          </div>
          <div className="offer-buttons">
            <button className="sq" title="Make a counter-offer" onClick={() => setEditing(true)} disabled={v.phase !== 'main'}>
              ✎
            </button>
            <button className={`sq no ${myResponse === 'reject' ? 'picked' : ''}`} title="Decline" onClick={() => act({ type: 'respondTrade', trade: t.id, response: 'reject' })}>
              ✕
            </button>
            <button className={`sq ok ${myResponse === 'accept' ? 'picked' : ''}`} title="Accept" disabled={!canGive} onClick={() => act({ type: 'respondTrade', trade: t.id, response: 'accept' })}>
              ✓
            </button>
          </div>
          {myResponse && (
            <small className="muted">
              {myResponse === 'accept'
                ? `You accepted. Waiting for ${from.name}. You can still decline.`
                : myResponse === 'counter'
                  ? 'Counter-offer sent.'
                  : 'You declined. You can still accept while the offer is open.'}
            </small>
          )}
          {!canGive && !myResponse && <small className="muted">You don't have the cards they want. Try a counter-offer.</small>}
        </div>
      )}
      {open && !mine && editing && (
        <CounterEditor
          me={me}
          base={{ give: giveOf(t), get: getOf(t) }}
          onCancel={() => setEditing(false)}
          onSend={(give, get) => {
            const g = splitCards(give);
            const w = splitCards(get);
            act({ type: 'counterTrade', trade: t.id, give: g.res, get: w.res, ...(g.goods && { giveGoods: g.goods }), ...(w.goods && { getGoods: w.goods }) }, () => setEditing(false));
          }}
        />
      )}
    </div>
  );
}

/** Someone the offer went to hasn't answered yet. */
function targetsWaiting(t: Offer, v: GameView): boolean {
  return v.players.some((p) => p.id !== t.from && (!t.to || t.to.includes(p.id)) && !t.responses[p.id]);
}
