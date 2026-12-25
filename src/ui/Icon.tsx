const PATHS = {
  sell: 'M4 10h16l1 8H3zM6 10l1-5h10l1 5M8 13h.01M12 13h.01M16 13h.01M3 18v2h18v-2',
  queue: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4.5 18h1',
  tables: 'M3 8h18M5 8l1.5 12M19 8l-1.5 12M6 14h12M9 8V4h6v4',
  delivery: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M5 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  navigate: 'M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  pin: 'M9 4h6M10 4v6l-3 3.5V15h10v-1.5L14 10V4M12 15v5',
  phone: 'M5 4h4l1.5 4.5L8 10a12 12 0 0 0 6 6l1.5-2.5L20 15v4a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4z',
  locate: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12M12 2v4M12 18v4M2 12h4M18 12h4',
  scooter: 'M6 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M18 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8.5 17H13l3-9h-3M15 11l3 3.5M4 13h6V8H4z',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5',
  turn: 'M9 14L4 9l5-5M4 9h9a6 6 0 0 1 6 6v5',
  uturn: 'M6 20V9a5 5 0 0 1 10 0v9M12 14l4 4 4-4',
  roundabout: 'M12 21v-5M12 6a5 5 0 1 0 5 5M14 8l3 3 3-3',
  down: 'M6 9l6 6 6-6',
  more: 'M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  up: 'M12 19V5M6 11l6-6 6 6',
  menu: 'M5 11h14l-2 10H7zM7.5 11V6M10.5 11V3M13.5 11V4M16.5 11V6.5',
  members: 'M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5M16 4.5a4 4 0 0 1 0 7M18.5 15c2.2.7 3.5 2.4 3.5 5',
  reports: 'M4 20h16M6 20v-6h3v6M11 20V9h3v11M16 20V4h3v16',
  receipt: 'M6 3v18l2-1.5 2 1.5 2-1.5 2 1.5 2-1.5 2 1.5V3zM9 8h6M9 12h6',
  tag: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01',
  refund: 'M9 14l-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-3',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5',
  pause: 'M8 5v14M16 5v14',
  minus: 'M5 12h14',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8z',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4.5l2.5 1.5',
  back: 'M20 12H5M11 6l-6 6 6 6',
  next: 'M4 12h15M13 6l6 6-6 6',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20.5c0-4 3.3-6 7.5-6s7.5 2 7.5 6',
  upload: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M4 14v5.5h16V14',
  recall: 'M4 12a8 8 0 1 0 3-6.2L4 8M4 4v4h4M12 8v4l3 2',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-6' }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}><path d={PATHS[name]} /></svg>
  );
}
