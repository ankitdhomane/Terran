import { useEffect, useMemo } from 'react';
import { PLAYER_COLORS, type Player } from '@shared/types';
import { Avatar } from '@client/components/Avatar';

const PIECES = 90;

/**
 * The moment a game ends: the winner's picture with a crown, their name, and confetti poppers from
 * both bottom corners. Tap anywhere (or wait a few seconds) to go on to the results.
 */
export function WinCelebration({ winner, points, you, onDone }: { winner: Player; points: number; you: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 5200);
    return () => clearTimeout(t);
  }, [onDone]);
  // Each piece gets its own launch angle, speed, spin and colour; worked out once.
  const confetti = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => {
        const left = i % 2 === 0;
        const angle = ((10 + Math.random() * 40) * Math.PI) / 180; // from straight up, leaning towards the middle
        const dist = 55 + Math.random() * 45;
        return {
          left,
          dx: Math.sin(angle) * dist * (left ? 1 : -1), // vw
          dy: -Math.cos(angle) * dist, // vh
          spin: (Math.random() - 0.5) * 1440,
          delay: Math.random() * 450,
          color: i % 3 === 0 ? winner.color : PLAYER_COLORS[i % PLAYER_COLORS.length],
          w: 6 + Math.random() * 6,
          round: Math.random() < 0.3,
        };
      }),
    [winner.color],
  );
  return (
    <div className="win-celebration" onClick={onDone} role="dialog" aria-label={`${winner.name} wins`}>
      <div className="confetti" aria-hidden>
        {confetti.map((c, i) => (
          <i
            key={i}
            className={c.left ? 'from-left' : 'from-right'}
            style={
              {
                '--dx': `${c.dx}vw`,
                '--dy': `${c.dy}vh`,
                '--spin': `${c.spin}deg`,
                '--c': c.color,
                width: `${c.w}px`,
                height: `${c.round ? c.w : c.w * 1.8}px`,
                borderRadius: c.round ? '50%' : '2px',
                animationDelay: `${c.delay}ms`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="win-card" style={{ '--pc': winner.color } as React.CSSProperties}>
        <div className="win-avatar">
          <svg className="crown" viewBox="0 0 64 40" aria-hidden>
            <path d="M4 36 L8 10 L22 24 L32 4 L42 24 L56 10 L60 36 Z" fill="#facc15" stroke="#a16207" strokeWidth="2.5" strokeLinejoin="round" />
            <rect x="4" y="32" width="56" height="6" rx="2" fill="#eab308" stroke="#a16207" strokeWidth="2" />
            <circle cx="32" cy="4" r="3.5" fill="#ef4444" />
            <circle cx="8" cy="10" r="3" fill="#3b82f6" />
            <circle cx="56" cy="10" r="3" fill="#3b82f6" />
          </svg>
          <Avatar name={winner.name} color={winner.color} size={120} />
        </div>
        <h2>{winner.id === you ? 'You win!' : `${winner.name} wins!`}</h2>
        <p>{points} points</p>
        <small className="muted">Tap to see the results</small>
      </div>
    </div>
  );
}
