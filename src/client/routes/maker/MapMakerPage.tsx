import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  CELL_TERRAINS,
  GRID,
  MAX_TILES,
  NAME_MAX,
  NUMBERS,
  checkCustom,
  cleanHarbors,
  customGeometry,
  decodeCustom,
  encodeCustom,
  fromLayout,
  harborEdge,
  harborSpots,
  landCells,
  newCustomMap,
  playersFor,
  type CellTerrain,
  type CustomHarbor,
  type CustomMap,
} from '@shared/customMap';
import { FIXED_TILES, MAPS } from '@shared/maps';
import { DEFAULT_SETTINGS, RESOURCES, type MapId, type Resource } from '@shared/types';
import { pips } from '@shared/board';
import { playerId, savedName, socket } from '@client/lib/socket';
import { deleteMap, loadDraft, loadMaps, saveDraft, saveMap, type SavedMap } from '@client/lib/saved';
import { useServerState } from '@client/routes/RootLayout';
import { Icon } from '@client/components/Icon';
import { ResIcon } from '@client/components/ResIcon';
import { HarborBadge } from '../room/game/board/HarborBadge';
import { FOG_GRAD, TERRAIN_GRAD, TerrainArt } from '../room/game/board/TerrainArt';
import { Stepper } from '../room/lobby/Stepper';

const S = 40; // pixels per hex-size unit
const R3 = Math.sqrt(3) / 2;
const PAD = S * 1.2;

type Tool =
  | { kind: 'terrain'; terrain: CellTerrain }
  | { kind: 'sea' }
  | { kind: 'fog' }
  | { kind: 'number'; number: number | null }
  | { kind: 'harbor'; resource: Resource | null | 'remove' };

const TERRAIN_NAMES: Record<CellTerrain, string> = {
  random: 'Random',
  forest: 'Forest',
  hills: 'Hills',
  pasture: 'Pasture',
  field: 'Field',
  mountain: 'Mountain',
  wasteland: 'Desert',
  gold: 'Gold',
};

const centre = (row: number, col: number) => ({ x: PAD + (2 * col + (row % 2)) * R3 * S, y: PAD + row * 1.5 * S });
const corner = (row: number, col: number, k: number) => {
  const c = centre(row, col);
  const a = ((60 * k - 90) * Math.PI) / 180;
  return { x: c.x + Math.cos(a) * S, y: c.y + Math.sin(a) * S };
};
const hexPoints = (row: number, col: number, k = 0.96) => {
  const c = centre(row, col);
  return [0, 1, 2, 3, 4, 5]
    .map((i) => {
      const p = corner(row, col, i);
      return `${(c.x + (p.x - c.x) * k).toFixed(1)},${(c.y + (p.y - c.y) * k).toFixed(1)}`;
    })
    .join(' ');
};

/** The part of the grid to show: the land and 2 hexes round it, or the whole grid when there's no land. */
function cropBox(land: { row: number; col: number }[]) {
  const m = 2;
  const r0 = land.length ? Math.max(0, Math.min(...land.map((l) => l.row)) - m) : 0;
  const r1 = land.length ? Math.min(GRID.rows - 1, Math.max(...land.map((l) => l.row)) + m) : GRID.rows - 1;
  const c0 = land.length ? Math.max(0, Math.min(...land.map((l) => l.col)) - m) : 0;
  const c1 = land.length ? Math.min(GRID.cols - 1, Math.max(...land.map((l) => l.col)) + m) : GRID.cols - 1;
  const x0 = PAD + 2 * c0 * R3 * S - R3 * S - 6;
  const x1 = PAD + (2 * c1 + 1) * R3 * S + R3 * S + 6;
  const y0 = PAD + r0 * 1.5 * S - S - 6;
  const y1 = PAD + r1 * 1.5 * S + S + 6;
  return `${x0} ${y0} ${x1 - x0} ${y1 - y0}`;
}

const starter = () => {
  const m = fromLayout(MAPS.smallIsle.layout, FIXED_TILES);
  landCells(m)[9].cell.terrain = 'wasteland';
  return m;
};

/** The map maker at /maker: paint tiles, numbers, harbors and fog, then play it with bots or share its code. */
export function MapMakerPage() {
  const server = useServerState();
  const room = server.room;
  const navigate = useNavigate();
  // Opened from a room with a map maker map: edit that one. Otherwise carry on with the last draft.
  const [params] = useSearchParams();
  const [map, setMap] = useState<CustomMap>(() => decodeCustom(params.get('code')) ?? decodeCustom(loadDraft()) ?? starter());
  const [tool, setTool] = useState<Tool>({ kind: 'terrain', terrain: 'random' });
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const [saved, setSaved] = useState<SavedMap[]>(loadMaps);
  const [copied, setCopied] = useState(false);
  const history = useRef<CustomMap[]>([]);
  const painting = useRef<{ fog: boolean } | null>(null);
  const boxRef = useRef<string | null>(null);

  const code = useMemo(() => encodeCustom(map), [map]);
  useEffect(() => saveDraft(code), [code]);
  const problems = useMemo(() => checkCustom(map), [map]);
  const land = useMemo(() => landCells(map), [map]);
  const geo = useMemo(() => customGeometry(map), [map]);
  const spots = useMemo(
    () =>
      land.length
        ? harborSpots(geo).map((e) => {
            const at = land[e.tiles[0]];
            return { row: at.row, col: at.col, side: geo.tiles[e.tiles[0]].edges.indexOf(e.id) };
          })
        : [],
    [geo, land],
  );
  const fogCount = land.filter((l) => l.cell.fog).length;

  const remember = () => {
    history.current = [...history.current.slice(-40), map];
  };
  const undo = () => {
    const last = history.current.pop();
    if (last) setMap(last);
  };
  const change = (next: CustomMap) => setMap({ ...next, harbors: cleanHarbors(next) });

  const paintCell = (m: CustomMap, row: number, col: number): CustomMap => {
    const cell = m.cells[row][col];
    let next = cell;
    switch (tool.kind) {
      case 'sea':
        next = null;
        break;
      case 'terrain': {
        const t = tool.terrain;
        if (!cell && landCells(m).length >= MAX_TILES) return m;
        next = { terrain: t, fog: cell?.fog ?? false, number: t === 'wasteland' || t === 'gold' ? null : (cell?.number ?? null) };
        break;
      }
      case 'fog':
        if (cell) next = { ...cell, fog: painting.current?.fog ?? !cell.fog };
        break;
      case 'number':
        if (cell && cell.terrain !== 'wasteland' && cell.terrain !== 'gold') next = { ...cell, number: tool.number };
        break;
      default:
        return m;
    }
    if (next === cell) return m;
    const cells = m.cells.map((line, r) => (r === row ? line.map((c, k) => (k === col ? next : c)) : line));
    return { ...m, cells };
  };

  const cellAt = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cell]');
    const v = el?.getAttribute('data-cell');
    return v ? v.split(',').map(Number) : null;
  };
  const down = (e: React.PointerEvent) => {
    if (tool.kind === 'harbor') return;
    const at = cellAt(e);
    if (!at) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    remember();
    painting.current = { fog: !map.cells[at[0]][at[1]]?.fog };
    if (tool.kind === 'number' && map.cells[at[0]][at[1]] && ['wasteland', 'gold'].includes(map.cells[at[0]][at[1]]!.terrain))
      setNote(map.cells[at[0]][at[1]]!.terrain === 'gold' ? 'Gold is always a 6.' : 'Deserts have no number.');
    else setNote('');
    change(paintCell(map, at[0], at[1]));
  };
  const move = (e: React.PointerEvent) => {
    if (!painting.current || tool.kind === 'number') return;
    const at = cellAt(e);
    if (!at) return;
    setMap((m) => {
      const next = paintCell(m, at[0], at[1]);
      return next === m ? m : { ...next, harbors: cleanHarbors(next) };
    });
  };
  const up = () => {
    if (!painting.current) return;
    painting.current = null;
    setMap((m) => ({ ...m })); // redraw with the new zoom
  };

  const tapHarbor = (spot: { row: number; col: number; side: number }) => {
    if (tool.kind !== 'harbor') return;
    const same = (h: CustomHarbor) => h.row === spot.row && h.col === spot.col && h.side === spot.side;
    const there = map.harbors.find(same);
    remember();
    if (tool.resource === 'remove' || (there && there.resource === tool.resource)) {
      setMap({ ...map, harbors: map.harbors.filter((h) => !same(h)) });
      setNote('');
      return;
    }
    const edge = harborEdge(map, geo, { ...spot, resource: null })!;
    const clash = map.harbors.some((h) => {
      if (same(h)) return false;
      const e = harborEdge(map, geo, h);
      return !!e && [e.a, e.b].some((v) => v === edge.a || v === edge.b);
    });
    if (clash) return setNote('Two harbors can’t share a corner.');
    setNote('');
    setMap({ ...map, harbors: [...map.harbors.filter((h) => !same(h)), { ...spot, resource: tool.resource }] });
  };

  const load = (m: CustomMap | null, what: string) => {
    if (!m) return setError('That isn’t a Terran map code.');
    remember();
    setError('');
    setMap(m);
    setNote(what);
  };
  const startFrom = (id: MapId | 'blank') => {
    if (id === 'blank') return load({ ...newCustomMap(), name: map.name }, 'Blank sea. Paint some land.');
    const m = fromLayout(MAPS[id].layout, FIXED_TILES);
    const l = landCells(m);
    // A starting desert in plain view, so the shape can be played straight away.
    if (!l.some((x) => x.cell.terrain === 'wasteland' && !x.cell.fog)) {
      const mid = l.filter((x) => !x.cell.fog).sort((a, b) => Math.abs(a.row - 5) + Math.abs(a.col - 6) - (Math.abs(b.row - 5) + Math.abs(b.col - 6)))[0];
      if (mid) mid.cell.terrain = 'wasteland';
    }
    m.name = map.name;
    m.minPlayers = MAPS[id].minPlayers;
    m.maxPlayers = Math.min(MAPS[id].maxPlayers, playersFor(l.length));
    load(m, `Started from ${MAPS[id].name}.`);
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const save = () => {
    setSaved(saveMap(map.name.trim() || 'My map', code));
    setNote(`Saved “${map.name.trim() || 'My map'}” in this browser.`);
  };

  // Play it with bots: a new room on this map, bots in the other seats, started straight away.
  const players = Math.min(map.maxPlayers, Math.max(map.minPlayers, 4));
  const playWithBots = () => {
    const name = savedName() || 'Mapmaker';
    socket.emit('createRoom', { playerId, name }, (r) => {
      if (!r.ok) return setError(r.error);
      socket.emit('updateSettings', { ...DEFAULT_SETTINGS, mapId: 'custom', customMap: code, maxPlayers: players, privateGame: true }, (u) => {
        if (!u.ok) return setError(u.error);
        const addOne = (left: number) => {
          if (!left) return socket.emit('startGame', (s) => (s.ok ? navigate(`/r/${r.code}`) : setError(s.error)));
          socket.emit('addBot', (b) => (b.ok ? addOne(left - 1) : setError(b.error)));
        };
        addOne(players - 1);
      });
    });
  };
  const isHost = !!room && room.hostId === room.you;
  const useInRoom = () => {
    if (!room) return;
    socket.emit('updateSettings', { ...room.settings, mapId: 'custom', customMap: code }, (u) => {
      if (!u.ok) return setError(u.error);
      navigate(`/r/${room.code}`);
    });
  };

  // Zoom to the island plus two hexes of sea all round, so tiles are big enough to tap on a phone.
  // The view holds still while you drag, and catches up when you let go.
  const live = cropBox(land);
  if (!painting.current || !boxRef.current) boxRef.current = live;
  const box = boxRef.current;
  const toolOn = (t: Tool) => JSON.stringify(t) === JSON.stringify(tool);

  return (
    <div className="maker">
      <header className="maker-head card">
        <button className="ghost-btn" onClick={() => navigate(room ? `/r/${room.code}` : '/')}>
          ‹ {room ? `Back to room ${room.code}` : 'Home'}
        </button>
        <h1>
          <Icon name="map" /> Map maker
        </h1>
        <label className="maker-name">
          Name
          <input value={map.name} maxLength={NAME_MAX} onChange={(e) => setMap({ ...map, name: e.target.value })} />
        </label>
        <div className="maker-players">
          <Stepper label="Fewest players" value={map.minPlayers} options={[2, 3, 4, 5, 6, 7, 8]} onChange={(v) => setMap({ ...map, minPlayers: v })} />
          <Stepper label="Most players" value={map.maxPlayers} options={[2, 3, 4, 5, 6, 7, 8]} onChange={(v) => setMap({ ...map, maxPlayers: v })} />
        </div>
      </header>

      <section className="maker-tools card" aria-label="Paint tools">
        <div className="tool-row">
          {CELL_TERRAINS.map((t) => (
            <button key={t} className={`tool${toolOn({ kind: 'terrain', terrain: t }) ? ' on' : ''}`} onClick={() => setTool({ kind: 'terrain', terrain: t })}>
              <span className={`swatch ${t}`} style={t === 'random' ? undefined : { background: `linear-gradient(${TERRAIN_GRAD[t][0]}, ${TERRAIN_GRAD[t][1]})` }}>
                {t === 'random' && '?'}
              </span>
              {TERRAIN_NAMES[t]}
            </button>
          ))}
          <button className={`tool${tool.kind === 'sea' ? ' on' : ''}`} onClick={() => setTool({ kind: 'sea' })}>
            <span className="swatch sea" />
            Sea
          </button>
          <span className="tool-gap" />
          <button className={`tool${tool.kind === 'fog' ? ' on' : ''}`} onClick={() => setTool({ kind: 'fog' })}>
            <span className="swatch" style={{ background: `linear-gradient(${FOG_GRAD[0]}, ${FOG_GRAD[1]})` }} />
            Fog
          </button>
          <button className={`tool${tool.kind === 'number' ? ' on' : ''}`} onClick={() => setTool({ kind: 'number', number: 6 })}>
            <span className="swatch num">8</span>
            Numbers
          </button>
          <button className={`tool${tool.kind === 'harbor' ? ' on' : ''}`} onClick={() => setTool({ kind: 'harbor', resource: null })}>
            <span className="swatch num">3:1</span>
            Harbors
          </button>
          <button className="tool" onClick={undo} disabled={!history.current.length}>
            <span className="swatch num">↶</span>
            Undo
          </button>
        </div>
        <div className="tool-hint">
          {tool.kind === 'terrain' && (tool.terrain === 'random' ? 'Random tiles are dealt a fair mix of the five resources each game. Drag to paint.' : `Drag to paint ${TERRAIN_NAMES[tool.terrain].toLowerCase()} tiles.`)}
          {tool.kind === 'sea' && 'Drag to turn land back into sea.'}
          {tool.kind === 'fog' && 'Drag over tiles to hide them in fog, or to clear it. Roads uncover the fogged tiles they touch, even at a corner.'}
          {tool.kind === 'number' && (
            <span className="pill-row">
              <span>Tap a tile to give it:</span>
              {NUMBERS.map((n) => (
                <button key={n} className={`pill num${tool.number === n ? ' on' : ''}${n === 6 || n === 8 ? ' hot' : ''}`} onClick={() => setTool({ kind: 'number', number: n })}>
                  {n}
                </button>
              ))}
              <button className={`pill${tool.number === null ? ' on' : ''}`} onClick={() => setTool({ kind: 'number', number: null })}>
                Auto
              </button>
            </span>
          )}
          {tool.kind === 'harbor' && (
            <span className="pill-row">
              <span>Tap a dashed coast to place:</span>
              <button className={`pill${tool.resource === null ? ' on' : ''}`} onClick={() => setTool({ kind: 'harbor', resource: null })}>
                3:1
              </button>
              {RESOURCES.map((r) => (
                <button key={r} className={`pill res${tool.resource === r ? ' on' : ''}`} onClick={() => setTool({ kind: 'harbor', resource: r })} title={`${r} 2:1`}>
                  <ResIcon r={r} /> 2:1
                </button>
              ))}
              <button className={`pill${tool.resource === 'remove' ? ' on' : ''}`} onClick={() => setTool({ kind: 'harbor', resource: 'remove' })}>
                Remove
              </button>
            </span>
          )}
        </div>
      </section>

      <div className="maker-main">
        <div className="card maker-canvas">
          <svg
            viewBox={box}
            className={`maker-grid tool-${tool.kind}`}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={up}
          >
            <defs>
              {Object.entries(TERRAIN_GRAD).map(([t, [a, b]]) => (
                <linearGradient key={t} id={`mk-${t}`} x1="0" y1="0" x2="0.3" y2="1">
                  <stop offset="0" stopColor={a} />
                  <stop offset="1" stopColor={b} />
                </linearGradient>
              ))}
              <linearGradient id="mk-random" x1="0" y1="0" x2="0.3" y2="1">
                <stop offset="0" stopColor="#c9dcc0" />
                <stop offset="1" stopColor="#9fbb93" />
              </linearGradient>
            </defs>
            {map.cells.map((line, row) =>
              line.map((cell, col) => {
                const c = centre(row, col);
                return (
                  <g key={`${row},${col}`} data-cell={`${row},${col}`} className={cell ? `mk-land${cell.fog ? ' fogged' : ''}` : 'mk-sea'}>
                    <polygon points={hexPoints(row, col)} fill={cell ? `url(#mk-${cell.terrain})` : undefined} />
                    {cell && cell.terrain !== 'random' && (
                      <g transform={`translate(${c.x},${c.y - (cell.number !== null || cell.terrain === 'gold' ? 12 : 0)}) scale(0.5)`} className="art">
                        <TerrainArt terrain={cell.terrain} />
                      </g>
                    )}
                    {cell?.terrain === 'random' && (
                      <text x={c.x} y={c.y - (cell.number !== null ? 10 : -6)} className="mk-q">
                        ?
                      </text>
                    )}
                    {cell?.fog && <polygon points={hexPoints(row, col, 0.96)} className="mk-fog" />}
                    {cell && (cell.number !== null || cell.terrain === 'gold') && (
                      <g className="mk-token">
                        <circle cx={c.x} cy={c.y + 13} r={11} />
                        <text x={c.x} y={c.y + 17} className={(cell.number ?? 6) === 6 || cell.number === 8 ? 'hot' : ''}>
                          {cell.terrain === 'gold' ? 6 : cell.number}
                        </text>
                        <title>{pips(cell.terrain === 'gold' ? 6 : cell.number)} in 36</title>
                      </g>
                    )}
                  </g>
                );
              }),
            )}
            {map.harbors.map((h) => {
              const a = corner(h.row, h.col, h.side);
              const b = corner(h.row, h.col, (h.side + 1) % 6);
              const c = centre(h.row, h.col);
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              const out = { x: mx + (mx - c.x) * 0.55, y: my + (my - c.y) * 0.55 };
              return (
                <g key={`h${h.row},${h.col},${h.side}`} className="mk-harbor">
                  <line x1={a.x} y1={a.y} x2={out.x} y2={out.y} />
                  <line x1={b.x} y1={b.y} x2={out.x} y2={out.y} />
                  <g transform={`translate(${out.x},${out.y}) scale(0.85)`}>
                    <HarborBadge resource={h.resource} />
                  </g>
                </g>
              );
            })}
            {tool.kind === 'harbor' &&
              spots.map((sp) => {
                const a = corner(sp.row, sp.col, sp.side);
                const b = corner(sp.row, sp.col, (sp.side + 1) % 6);
                return (
                  <g key={`s${sp.row},${sp.col},${sp.side}`} className="mk-spot" data-spot={`${sp.row},${sp.col},${sp.side}`} onClick={() => tapHarbor(sp)}>
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="hit" />
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="dash" />
                  </g>
                );
              })}
          </svg>
          {note && <p className="maker-note" role="status">{note}</p>}
        </div>

        <aside className="card maker-side">
          <h3>Your map</h3>
          <p className="maker-stats">
            <b>{land.length}</b> tiles{fogCount ? `, ${fogCount} in fog` : ''}. Fits up to <b>{playersFor(land.length)}</b> players.
            <br />
            {map.harbors.length ? `${map.harbors.length} harbors painted.` : 'No harbors painted: they’re spread round the coast each game.'}
          </p>
          {problems.length ? (
            <ul className="maker-problems">
              {problems.map((p) => (
                <li key={p}>⚠ {p}</li>
              ))}
            </ul>
          ) : (
            <p className="maker-ready">
              <Icon name="check" small /> Ready to play, {map.minPlayers === map.maxPlayers ? map.minPlayers : `${map.minPlayers}–${map.maxPlayers}`} players.
            </p>
          )}
          {error && <div className="error">{error}</div>}

          {room ? (
            <button className="primary big" disabled={!!problems.length || !isHost} onClick={useInRoom} title={isHost ? undefined : 'Only the host picks the map'}>
              Use in room {room.code}
            </button>
          ) : (
            <button className="primary big" disabled={!!problems.length} onClick={playWithBots}>
              <Icon name="bot" small /> Play it with {players - 1} bots
            </button>
          )}

          <label className="maker-code">
            Share code <small className="muted">Friends paste it under Map maker in the room settings.</small>
            <span className="row">
              <input readOnly value={code} onFocus={(e) => e.target.select()} aria-label="Share code" />
              <button onClick={copy}>
                <Icon name={copied ? 'check' : 'copy'} small /> {copied ? 'Copied' : 'Copy'}
              </button>
            </span>
          </label>
          <button onClick={save}>Save in this browser</button>

          <h3>Open</h3>
          <span className="row">
            <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste a map code" aria-label="Map code to open" />
            <button disabled={!paste.trim()} onClick={() => load(decodeCustom(paste), 'Opened the map from its code.')}>
              Open
            </button>
          </span>
          <label className="maker-from">
            Start from
            <select value="" onChange={(e) => e.target.value && startFrom(e.target.value as MapId | 'blank')}>
              <option value="">Pick a shape…</option>
              <option value="blank">Blank sea</option>
              {(Object.keys(MAPS) as MapId[]).map((id) => (
                <option key={id} value={id}>
                  {MAPS[id].name}
                </option>
              ))}
            </select>
          </label>
          {saved.length > 0 && (
            <>
              <h3>Saved maps</h3>
              <ul className="saved-maps">
                {saved.map((s) => (
                  <li key={s.name}>
                    <button className="link" onClick={() => load(decodeCustom(s.code), `Opened “${s.name}”.`)}>
                      {s.name}
                    </button>
                    <button className="seat-x" aria-label={`Delete ${s.name}`} onClick={() => setSaved(deleteMap(s.name))}>
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
