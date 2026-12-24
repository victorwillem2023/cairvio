const PATHS = {
  plus: 'M12 5v14M5 12h14',
  less: 'M5 12h14',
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
  back: 'M15 5l-7 7 7 7',
  reload: 'M19 12a7 7 0 1 1-2-5M19 4v4h-4',
  close: 'M6 6l12 12M18 6L6 18',
  point: 'M5 4l14 6-6 2.500L10.500 19z',
  app: 'M4 5h16v14H4zM4 9h16',
  docs: 'M5 5h6c1 0 1 1 1 1v13s0-1-1-1H5zM19 5h-6c-1 0-1 1-1 1v13s0-1 1-1h6z',
  right: 'M5 12h14M13 6l6 6-6 6',
  shape: 'M4 5h6v5H4zM14 5h6v5h-6zM9 15h6v5H9zM7 10v2.500h10V10M12 12.500V15',
  collection: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  pen: 'M4 17c3.500-9 7-10 6.500-4s2.500 5.500 4.500 0 4-5 5-2.500',
  tale: 'M5 5h14v10h-7l-4 4v-4H5zM8.500 9h7M8.500 12h4',
  studio: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3M4 21h16',
  phone: 'M8 3h8v18H8zM11 18h2',
  pause: 'M9 6v12M15 6v12',
  pin: 'M12 21c-4-5-6-8-6-11a6 6 0 0 1 12 0c0 3-2 6-6 11M12 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10',
  light: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400',
  settings: 'M4 7h9M17 7h3M15 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4M4 17h3M11 17h9M9 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  talk: 'M4 5h16v11H9l-5 4z',
  start: 'M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z',
  grow: 'M4 18l5-6 4 3 7-9M15 6h5v5',
  more: 'M6 12v.1M12 12v.1M18 12v.1',
  bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5',
  folder: 'M4 6h6l2 2h8v11H4z',
  goes: 'M4 13h4l2.500-7 3.500 12 2.500-5H20',
  area: 'M5 5h3M11 5h3M17 5h2v2M19 10v3M19 16v3h-2M14 19h-3M8 19H5v-2M5 14v-3M5 8V5',
  rub: 'M9 19l-5-5 9-9 6 6-8 8zM9 19h11M8.500 9.500l6 6',
  fill: 'M5 12l7-7 7 7-7 7zM5 12h14M20 17v3',
  take: 'M4 20l1-4 8-8 3 3-8 8zM12 7l5 5M15 8l2-3a1.500 1.500 0 0 1 2 2l-3 2',
  sound: 'M5 10v4h3l4 4V6l-4 4zM15.500 9a4.500 4.500 0 0 1 0 6',
  mute: 'M5 10v4h3l4 4V6l-4 4zM15.500 9.500l4 5M19.500 9.500l-4 5',
  ear: 'M5 14v-2a7 7 0 0 1 14 0v2M5 14h3v5H5zM16 14h3v5h-3z',
  see: 'M3 12c4-7 14-7 18 0-4 7-14 7-18 0M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  unseen: 'M3 12c4-7 14-7 18 0-4 7-14 7-18 0M5 19L19 5',
  other: 'M12 5v3M12 16v3M5 12h3M16 12h3M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  data: 'M5 7a7 3 0 1 0 14 0a7 3 0 1 0-14 0M5 7v10a7 3 0 0 0 14 0V7M5 12a7 3 0 0 0 14 0',
  person: 'M12 4a3.500 3.500 0 1 0 0 7a3.500 3.500 0 1 0 0-7M5 20c0-8 14-8 14 0',
  pad: 'M8 7h8a5 5 0 0 1 5 5v2a3 3 0 0 1-5.500 1.500h-7A3 3 0 0 1 3 14v-2a5 5 0 0 1 5-5M8 10v4M6 12h4M16 12v.1',
  fork: 'M12 20v-6M12 14C12 9 6 11 6 5M12 14C12 9 18 11 18 5M3.500 7.500L6 5l2.500 2.500M15.500 7.500L18 5l2.500 2.500',
} as const;

export type IconName = keyof typeof PATHS;

/** The same picture inside text that is made as html. */
export const iconHtml = (name: IconName, size = 13) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[name]}"/></svg>`;

export const Icon = ({ name, size = 16 }: { name: IconName; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={PATHS[name]} />
  </svg>
);
