import type { Resource } from '@shared/types';
import { RES_ART } from '@client/art/artwork';

/** A harbor: a white tag with the resource it trades (or "any") and its rate. */
export function HarborBadge({ resource }: { resource: Resource | null }) {
  return (
    <g>
      <rect x={-19} y={-21} width={38} height={42} rx={9} fill="#ffffff" stroke="#cbd5e1" strokeWidth={1} />
      {resource ? (
        <g transform="translate(0,-6) scale(0.5)" dangerouslySetInnerHTML={{ __html: RES_ART[resource] }} />
      ) : (
        <text y={0} className="harbor-any">
          ?
        </text>
      )}
      <text y={16} className="harbor-rate">
        {resource ? '2:1' : '3:1'}
      </text>
    </g>
  );
}
