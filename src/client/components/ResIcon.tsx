import type { Card } from '@shared/types';
import { CARD_ART } from '@client/art/artwork';

/** The illustrated picture of a resource, as an inline SVG. */
export function ResIcon({ r, className = 'res-svg' }: { r: Card; className?: string }) {
  return (
    <svg className={className} viewBox="-25 -25 50 50" aria-hidden="true">
      <g dangerouslySetInnerHTML={{ __html: CARD_ART[r] }} />
    </svg>
  );
}

/** The same picture as an SVG string, for effects that build DOM by hand. */
export const resIconMarkup = (r: Card) =>
  `<svg class="res-svg" viewBox="-25 -25 50 50" aria-hidden="true">${CARD_ART[r]}</svg>`;
