import type { Guild } from '@shared/types';

/** Simple line icons for the three guilds: a book, a pair of scales and a shield. */
export function GuildIcon({ guild }: { guild: Guild }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 24 24" className="fortune-svg" aria-hidden="true">
      {guild === 'learning' && (
        <g {...common}>
          <path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5Z" />
          <path d="M12 6v13" />
        </g>
      )}
      {guild === 'commerce' && (
        <g {...common}>
          <path d="M12 4v16M7 20h10M5 7h14" />
          <path d="M5 7l-3 6a3 3 0 0 0 6 0L5 7ZM19 7l-3 6a3 3 0 0 0 6 0l-3-6Z" />
        </g>
      )}
      {guild === 'order' && (
        <g {...common}>
          <path d="M12 3 4 6v6c0 4.5 3.4 8.4 8 9.5 4.6-1.1 8-5 8-9.5V6l-8-3Z" />
          <path d="m9 12 2 2 4-4" />
        </g>
      )}
    </svg>
  );
}
