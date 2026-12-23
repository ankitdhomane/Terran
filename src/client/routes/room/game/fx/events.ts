import type { GameView } from '@shared/engine';
import { RESOURCES, TERRAIN_RESOURCE, type Resource } from '@shared/types';

/** Something worth animating or playing a sound for, found by comparing two views of the game. */
export type FxEvent =
  | { type: 'roll'; total: number; tiles: number[] }
  /** Cards handed out by a roll: each one flies from a tile to a player. */
  | { type: 'produce'; gains: { player: string; resource: Resource; tile: number }[] }
  | { type: 'build'; kind: 'road'; edge: number; owner: string }
  | { type: 'build'; kind: 'village' | 'town'; vertex: number; owner: string }
  | { type: 'raider'; tile: number }
  | { type: 'yourTurn' }
  | { type: 'offer' }
  /** Someone accepted or countered your own offer. */
  | { type: 'offerAnswer' }
  | { type: 'bank'; player: string }
  | { type: 'steal'; thief: string; victim: string }
  | { type: 'fortuneBuy'; player: string }
  | { type: 'fortunePlay'; player: string }
  /** Grand Route (longest road) or Most Robbers (largest army) changed hands. */
  | { type: 'award'; player: string; kind: 'route' | 'robbers' }
  | { type: 'tradeDone'; from: string; with: string; give: Partial<Record<Resource, number>>; get: Partial<Record<Resource, number>> }
  | { type: 'win'; winner: string }
  /** Frontier moments. */
  | { type: 'warden'; player: string; kind: 'place' | 'activate' | 'promote' }
  | { type: 'rampart'; player: string; vertex: number }
  | { type: 'guildUp'; player: string }
  | { type: 'raidLands' }
  | { type: 'capital'; player: string; vertex: number }
  | { type: 'townLost'; player: string; vertex: number };

/** Log lines added since the previous view. The log is capped, so match on the old last line, not on length. */
function newLogText(prev: GameView, next: GameView): string[] {
  const last = prev.log[prev.log.length - 1];
  if (!last) return next.log.map((l) => l.text);
  for (let i = next.log.length - 1; i >= 0; i--) {
    const l = next.log[i];
    if (l.t === last.t && l.text === last.text) return next.log.slice(i + 1).map((x) => x.text);
  }
  return next.log.map((l) => l.text);
}

/**
 * Works out what just happened between two consecutive views. Only the latest log lines and the board
 * are compared, so it is cheap enough to run on every update. A first view (prev null) yields nothing,
 * so joining or reloading a game in progress stays quiet.
 */
export function diffViews(prev: GameView | null, next: GameView): FxEvent[] {
  // Nothing to animate on the first view, or when a new game starts in the same room.
  if (!prev || next.turnNumber < prev.turnNumber || (prev.phase === 'ended' && next.phase !== 'ended')) return [];
  const out: FxEvent[] = [];
  const fresh = newLogText(prev, next);

  // A roll: the dice landed this turn when hasRolled flips on (or a new roll replaced the old one).
  const rolled = next.dice && next.hasRolled && (!prev.hasRolled || prev.turnNumber !== next.turnNumber);
  if (rolled && next.dice) {
    const total = next.dice[0] + next.dice[1];
    const tiles = total === 7 ? [] : next.board.tiles.filter((t) => t.number === total && t.id !== next.raiderTile).map((t) => t.id);
    out.push({ type: 'roll', total, tiles });
    const short = new Set(RESOURCES.filter((r) => fresh.some((f) => f.includes(`short of ${r}`))));
    const gains: { player: string; resource: Resource; tile: number }[] = [];
    for (const id of tiles) {
      const tile = next.board.tiles[id];
      const r = TERRAIN_RESOURCE[tile.terrain];
      if (!r || short.has(r)) continue;
      for (const v of tile.vertices) {
        const b = prev.buildings[v];
        if (!b) continue;
        for (let k = 0; k < (b.kind === 'town' ? 2 : 1); k++) gains.push({ player: b.owner, resource: r, tile: id });
      }
    }
    // Your own hand is known exactly, so never fly more of a card to you than you actually got.
    const me = next.players.find((p) => p.id === next.you);
    const meBefore = prev.players.find((p) => p.id === next.you);
    const room: Partial<Record<Resource, number>> = {};
    if (me && meBefore) for (const r of RESOURCES) room[r] = me.hand[r] - meBefore.hand[r];
    const kept = gains.filter((g) => g.player !== next.you || (room[g.resource] = (room[g.resource] ?? 0) - 1) >= 0);
    if (kept.length) out.push({ type: 'produce', gains: kept });
  }

  for (const [e, owner] of Object.entries(next.roads)) if (!prev.roads[+e]) out.push({ type: 'build', kind: 'road', edge: +e, owner });
  for (const [v, b] of Object.entries(next.buildings)) {
    const old = prev.buildings[+v];
    // A raid that turns a town back into a village (or ruins it) is not a build.
    if (b.kind === 'ruined' || (old?.kind === 'town' && b.kind === 'village')) continue;
    if (!old || old.kind !== b.kind) out.push({ type: 'build', kind: b.kind, vertex: +v, owner: b.owner });
  }

  if (prev.raiderTile !== next.raiderTile) out.push({ type: 'raider', tile: next.raiderTile });

  const cur = next.players[next.current];
  const turnPassed = prev.current !== next.current || prev.turnNumber !== next.turnNumber || (prev.phase === 'setup') !== (next.phase === 'setup');
  if (turnPassed && cur.id === next.you && next.phase !== 'ended') out.push({ type: 'yourTurn' });

  // A new offer you can answer, or an answer to one of your own offers.
  const prevTrades = new Map((prev.trades ?? []).map((t) => [t.id, t]));
  const nextIds = new Set((next.trades ?? []).map((t) => t.id));
  for (const t of next.trades ?? []) {
    const before = prevTrades.get(t.id);
    if (!before && t.from !== next.you && (!t.to || t.to.includes(next.you))) out.push({ type: 'offer' });
    if (before && t.from === next.you && Object.entries(t.responses).some(([id, r]) => r !== 'reject' && before.responses[id] !== r)) out.push({ type: 'offerAnswer' });
  }

  // A player-to-player trade went through: an offer vanished and the log says who traded.
  for (const line of fresh) {
    const from = next.players.find((p) => line.startsWith(`${p.name} trades with `));
    const partner = from && next.players.find((p) => line === `${from.name} trades with ${p.name}.`);
    if (!from || !partner) continue;
    const pt = [...prevTrades.values()].find((t) => !nextIds.has(t.id) && t.from === from.id && (t.responses[partner.id] === 'accept' || t.responses[partner.id] === 'counter'));
    if (!pt) continue;
    const terms = pt.responses[partner.id] === 'counter' && pt.counters?.[partner.id] ? pt.counters[partner.id] : pt;
    out.push({ type: 'tradeDone', from: from.id, with: partner.id, give: terms.give, get: terms.get });
  }

  if (next.grandRoute && next.grandRoute !== prev.grandRoute) out.push({ type: 'award', player: next.grandRoute, kind: 'route' });
  if (next.strongestGuard && next.strongestGuard !== prev.strongestGuard) out.push({ type: 'award', player: next.strongestGuard, kind: 'robbers' });

  // Moments that only show up in the log, matched by the player names in each line.
  const byName = [...next.players].sort((a, b) => b.name.length - a.name.length);
  const who = (line: string, after = '') => byName.find((p) => line.startsWith(`${p.name} ${after}`));
  for (const line of fresh) {
    const p = who(line);
    if (!p) continue;
    const rest = line.slice(p.name.length + 1);
    if (rest.startsWith('steals a card from ')) {
      const victim = byName.find((v) => rest === `steals a card from ${v.name}.`);
      if (victim) out.push({ type: 'steal', thief: p.id, victim: victim.id });
    } else if (rest.startsWith('buys a Fortune card')) out.push({ type: 'fortuneBuy', player: p.id });
    else if (rest.startsWith('plays ')) out.push({ type: 'fortunePlay', player: p.id });
    else if (/^trades \d+ [\w +]+ with the bank/.test(rest)) out.push({ type: 'bank', player: p.id });
    else if (/^places a (Scout|Guard|Champion)/.test(rest)) out.push({ type: 'warden', player: p.id, kind: 'place' });
    else if (rest.startsWith('activates a ')) out.push({ type: 'warden', player: p.id, kind: 'activate' });
    else if (rest.startsWith('promotes a warden')) out.push({ type: 'warden', player: p.id, kind: 'promote' });
    else if (rest.startsWith('raises ')) out.push({ type: 'guildUp', player: p.id });
  }
  // Muster wakes every warden at once and Forge promotes up to two, without their own log lines.
  if (fresh.some((l) => l.endsWith(' plays Muster.'))) out.push({ type: 'warden', player: next.players[next.current].id, kind: 'activate' });
  if (fresh.some((l) => l.endsWith(' plays Forge.'))) out.push({ type: 'warden', player: next.players[next.current].id, kind: 'promote' });
  if (fresh.includes("The raiders' fleet lands!")) out.push({ type: 'raidLands' });

  // Ramparts (built or from Mason) and towns lost to a raid show up on the board.
  for (const [v, owner] of Object.entries(next.frontier?.ramparts ?? {})) if (!prev.frontier?.ramparts[+v]) out.push({ type: 'rampart', player: owner, vertex: +v });
  // A Capital raised or taken over.
  for (const [g, cap] of Object.entries(next.frontier?.capitals ?? {})) {
    const old = prev.frontier?.capitals[g as keyof typeof prev.frontier.capitals];
    if (cap && (!old || old.owner !== cap.owner || old.vertex !== cap.vertex)) out.push({ type: 'capital', player: cap.owner, vertex: cap.vertex });
  }
  for (const [v, b] of Object.entries(prev.buildings)) {
    const now = next.buildings[+v];
    if (b.kind === 'town' && (now?.kind === 'village' || now?.kind === 'ruined') && now.owner === b.owner) out.push({ type: 'townLost', player: b.owner, vertex: +v });
  }

  if (next.phase === 'ended' && prev.phase !== 'ended' && next.winner) out.push({ type: 'win', winner: next.winner });
  return out;
}
