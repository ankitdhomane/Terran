import { describe, expect, it } from 'vitest';
import { applyAction, autoAct, createGame, legalRoadSpots, publicPoints, tradeRate, viewFor } from './engine';
import { wardenSpots } from './frontier';
import { CARD_GUILD, cardBlocker, drawsOn, openRoads, surveyorTiles, traderTiles } from './guildCards';
import { DEFAULT_SETTINGS, GUILDS, RESOURCES, type Action, type GameState, type GuildCardId } from './types';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));

function ready(n = 3, seed = 7): GameState {
  let s = createGame(people(n), { ...DEFAULT_SETTINGS, mode: 'frontier', pointsToWin: 13 }, seed);
  while (s.phase === 'setup') s = autoAct(s, 1000);
  return s;
}

const cur = (s: GameState) => s.players[s.current];
const other = (s: GameState, k = 1) => s.players[(s.current + k) % s.players.length];
const toMain = (s: GameState) => {
  s.phase = 'main';
  s.hasRolled = true;
  return s;
};
/** Gives a player a card, taking it out of its deck so the card count stays right. */
function give(s: GameState, id: string, card: GuildCardId) {
  const deck = s.frontier!.decks![CARD_GUILD[card]];
  deck.splice(deck.indexOf(card), 1);
  s.players.find((p) => p.id === id)!.frontier!.cards!.push(card);
}
const play = (s: GameState, card: GuildCardId, params: Omit<Extract<Action, { type: 'playGuildCard' }>, 'type' | 'card'> = {}) =>
  applyAction(s, cur(s).id, { type: 'playGuildCard', card, ...params });

function cardTotal(s: GameState) {
  return GUILDS.reduce((n, g) => n + s.frontier!.decks![g].length, 0) + s.players.reduce((n, p) => n + p.frontier!.cards!.length + p.frontier!.pointCards!.length, 0);
}

describe('guild decks and drawing', () => {
  it('starts with three shuffled decks of 18 and empty hands', () => {
    const s = ready();
    for (const g of GUILDS) expect(s.frontier!.decks![g]).toHaveLength(18);
    for (const p of s.players) expect(p.frontier!.cards).toEqual([]);
  });

  it('follows the level to red die table', () => {
    expect(drawsOn(0, 1)).toBe(false);
    expect(drawsOn(1, 2)).toBe(true);
    expect(drawsOn(1, 3)).toBe(false);
    expect(drawsOn(3, 4)).toBe(true);
    expect(drawsOn(5, 6)).toBe(true);
    expect(drawsOn(4, 6)).toBe(false);
  });

  it('draws on a guild omen in seat order, and scores point cards at once', () => {
    const s = ready(3, 11);
    for (const p of s.players) p.frontier!.guilds.learning = 5;
    // Stack the deck: Library on top, then two ordinary cards.
    s.frontier!.decks!.learning.push('harvest', 'remedy', 'library');
    let t = s;
    for (let tries = 0; tries < 400; tries++) {
      const n = applyAction(structuredClone(s), cur(s).id, { type: 'rollDice' }, 1000 + tries);
      if (n.frontier!.omen === 'learning') {
        t = n;
        break;
      }
      s.rng = n.rng;
    }
    expect(t.frontier!.omen).toBe('learning');
    const [first, second, third] = [cur(t), other(t, 1), other(t, 2)];
    expect(first.frontier!.pointCards).toEqual(['library']);
    expect(second.frontier!.cards).toContain('remedy');
    expect(third.frontier!.cards).toContain('harvest');
    expect(publicPoints(t, first.id)).toBe(4);
  });

  it('makes an off-turn 5th card a discard, settled by the next roll if left', () => {
    const s = toMain(ready());
    const o = other(s);
    for (const c of ['harvest', 'remedy', 'forge', 'muster'] as GuildCardId[]) give(s, o.id, c);
    give(s, o.id, 'mason');
    s.frontier!.pendingCardDiscard = [o.id];
    let t = applyAction(s, o.id, { type: 'discardGuildCard', card: 'mason' });
    expect(t.players.find((p) => p.id === o.id)!.frontier!.cards).toHaveLength(4);
    expect(t.frontier!.pendingCardDiscard).toEqual([]);
    expect(() => applyAction(t, o.id, { type: 'discardGuildCard', card: 'harvest' })).toThrow(/keep/);
    expect(cardTotal(t)).toBe(54);
  });

  it('will not end a turn holding 5 cards', () => {
    const s = toMain(ready());
    for (const c of ['harvest', 'remedy', 'forge', 'muster', 'demand'] as GuildCardId[]) give(s, cur(s).id, c);
    expect(() => applyAction(s, cur(s).id, { type: 'endTurn' })).toThrow(/Discard down/);
    const t = applyAction(s, cur(s).id, { type: 'discardGuildCard', card: 'demand' });
    expect(() => applyAction(t, cur(t).id, { type: 'endTurn' })).not.toThrow();
    // The timer discards for you.
    expect(autoAct(s, 5000).current).not.toBe(s.current);
  });

  it('hides other players\u2019 cards and the decks', () => {
    const s = toMain(ready());
    give(s, other(s).id, 'muster');
    const v = viewFor(s, cur(s).id);
    expect(v.players.find((p) => p.id === other(s).id)!.frontier!.cards).toEqual([]);
    expect(v.guildCardCounts[other(s).id]).toBe(1);
    expect(v.frontier!.decks).toBeUndefined();
    expect(v.deckCounts!.order).toBe(17);
  });
});

describe('playing guild cards', () => {
  it('refuses cards before the roll except Foresight, and Foresight after it', () => {
    const s = ready();
    give(s, cur(s).id, 'harvest');
    give(s, cur(s).id, 'foresight');
    expect(() => play(s, 'harvest')).toThrow(/Roll first/);
    const t = play(s, 'foresight', { dice: [3, 5] });
    expect(t.dice).toEqual([3, 5]);
    expect(t.hasRolled).toBe(true);
    const m = toMain(ready());
    give(m, cur(m).id, 'foresight');
    expect(() => play(m, 'foresight', { dice: [1, 1] })).toThrow(/before you roll/);
  });

  it('refuses cards on another player\u2019s turn and point cards', () => {
    const s = toMain(ready());
    give(s, other(s).id, 'harvest');
    expect(() => applyAction(s, other(s).id, { type: 'playGuildCard', card: 'harvest' })).toThrow();
    cur(s).frontier!.cards!.push('library');
    expect(() => play(s, 'library')).toThrow(/score by themselves/);
  });

  it('Scaffolding takes 1 good off the next guild level, once', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'scaffolding');
    me.frontier!.goods.charts = 0;
    let t = play(s, 'scaffolding');
    t = applyAction(t, me.id, { type: 'buyGuildLevel', guild: 'learning' }); // level 1 costs 1, now 0
    expect(t.players.find((p) => p.id === me.id)!.frontier!.guilds.learning).toBe(1);
    expect(() => applyAction(t, me.id, { type: 'buyGuildLevel', guild: 'learning' })).toThrow(/You need 2/);
  });

  it('Mason builds a free rampart under a town', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'mason');
    const town = Number(Object.entries(s.buildings).find(([, b]) => b.owner === me.id && b.kind === 'town')![0]);
    const t = play(s, 'mason', { vertex: town });
    expect(t.frontier!.ramparts[town]).toBe(me.id);
  });

  it('Surveyor swaps two different numbers, never a 2, 6, 8 or 12', () => {
    const s = toMain(ready());
    give(s, cur(s).id, 'surveyor');
    const six = s.board.tiles.find((t) => t.number === 6)!.id;
    const ok = surveyorTiles(s);
    const a = ok[0];
    const b = ok.find((t) => s.board.tiles[t].number !== s.board.tiles[a].number)!;
    const same = ok.find((t) => t !== a && s.board.tiles[t].number === s.board.tiles[a].number)!;
    expect(() => play(s, 'surveyor', { tiles: [six, a] })).toThrow(/not 2, 6, 8 or 12/);
    expect(() => play(s, 'surveyor', { tiles: [a, same] })).toThrow(/different numbers/);
    const t = play(s, 'surveyor', { tiles: [a, b] });
    expect(t.board.tiles[a].number).toBe(s.board.tiles[b].number);
    expect(t.board.tiles[b].number).toBe(s.board.tiles[a].number);
  });

  it('Harvest and Deep Shaft pay 2 per field or mountain touched', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'harvest');
    const fields = new Set(
      Object.entries(s.buildings)
        .filter(([, b]) => b.owner === me.id)
        .flatMap(([v]) => s.board.vertices[+v].tiles)
        .filter((t) => s.board.tiles[t].terrain === 'field'),
    ).size;
    if (!fields) return; // this seed's opening touched no fields
    const t = play(s, 'harvest');
    expect(t.players.find((p) => p.id === me.id)!.hand.grain).toBe(me.hand.grain + 2 * fields);
  });

  it('Remedy upgrades a village for 2 ore and 1 grain', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'remedy');
    const village = Number(Object.entries(s.buildings).find(([, b]) => b.owner === me.id && b.kind === 'village')![0]);
    me.hand = { timber: 0, clay: 0, wool: 0, grain: 1, ore: 1 };
    expect(() => play(s, 'remedy', { vertex: village })).toThrow();
    expect(s.players.find((p) => p.id === me.id)!.frontier!.cards).toContain('remedy');
    me.hand.ore = 2;
    const t = play(s, 'remedy', { vertex: village });
    expect(t.buildings[village].kind).toBe('town');
    expect(t.players.find((p) => p.id === me.id)!.hand).toEqual({ timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 });
  });

  it('Pathfinders gives 2 free roads', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'pathfinders');
    let t = play(s, 'pathfinders');
    expect(t.phase).toBe('roadBuilding');
    t = applyAction(t, me.id, { type: 'buildRoad', edge: legalRoadSpots(t, me.id)[0] });
    t = applyAction(t, me.id, { type: 'buildRoad', edge: legalRoadSpots(t, me.id)[0] });
    expect(t.phase).toBe('main');
    expect(t.players.find((p) => p.id === me.id)!.roadsLeft).toBe(me.roadsLeft - 2);
  });

  it('Forge and Muster promote and activate wardens for free', () => {
    const s = toMain(ready());
    const me = cur(s);
    const [a, b] = wardenSpots(s, me.id);
    s.frontier!.wardens[a] = { owner: me.id, rank: 1, active: false, activatedTurn: -1, promotedTurn: -1 };
    s.frontier!.wardens[b] = { owner: me.id, rank: 1, active: false, activatedTurn: -1, promotedTurn: -1 };
    give(s, me.id, 'forge');
    give(s, me.id, 'muster');
    me.hand = { timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 };
    let t = play(s, 'forge', { vertices: [a, b] });
    expect(t.frontier!.wardens[a].rank).toBe(2);
    expect(t.frontier!.wardens[b].rank).toBe(2);
    t = play(t, 'muster');
    expect(t.frontier!.wardens[a].active && t.frontier!.wardens[b].active).toBe(true);
  });

  it('Demand and Scarcity collect from every opponent', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'demand');
    give(s, me.id, 'scarcity');
    for (const p of s.players) if (p.id !== me.id) (p.hand.wool = 3), (p.frontier!.goods.coin = 1);
    s.bank.wool -= 3 * (s.players.length - 1);
    s.frontier!.goodsBank.coin -= s.players.length - 1;
    let t = play(s, 'demand', { resource: 'wool' });
    t = play(t, 'scarcity', { good: 'coin' });
    const n = s.players.length - 1;
    expect(t.players.find((p) => p.id === me.id)!.hand.wool).toBe(me.hand.wool + 2 * n);
    expect(t.players.find((p) => p.id === me.id)!.frontier!.goods.coin).toBe(me.frontier!.goods.coin + n);
  });

  it('Exchange: each opponent picks the good they give, and gets a resource back', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'exchange');
    me.hand = { timber: 0, clay: 0, wool: 5, grain: 0, ore: 0 };
    for (const p of s.players) p.frontier!.goods = { charts: 0, cloth: 0, coin: 0 };
    const o = other(s);
    o.frontier!.goods = { charts: 0, cloth: 2, coin: 1 };
    let t = play(s, 'exchange', { resource: 'wool' });
    expect(t.phase).toBe('cardChoice');
    expect(t.frontier!.cardChoice).toMatchObject({ kind: 'exchange', queue: [o.id] });
    expect(() => applyAction(t, me.id, { type: 'answerCard', cards: ['coin'] })).toThrow(/not your choice/);
    expect(() => applyAction(t, o.id, { type: 'answerCard', cards: ['timber'] })).toThrow(/good/);
    // They pick coin even though they hold more cloth.
    t = applyAction(t, o.id, { type: 'answerCard', cards: ['coin'] });
    expect(t.phase).toBe('main');
    expect(t.frontier!.cardChoice).toBeNull();
    expect(t.players.find((p) => p.id === me.id)!.frontier!.goods.coin).toBe(1);
    expect(t.players.find((p) => p.id === o.id)!.hand.wool).toBe(o.hand.wool + 1);
  });

  it('Broker only targets a player with more points, who shows their cards', () => {
    const s = toMain(ready());
    const me = cur(s);
    const o = other(s);
    give(s, me.id, 'broker');
    o.frontier!.shields = 3;
    o.hand.ore += 2;
    s.bank.ore -= 2;
    let t = play(s, 'broker', { victim: o.id });
    expect(t.phase).toBe('cardPick');
    expect(viewFor(t, me.id).players.find((p) => p.id === o.id)!.hand.ore).toBe(o.hand.ore);
    expect(viewFor(t, other(s, 2).id).players.find((p) => p.id === o.id)!.hand.ore).toBe(0);
    t = applyAction(t, me.id, { type: 'pickCards', take: ['ore', 'ore'] });
    expect(t.phase).toBe('main');
    expect(t.players.find((p) => p.id === me.id)!.hand.ore).toBe(me.hand.ore + 2);
    const u = toMain(ready());
    give(u, cur(u).id, 'broker');
    other(u).hand.ore = 3;
    expect(() => play(u, 'broker', { victim: other(u).id })).toThrow();
  });

  it('Caravan and the Trader make bank trades 2 for 1, and the Trader is worth a point', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'caravan');
    give(s, me.id, 'trader');
    for (const v of s.board.vertices) v.harbor = null;
    me.hand = { timber: 2, clay: 0, wool: 0, grain: 0, ore: 0 };
    s.bank.timber -= 2;
    let t = play(s, 'caravan', { pick: 'timber' });
    t = applyAction(t, me.id, { type: 'bankTrade', give: 'timber', get: 'ore' });
    expect(t.players.find((p) => p.id === me.id)!.hand.ore).toBe(1);
    const before = publicPoints(t, me.id);
    t = play(t, 'trader', { tile: traderTiles(t, me.id)[0] });
    expect(publicPoints(t, me.id)).toBe(before + 1);
    expect(t.frontier!.trader!.owner).toBe(me.id);
  });

  it('Magistrate is refused while the Robber waits, then takes a card from each player on the tile', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'magistrate');
    const o = other(s);
    const tile = s.board.tiles.find((t) => t.vertices.some((v) => s.buildings[v]?.owner === o.id) && !t.vertices.some((v) => s.buildings[v]?.owner === me.id) && t.id !== s.raiderTile)!.id;
    expect(() => play(s, 'magistrate', { tile })).toThrow(/waits/);
    s.frontier!.raids = 1;
    o.hand.grain += 1;
    s.bank.grain--;
    const t = play(s, 'magistrate', { tile });
    expect(t.raiderTile).toBe(tile);
    const count = (x: GameState, id: string) => RESOURCES.reduce((n, r) => n + x.players.find((p) => p.id === id)!.hand[r], 0);
    expect(count(t, me.id)).toBe(count(s, me.id) + 1);
  });

  it('Defector: the victim picks the warden, then you may place one of that rank', () => {
    const s = toMain(ready());
    const me = cur(s);
    const o = other(s);
    const [a, b] = wardenSpots(s, o.id);
    s.frontier!.wardens[a] = { owner: o.id, rank: 3, active: true, activatedTurn: 0, promotedTurn: 0 };
    s.frontier!.wardens[b] = { owner: o.id, rank: 1, active: false, activatedTurn: -1, promotedTurn: -1 };
    give(s, me.id, 'defector');
    let t = play(s, 'defector', { victim: o.id });
    expect(t.frontier!.cardChoice).toMatchObject({ kind: 'defector', queue: [o.id] });
    expect(() => applyAction(t, o.id, { type: 'answerCard', vertex: wardenSpots(s, me.id)[0] })).toThrow(/your wardens/);
    t = applyAction(t, o.id, { type: 'answerCard', vertex: b });
    expect(t.frontier!.wardens[b]).toBeUndefined();
    expect(t.frontier!.wardens[a]).toBeDefined();
    expect(t.frontier!.cardChoice).toMatchObject({ kind: 'defectorPlace', queue: [me.id], rank: 1 });
    const spot = wardenSpots(t, me.id)[0];
    const placed = applyAction(t, me.id, { type: 'answerCard', vertex: spot });
    expect(placed.frontier!.wardens[spot]).toMatchObject({ owner: me.id, rank: 1, active: false });
    expect(placed.phase).toBe('main');
    const skipped = applyAction(t, me.id, { type: 'answerCard', vertex: null });
    expect(skipped.frontier!.wardens[spot]).toBeUndefined();
    expect(skipped.phase).toBe('main');
  });

  it('Envoy removes an open-ended road and gives the piece back', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'envoy');
    const e = openRoads(s).find((x) => s.roads[x] !== me.id)!;
    const owner = s.players.find((p) => p.id === s.roads[e])!;
    const t = play(s, 'envoy', { edge: e });
    expect(t.roads[e]).toBeUndefined();
    expect(t.players.find((p) => p.id === owner.id)!.roadsLeft).toBe(owner.roadsLeft + 1);
  });

  it('Scheme pushes a rival warden off a spot next to your roads', () => {
    const s = toMain(ready());
    const me = cur(s);
    const o = other(s);
    const v = wardenSpots(s, me.id)[0];
    s.frontier!.wardens[v] = { owner: o.id, rank: 2, active: false, activatedTurn: -1, promotedTurn: -1 };
    give(s, me.id, 'scheme');
    const t = play(s, 'scheme', { vertex: v });
    expect(t.frontier!.wardens[v]).toBeUndefined();
    expect(['pushRelocate', 'main']).toContain(t.phase);
  });

  it('Unrest: each player hit picks which half of their hand to discard', () => {
    const s = toMain(ready());
    const me = cur(s);
    give(s, me.id, 'unrest');
    const o = other(s);
    for (const p of s.players) p.frontier!.goods = { charts: 0, cloth: 0, coin: 0 };
    o.hand = { timber: 4, clay: 2, wool: 0, grain: 0, ore: 0 };
    let t = play(s, 'unrest');
    expect(t.frontier!.cardChoice!.queue[0]).toBe(o.id);
    expect(() => applyAction(t, o.id, { type: 'answerCard', cards: ['clay', 'clay'] })).toThrow(/Pick 3/);
    expect(() => applyAction(t, o.id, { type: 'answerCard', cards: ['clay', 'clay', 'clay'] })).toThrow(/have those/);
    t = applyAction(t, o.id, { type: 'answerCard', cards: ['clay', 'clay', 'timber'] });
    while (t.phase === 'cardChoice') t = autoAct(t, 1000);
    expect(t.players.find((p) => p.id === o.id)!.hand).toMatchObject({ timber: 3, clay: 0 });
    expect(t.phase).toBe('main');
  });

  it('Informant takes one of an opponent\u2019s Guild cards', () => {
    const s = toMain(ready());
    const me = cur(s);
    const o = other(s);
    give(s, me.id, 'informant');
    give(s, o.id, 'muster');
    let t = play(s, 'informant', { victim: o.id });
    expect(viewFor(t, me.id).players.find((p) => p.id === o.id)!.frontier!.cards).toEqual(['muster']);
    t = applyAction(t, me.id, { type: 'pickCards', take: ['muster'] });
    expect(t.players.find((p) => p.id === me.id)!.frontier!.cards).toEqual(['muster']);
    expect(t.players.find((p) => p.id === o.id)!.frontier!.cards).toEqual([]);
    expect(cardTotal(t)).toBe(54);
  });

  it('Feast: everyone ahead of you picks the 2 cards they give', () => {
    const s = toMain(ready());
    const me = cur(s);
    const o = other(s);
    give(s, me.id, 'feast');
    o.frontier!.shields = 2;
    o.hand = { timber: 3, clay: 3, wool: 0, grain: 0, ore: 0 };
    let t = play(s, 'feast');
    expect(t.frontier!.cardChoice).toMatchObject({ kind: 'feast', queue: [o.id] });
    t = applyAction(t, o.id, { type: 'answerCard', cards: ['clay', 'timber'] });
    expect(t.players.find((p) => p.id === me.id)!.hand.clay).toBe(me.hand.clay + 1);
    expect(t.players.find((p) => p.id === me.id)!.hand.timber).toBe(me.hand.timber + 1);
    expect(t.phase).toBe('main');
  });

  it('tied top defenders each pick the deck they draw from, then the roll carries on', () => {
    const s = ready();
    const [a, b] = [cur(s), other(s)];
    s.phase = 'cardChoice';
    s.hasRolled = true;
    s.frontier!.pendingRoll = 5;
    s.frontier!.cardChoice = { kind: 'deck', by: a.id, queue: [a.id, b.id] };
    s.frontier!.decks!.order = [];
    expect(() => applyAction(s, b.id, { type: 'answerCard', guild: 'learning' })).toThrow(/not your choice/);
    expect(() => applyAction(s, a.id, { type: 'answerCard', guild: 'order' })).toThrow(/empty/);
    let t = applyAction(s, a.id, { type: 'answerCard', guild: 'commerce' });
    t = applyAction(t, b.id, { type: 'answerCard', guild: 'learning' });
    const all = (x: GameState, id: string) => [...x.players.find((p) => p.id === id)!.frontier!.cards!, ...x.players.find((p) => p.id === id)!.frontier!.pointCards!];
    expect(all(t, a.id).map((c) => CARD_GUILD[c])).toEqual(['commerce']);
    expect(all(t, b.id).map((c) => CARD_GUILD[c])).toEqual(['learning']);
    expect(t.frontier!.cardChoice).toBeNull();
    expect(t.frontier!.pendingRoll).toBeNull();
    expect(t.phase).toBe('main');
  });

  it('puts played cards back under their deck', () => {
    const s = toMain(ready());
    give(s, cur(s).id, 'muster');
    s.frontier!.wardens[wardenSpots(s, cur(s).id)[0]] = { owner: cur(s).id, rank: 1, active: false, activatedTurn: -1, promotedTurn: -1 };
    const t = play(s, 'muster');
    expect(t.frontier!.decks!.order[0]).toBe('muster');
    expect(cardTotal(t)).toBe(54);
  });
});

describe('what other players can see', () => {
  it('shows which deck each rival card came from, and Broker and Informant are playable from a hidden view', () => {
    const s = toMain(ready());
    const me = cur(s);
    const o = other(s);
    give(s, o.id, 'muster');
    give(s, o.id, 'harvest');
    give(s, me.id, 'informant');
    give(s, me.id, 'broker');
    o.frontier!.shields = 3;
    const v = viewFor(s, me.id);
    expect(v.players.find((p) => p.id === o.id)!.frontier!.cards).toEqual([]);
    expect(v.guildCardDecks[o.id]).toEqual({ learning: 1, commerce: 0, order: 1 });
    expect(cardBlocker(v as unknown as GameState, me.id, 'informant')).toBeNull();
    expect(cardBlocker(v as unknown as GameState, me.id, 'broker')).toBeNull();
  });

  it('applies Caravan to the bank trade rate', () => {
    const s = toMain(ready());
    const me = cur(s);
    expect(tradeRate(s, me.id, 'timber')).toBeGreaterThan(2);
    s.frontier!.turnEffects = { caravan: 'timber' };
    expect(tradeRate(s, me.id, 'timber')).toBe(2);
    expect(tradeRate(viewFor(s, me.id) as unknown as GameState, me.id, 'timber')).toBe(2);
  });
});
