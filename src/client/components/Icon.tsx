export const ICONS: Record<string, React.ReactNode> = {
  leave: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l-4 4 4 4M5 12h11" />,
  fullscreen: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  road: <path d="M5 19L19 5" strokeWidth={4} />,
  village: <path d="M5 20V11l7-7 7 7v9z" />,
  town: <path d="M3 20v-9l5-6 5 6v-2h8v11z" />,
  fortune: <path d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 8.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z" />,
  soundOn: <path d="M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />,
  soundOff: <path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6" />,
  log: <path d="M8 6h12M8 12h12M8 18h12M4 6h0M4 12h0M4 18h0" />,
  recenter: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z" />,
  trade: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  flag: <path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5" />,
  shield: <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />,
  route: <path d="M6 21c0-6 12-4 12-10S12 4 12 3M8 21h0M16 11h0" />,
  bot: <path d="M6 9h12v10H6zM12 5v4M9.5 13h0M14.5 13h0M9 16.5h6M3 13v2M21 13v2" />,
  bank: <path d="M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18" />,
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 20h8" />,
  refresh: <path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5" />,
  map: <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />,
  handshake: <path d="M3 12l4-4 4 2 3-2 7 5M7 8L3 12l5 5 2-1 2 2 2-1 2 1 4-4M10 14l2 2" />,
};

export function Icon({ name, small }: { name: keyof typeof ICONS; small?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={small ? 'icon sm' : 'icon'} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </svg>
  );
}
