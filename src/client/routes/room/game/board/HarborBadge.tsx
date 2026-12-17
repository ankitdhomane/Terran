import type { Resource } from '@shared/types';
import { RES_COLOR, RES_ICON } from '@client/lib/resources';

export function HarborBadge({ resource }: { resource: Resource | null }) {
  return (
    <g>
      <rect x={-17} y={-17} width={34} height={34} rx={8} fill={resource ? RES_COLOR[resource] : '#3b82c4'} stroke="#fff" strokeWidth={2.5} />
      <text y={-1} className="harbor-res">
        {resource ? RES_ICON[resource] : '?'}
      </text>
      <rect x={-15} y={4} width={30} height={12} rx={3} fill="#fff" />
      <text y={13.5} className="harbor-rate">
        {resource ? '2:1' : '3:1'}
      </text>
    </g>
  );
}
