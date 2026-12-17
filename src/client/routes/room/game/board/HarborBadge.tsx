import type { Resource } from '@shared/types';
import { RES_ART } from '@client/art/artwork';

/** A harbor: a white tag with the resource it trades (or "any") and its rate. */
export function HarborBadge({ resource }: { resource: Resource | null }) {
  return (
    <g>
      <rect x={-16} y={-18} width={32} height={36} rx={8} fill="#ffffff" />
      {resource ? (
        <g transform="translate(0,-5) scale(0.42)" dangerouslySetInnerHTML={{ __html: RES_ART[resource] }} />
      ) : (
        <text y={0} className="harbor-any">
          ?
        </text>
      )}
      <text y={14} className="harbor-rate">
        {resource ? '2:1' : '3:1'}
      </text>
    </g>
  );
}
