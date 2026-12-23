const PATHS = {
  sell: 'M4 10h16l1 8H3zM6 10l1-5h10l1 5M8 13h.01M12 13h.01M16 13h.01M3 18v2h18v-2',
  queue: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4.5 18h1',
  menu: 'M5 11h14l-2 10H7zM7.5 11V6M10.5 11V3M13.5 11V4M16.5 11V6.5',
  reports: 'M4 20h16M6 20v-6h3v6M11 20V9h3v11M16 20V4h3v16',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5',
  pause: 'M8 5v14M16 5v14',
  recall: 'M4 12a8 8 0 1 0 3-6.2L4 8M4 4v4h4M12 8v4l3 2',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-6' }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}><path d={PATHS[name]} /></svg>
  );
}
