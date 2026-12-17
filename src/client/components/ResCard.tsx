import type { Resource } from '@shared/types';
import { RES_COLOR, RES_NAME } from '@client/lib/resources';
import { ResIcon } from './ResIcon';

/** A resource drawn as a playing card, with an optional count badge. */
export function ResCard(p: { r: Resource; count?: number; small?: boolean; dim?: boolean; onClick?: () => void; disabled?: boolean; title?: string; slot?: string }) {
  const body = (
    <>
      <span className="rc-icon">
        <ResIcon r={p.r} />
      </span>
      {p.count !== undefined && <b className="rc-count">{p.count}</b>}
    </>
  );
  const cls = `rescard ${p.small ? 'small' : ''} ${p.dim ? 'dim' : ''}`;
  const style = { '--rc': RES_COLOR[p.r] } as React.CSSProperties;
  return p.onClick ? (
    <button type="button" className={cls} style={style} onClick={p.onClick} disabled={p.disabled} title={p.title ?? RES_NAME[p.r]}>
      {body}
    </button>
  ) : (
    <span className={cls} style={style} title={p.title ?? RES_NAME[p.r]} data-hand-res={p.slot}>
      {body}
    </span>
  );
}
