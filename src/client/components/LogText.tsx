import { RESOURCES, type Resource } from '@shared/types';
import { RES_NAME } from '@client/lib/resources';
import { ResIcon } from './ResIcon';

const WORD = new RegExp(`(\\+?\\d+ )?\\b(${RESOURCES.join('|')})\\b`, 'g');

/** A resource as a small card picture, with its count on top (e.g. +2 wool). */
function LogCard({ r, count }: { r: Resource; count?: string }) {
  return (
    <span className="log-card" title={`${count ? count + ' ' : ''}${RES_NAME[r]}`}>
      <ResIcon r={r} />
      {count && <b>{count}</b>}
    </span>
  );
}

/** A log line with resource names ("+2 wool", "3 ore") drawn as card pictures. */
export function LogText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    if (m.index! > last) parts.push(text.slice(last, m.index));
    parts.push(<LogCard key={m.index} r={m[2] as Resource} count={m[1]?.trim()} />);
    last = m.index! + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
