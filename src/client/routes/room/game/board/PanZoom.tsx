import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@client/components/Icon';

const MIN = 0.6;
const MAX = 3.5;
const DRAG_START = 8; // pixels a finger must move before a tap turns into a drag

interface View {
  s: number;
  x: number;
  y: number;
}

/**
 * Lets the board be dragged with one finger, pinched with two, and zoomed with the mouse wheel.
 * A short tap still reaches the board, so placing pieces works as before.
 * Zoom buttons (+, −, Fit) do the same for people without a wheel or touch screen.
 */
export function PanZoom({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ start: View; ax: number; ay: number; dist: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);

  // Keeps the board from being pushed off screen: at most a quarter of it can leave the view.
  const clamp = useCallback((v: View): View => {
    const el = box.current;
    if (!el) return v;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const s = Math.min(MAX, Math.max(MIN, v.s));
    const padX = w * 0.25;
    const padY = h * 0.25;
    return { s, x: Math.min(padX, Math.max(w - w * s - padX, v.x)), y: Math.min(padY, Math.max(h - h * s - padY, v.y)) };
  }, []);

  /** Zoom to scale s, keeping the point (px, py) of the box under the same spot. */
  const zoomAt = (from: View, s: number, px: number, py: number): View => {
    const k = Math.min(MAX, Math.max(MIN, s)) / from.s;
    return { s: from.s * k, x: px - (px - from.x) * k, y: py - (py - from.y) * k };
  };

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const begin = () => {
    const pts = [...pointers.current.values()];
    const ax = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const ay = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { start: viewRef.current, ax, ay, dist, moved: gesture.current?.moved ?? false };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 1) gesture.current = null;
    begin();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    const ax = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const ay = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    if (!g.moved) {
      if (pts.length < 2 && Math.hypot(ax - g.ax, ay - g.ay) < DRAG_START) return;
      g.moved = true;
      box.current?.setPointerCapture(e.pointerId);
    }
    let next: View = { ...g.start, x: g.start.x + ax - g.ax, y: g.start.y + ay - g.ay };
    if (pts.length > 1 && g.dist > 0) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      next = zoomAt(next, g.start.s * (d / g.dist), ax, ay);
    }
    setView(clamp(next));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (gesture.current?.moved) swallowClick.current = true;
    if (pointers.current.size) begin(); // one finger lifted from a pinch: carry on dragging with the other
    else gesture.current = null;
  };

  // A drag ends with a click on whatever is under the finger; don't let that place a piece.
  const onClickCapture = (e: React.MouseEvent) => {
    if (swallowClick.current) {
      e.stopPropagation();
      e.preventDefault();
      swallowClick.current = false;
    }
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      setView((v) => clamp(zoomAt(v, v.s * Math.exp(-e.deltaY * 0.0015), p.x, p.y)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    const onResize = () => setView((v) => clamp(v));
    window.addEventListener('resize', onResize);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
    };
  }, [clamp]);

  const moved = view.s !== 1 || view.x !== 0 || view.y !== 0;
  /** Zoom in or out by a step around the middle of the board. */
  const step = (k: number) => {
    const el = box.current;
    if (!el) return;
    setView((v) => clamp(zoomAt(v, v.s * k, el.clientWidth / 2, el.clientHeight / 2)));
  };
  return (
    <div
      ref={box}
      className="panzoom"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
    >
      <div className="panzoom-inner" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}>
        {children}
      </div>
      <div className="zoom-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => step(1.25)} disabled={view.s >= MAX}>
          +
        </button>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => step(0.8)} disabled={view.s <= MIN}>
          −
        </button>
        <button type="button" aria-label="Fit the board" title="Fit the board" onClick={() => setView({ s: 1, x: 0, y: 0 })} disabled={!moved}>
          <Icon name="recenter" small />
        </button>
      </div>
    </div>
  );
}
