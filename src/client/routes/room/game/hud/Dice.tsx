import type { OmenFace } from '@shared/types';
import { OmenDie } from '../frontier/FrontierBar';
export const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

export function Die({ n, red }: { n: number | null; red?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={`die ${red ? 'red' : ''}`}>
      <rect x={4} y={4} width={92} height={92} rx={20} className="die-face" />
      {n ? PIPS[n].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={n === 1 ? 12 : 9.5} className="die-pip" />) : <text x={50} y={66} className="die-q">?</text>}
    </svg>
  );
}

/** The dice: two white dice in Classic; in Frontier the smaller Omen die, then red, then white. */
export function Dice({ dice, rollKey, canRoll, onRoll, omen }: { dice: [number, number] | null; rollKey: string; canRoll: boolean; onRoll: () => void; omen?: OmenFace | null }) {
  return (
    <button className={`dice ${canRoll ? 'can-roll' : ''}`} disabled={!canRoll} onClick={onRoll} title={canRoll ? 'Roll the dice' : 'Last roll'}>
      <span className="dice-pair" key={dice ? rollKey : 'none'}>
        {omen !== undefined && <OmenDie face={dice ? omen : null} />}
        {/* The red die only matters in Frontier (it decides Guild card draws); Classic rolls two white dice. */}
        <Die n={dice?.[1] ?? null} red={omen !== undefined} />
        <Die n={dice?.[0] ?? null} />
      </span>
    </button>
  );
}
