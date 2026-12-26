const PAGE_LABELS = {
  board: 'On the board',
  studio: 'In Studio',
  paint: 'In Paint',
  sounds: 'In Sounds',
  story: 'In Story',
  characters: 'In Characters',
  balance: 'In Balance',
  architecture: 'In Architecture',
  goes: 'In How it goes',
  ideas: 'In How it works',
  brand: 'In Brand',
  collection: 'In Collection',
  docs: 'In Docs',
  storm: 'On the ideas board',
  scripts: 'In Scripts',
  allow: 'In What it may do',
  settings: 'In Settings',
  project: 'On the project page',
  start: 'Starting the project',
} as const;

/** Any project page in the window. */
export type PageWhere = keyof typeof PAGE_LABELS;

/** Where the person is right now, so the floating list knows when to show and what to say for “You”. */
export type WhoPlace =
  | { kind: 'none' }
  | { kind: 'new' }
  | { kind: 'session' }
  | { kind: 'page'; where: PageWhere };

/** Turns the current project, session and page into one place value. */
export const placeNow = (projectPath: string, openId: string | null, where: PageWhere): WhoPlace =>
  !projectPath ? { kind: 'new' } : openId ? { kind: 'session' } : { kind: 'page', where };

/** Whether the floating Working together list should show here: on every real project page except a talk or a page that already mounts its own list. */
export const showWhoOverlay = (place: WhoPlace, pageHasOwnPanel: boolean): boolean =>
  !pageHasOwnPanel && place.kind === 'page';

/** Plain-English line for “You” on the current screen. */
export function youWhere(place: WhoPlace): string {
  if (place.kind === 'session') return 'In a talk';
  if (place.kind === 'new') return 'Starting a project';
  if (place.kind === 'page') return PAGE_LABELS[place.where] ?? 'Here, on this page';
  return 'Here, on this page';
}

/** Storage key shared by the map and every other page for whether the list is folded to faces only. */
export const WHO_FOLD_KEY = 'who-panel';

/** Minimal storage shape so fold persistence works in both the window and unit tests. */
export interface FoldStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const defaultStorage = (): FoldStorage | null => {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
};

/** Reads whether the Working together list is folded to faces only. */
export const readWhoFold = (storage: FoldStorage | null = defaultStorage()): boolean => {
  try { return storage?.getItem(WHO_FOLD_KEY) === 'small'; } catch { return false; }
};

/** Saves whether the Working together list is folded, so every page and the next launch keep it. */
export const writeWhoFold = (folded: boolean, storage: FoldStorage | null = defaultStorage()): void => {
  try { storage?.setItem(WHO_FOLD_KEY, folded ? 'small' : 'wide'); } catch { /* ignore private or full storage */ }
};

/** Shared fold state so folding on one page stays folded on every other page (including the map). */
export function createWhoFoldStore(storage?: FoldStorage | null) {
  const box = () => (storage === undefined ? defaultStorage() : storage);
  let folded = readWhoFold(box());
  const listeners = new Set<() => void>();
  const notify = () => { for (const fn of listeners) fn(); };
  const set = (next: boolean) => {
    if (next === folded) return;
    folded = next;
    writeWhoFold(next, box());
    notify();
  };
  const sync = () => {
    const now = readWhoFold(box());
    if (now === folded) return;
    folded = now;
    notify();
  };
  return {
    get: () => folded,
    set,
    toggle: () => set(!folded),
    sync,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}

/** The window's shared fold state for Working together. */
export const whoFold = createWhoFoldStore();

/** Counts page-owned Working together panels (such as on the map) so the floating list never doubles them. */
export function createPanelCount() {
  let count = 0;
  const listeners = new Set<() => void>();
  const notify = () => { for (const fn of listeners) fn(); };
  return {
    get: () => count > 0,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    enter: () => {
      count++;
      notify();
      let left = false;
      return () => { if (left) return; left = true; count = Math.max(0, count - 1); notify(); };
    },
  };
}

/** Tracks whether the open page mounts its own Working together list. */
export const ownWhoPanel = createPanelCount();
