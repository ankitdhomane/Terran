import { isLight } from '@client/lib/color';

/** Coloured round badge with a player's initial. */
export function Avatar(p: { name: string; color: string; size?: number }) {
  const size = p.size ?? 36;
  return (
    <span className="avatar" style={{ background: p.color, color: isLight(p.color) ? '#0f172a' : '#fff', width: size, height: size, fontSize: size * 0.45 }}>
      {p.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
