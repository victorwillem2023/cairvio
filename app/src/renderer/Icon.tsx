const PATHS = {
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l4 4',
  board: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z',
  ok: 'M5 12.5l4.500 4.500L19 7.500',
  alert: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8v5M12 16v.2',
  clock: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8v4l3 2',
  down: 'M6 9l6 6 6-6',
  up: 'M12 19V5M6 11l6-6 6 6',
  stop: 'M7 7h10v10H7z',
  terminal: 'M5 8l4 4-4 4M12 16h7',
  read: 'M6 4h12v16H6zM9 9h6M9 13h6',
  change: 'M4 20l4-1L19 8l-3-3L5 16z',
  run: 'M7 5l11 7-11 7z',
  web: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16',
  helper: 'M12 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6M6 19c0-7 12-7 12 0',
  other: 'M12 5v3M12 16v3M5 12h3M16 12h3M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 16 }: { name: IconName; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={PATHS[name]} />
  </svg>
);
