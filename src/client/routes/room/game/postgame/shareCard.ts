// The shareable result card: one picture with the board, the points-over-time chart and three
// highlights, drawn on a canvas so friends can post it in the group chat.

import type { GameView } from '@shared/engine';
import type { ReplayFrame } from '@shared/protocol';
import { MAPS } from '@shared/maps';
import { emptyPlayerStats, type PlayerStats } from '@shared/types';
import { TERRAIN_GRAD } from '../board/TerrainArt';

const W = 1080;
const H = 1350;
const FONT = "'Space Grotesk', 'Inter', system-ui, sans-serif";

export interface Highlight {
  title: string;
  who: string;
  color: string;
  detail: string;
}

/** Three highlights from the game's stats: biggest steal, luckiest roll and longest drought. */
export function highlights(v: GameView): Highlight[] {
  const st = (id: string): PlayerStats => ({ ...emptyPlayerStats(), ...(v.stats?.players[id] ?? {}) });
  const top = (score: (s: PlayerStats) => number) => v.players.reduce((a, b) => (score(st(b.id)) > score(st(a.id)) ? b : a));
  const out: Highlight[] = [];
  const thief = top((s) => s.stole + s.monopolyBest);
  const t = st(thief.id);
  if (t.monopolyBest > t.stole && t.monopolyBest > 0)
    out.push({ title: 'Biggest steal', who: thief.name, color: thief.color, detail: `${t.monopolyBest} cards with one Monopoly` });
  else if (t.stole > 0) out.push({ title: 'Biggest steal', who: thief.name, color: thief.color, detail: `${t.stole} card${t.stole === 1 ? '' : 's'} stolen` });
  const lucky = top((s) => s.bestRoll);
  if (st(lucky.id).bestRoll > 0) out.push({ title: 'Luckiest roll', who: lucky.name, color: lucky.color, detail: `${st(lucky.id).bestRoll} card${st(lucky.id).bestRoll === 1 ? '' : 's'} from one roll` });
  const dry = top((s) => s.longestDrought);
  if (st(dry.id).longestDrought > 0) out.push({ title: 'Longest drought', who: dry.name, color: dry.color, detail: `${st(dry.id).longestDrought} roll${st(dry.id).longestDrought === 1 ? '' : 's'} with nothing` });
  return out;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawBoard(c: CanvasRenderingContext2D, v: GameView, box: { x: number; y: number; w: number; h: number }) {
  const b = v.board;
  const xs = b.vertices.map((p) => p.x);
  const ys = b.vertices.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min(box.w / (maxX - minX), box.h / (maxY - minY));
  const ox = box.x + box.w / 2 - ((minX + maxX) / 2) * scale;
  const oy = box.y + box.h / 2 - ((minY + maxY) / 2) * scale;
  const px = (x: number) => ox + x * scale;
  const py = (y: number) => oy + y * scale;
  const color = (id: string) => v.players.find((p) => p.id === id)?.color ?? '#fff';

  for (const t of b.tiles) {
    c.beginPath();
    t.vertices.forEach((vid, i) => {
      const p = b.vertices[vid];
      // Pull corners a little toward the centre so tiles show a gap.
      const x = px(t.x + (p.x - t.x) * 0.95);
      const y = py(t.y + (p.y - t.y) * 0.95);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    });
    c.closePath();
    c.fillStyle = TERRAIN_GRAD[t.terrain][0];
    c.fill();
    if (t.number !== null) {
      c.beginPath();
      c.arc(px(t.x), py(t.y), scale * 0.3, 0, Math.PI * 2);
      c.fillStyle = '#fff';
      c.fill();
      c.fillStyle = t.number === 6 || t.number === 8 ? '#dc2626' : '#0f172a';
      c.font = `700 ${Math.round(scale * 0.34)}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(t.number), px(t.x), py(t.y) + 1);
    }
  }
  c.lineCap = 'round';
  for (const [e, owner] of Object.entries(v.roads)) {
    const edge = b.edges[Number(e)];
    const [a, z] = [b.vertices[edge.a], b.vertices[edge.b]];
    c.strokeStyle = '#0f172a';
    c.lineWidth = scale * 0.17;
    c.beginPath();
    c.moveTo(px(a.x), py(a.y));
    c.lineTo(px(z.x), py(z.y));
    c.stroke();
    c.strokeStyle = color(owner);
    c.lineWidth = scale * 0.11;
    c.stroke();
  }
  for (const [vid, bld] of Object.entries(v.buildings)) {
    const p = b.vertices[Number(vid)];
    const r = scale * (bld.kind === 'town' ? 0.2 : 0.14);
    c.fillStyle = color(bld.owner);
    c.strokeStyle = '#0f172a';
    c.lineWidth = scale * 0.05;
    c.beginPath();
    if (bld.kind === 'town') c.rect(px(p.x) - r, py(p.y) - r, 2 * r, 2 * r);
    else c.arc(px(p.x), py(p.y), r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
}

function drawChart(c: CanvasRenderingContext2D, v: GameView, frames: ReplayFrame[], box: { x: number; y: number; w: number; h: number }) {
  const byTurn = new Map<number, ReplayFrame>();
  for (const f of frames) byTurn.set(f.turn, f);
  const turns = [...byTurn.keys()].sort((a, b) => a - b);
  if (turns.length < 2) return;
  const maxPts = Math.max(2, ...turns.map((t) => Math.max(...Object.values(byTurn.get(t)!.points))));
  const x = (i: number) => box.x + (i / (turns.length - 1)) * box.w;
  const y = (p: number) => box.y + box.h - (p / maxPts) * box.h;
  c.strokeStyle = 'rgba(255,255,255,.25)';
  c.lineWidth = 2;
  for (let p = 0; p <= maxPts; p += maxPts > 12 ? 4 : 2) {
    c.beginPath();
    c.moveTo(box.x, y(p));
    c.lineTo(box.x + box.w, y(p));
    c.stroke();
  }
  c.lineJoin = 'round';
  for (const pl of v.players) {
    c.beginPath();
    turns.forEach((t, i) => (i ? c.lineTo(x(i), y(byTurn.get(t)!.points[pl.id] ?? 0)) : c.moveTo(x(i), y(byTurn.get(t)!.points[pl.id] ?? 0))));
    c.strokeStyle = '#0f172a';
    c.lineWidth = 9;
    c.stroke();
    c.strokeStyle = pl.color;
    c.lineWidth = 5;
    c.stroke();
  }
}

/** Draws the card and returns it as a PNG. */
export async function makeShareCard(v: GameView, frames: ReplayFrame[] | null): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0e7fa6');
  bg.addColorStop(1, '#0a5f7d');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  const winner = v.players.find((p) => p.id === v.winner)!;
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = 'rgba(255,255,255,.75)';
  c.font = `700 34px ${FONT}`;
  c.fillText('TERRAN', 60, 88);
  c.fillStyle = '#fff';
  c.font = `700 72px ${FONT}`;
  c.fillText(`${winner.name} wins!`, 60, 170, W - 120);
  c.font = `500 32px ${FONT}`;
  c.fillStyle = 'rgba(255,255,255,.85)';
  const mode = v.frontier ? 'Frontier' : 'Classic';
  c.fillText(`${MAPS[v.board.mapId]?.name ?? 'Terran'} · ${mode} · ${v.turnNumber} turns · ${v.settings.pointsToWin} points to win`, 60, 220, W - 120);

  // Board on a white card.
  c.fillStyle = 'rgba(255,255,255,.12)';
  roundRect(c, 40, 250, W - 80, 520, 28);
  c.fill();
  drawBoard(c, v, { x: 70, y: 270, w: W - 140, h: 480 });

  // Final scores beside the chart.
  const ranked = [...v.players].sort((a, b) => v.points[b.id] - v.points[a.id]);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.font = `600 28px ${FONT}`;
  ranked.slice(0, 8).forEach((p, i) => {
    const yy = 830 + i * 40;
    c.fillStyle = p.color;
    c.beginPath();
    c.arc(76, yy - 9, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff';
    c.fillText(`${p.name}`, 100, yy, 260);
    c.textAlign = 'right';
    c.fillText(String(v.points[p.id]), 420, yy);
    c.textAlign = 'left';
  });
  if (frames) drawChart(c, v, frames, { x: 470, y: 800, w: W - 530, h: 300 });

  // Three highlights.
  const hl = highlights(v);
  const cw = (W - 80 - 2 * 20) / 3;
  hl.forEach((h, i) => {
    const x = 40 + i * (cw + 20);
    c.fillStyle = '#fff';
    roundRect(c, x, 1140, cw, 160, 22);
    c.fill();
    c.fillStyle = '#64748b';
    c.font = `700 24px ${FONT}`;
    c.fillText(h.title.toUpperCase(), x + 22, 1182, cw - 44);
    c.fillStyle = h.color;
    c.beginPath();
    c.arc(x + 34, 1222, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0f172a';
    c.font = `700 30px ${FONT}`;
    c.fillText(h.who, x + 56, 1232, cw - 78);
    c.fillStyle = '#334155';
    c.font = `500 24px ${FONT}`;
    c.fillText(h.detail, x + 22, 1276, cw - 44);
  });

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the card'))), 'image/png'));
}

/** Opens the phone's share sheet with the card, or downloads it where sharing files isn't possible. */
export async function shareCard(v: GameView, frames: ReplayFrame[] | null): Promise<'shared' | 'downloaded'> {
  const blob = await makeShareCard(v, frames);
  const file = new File([blob], 'terran-result.png', { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'Terran result' });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'terran-result.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
