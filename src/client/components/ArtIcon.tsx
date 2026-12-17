import type { FortuneType } from '@shared/types';
import { FORTUNE_ART, LOGO_MARK } from '@client/art/artwork';

/** The illustrated picture of a Fortune card. */
export function FortuneIcon({ card }: { card: FortuneType }) {
  return (
    <svg
      className="fortune-svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g dangerouslySetInnerHTML={{ __html: FORTUNE_ART[card] }} />
    </svg>
  );
}

/** Terran's hex mark, used beside the name. */
export function LogoMark({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-25 -25 50 50" aria-hidden="true" className="logo-mark">
      <g dangerouslySetInnerHTML={{ __html: LOGO_MARK }} />
    </svg>
  );
}
