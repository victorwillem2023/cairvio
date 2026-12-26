import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  createPanelCount,
  createWhoFoldStore,
  placeNow,
  readWhoFold,
  showWhoOverlay,
  WHO_FOLD_KEY,
  writeWhoFold,
  youWhere,
  type FoldStorage,
  type WhoPlace,
} from '../src/renderer/who-where';
import type { Where } from '../src/renderer/Sidebar';

function memoryStorage(initial: Record<string, string> = {}): FoldStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key]! : null),
    setItem: (key, value) => { data[key] = value; },
  };
}

describe('where the floating Working together list shows', () => {
  const pages: Where[] = [
    'board', 'studio', 'paint', 'sounds', 'architecture', 'goes', 'project', 'brand', 'story',
    'characters', 'balance', 'ideas', 'collection', 'docs', 'storm', 'scripts', 'allow', 'settings', 'start',
  ];

  it('shows on every real project page when the page does not mount its own panel', () => {
    for (const where of pages) {
      expect(showWhoOverlay({ kind: 'page', where }, false), where).toBe(true);
    }
  });

  it('stays hidden in a talk (chat/prompt window) and when no real project is open', () => {
    expect(showWhoOverlay({ kind: 'session' }, false)).toBe(false);
    expect(showWhoOverlay({ kind: 'session' }, true)).toBe(false);
    expect(showWhoOverlay({ kind: 'new' }, false)).toBe(false);
    expect(showWhoOverlay({ kind: 'none' }, false)).toBe(false);
  });

  it('stays hidden when the page already mounts its own panel (such as PartMap)', () => {
    expect(showWhoOverlay({ kind: 'page', where: 'project' }, true)).toBe(false);
    expect(showWhoOverlay({ kind: 'page', where: 'board' }, true)).toBe(false);
  });

  it('derives the current place from project path, open session id, and page', () => {
    expect(placeNow('', null, 'board')).toEqual({ kind: 'new' });
    expect(placeNow('', 's1', 'board')).toEqual({ kind: 'new' });
    expect(placeNow('/proj', 's1', 'board')).toEqual({ kind: 'session' });
    expect(placeNow('/proj', null, 'studio')).toEqual({ kind: 'page', where: 'studio' });
    expect(placeNow('/proj', null, 'project')).toEqual({ kind: 'page', where: 'project' });
  });
});

describe('plain-English labels for You on each screen', () => {
  it('names every Cairvio page clearly', () => {
    const expected: Record<Where, string> = {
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
    };
    for (const [where, label] of Object.entries(expected) as [Where, string][]) {
      expect(youWhere({ kind: 'page', where }), where).toBe(label);
    }
  });

  it('handles talks, unmade projects, empty state, and unknown pages', () => {
    expect(youWhere({ kind: 'session' })).toBe('In a talk');
    expect(youWhere({ kind: 'new' })).toBe('Starting a project');
    expect(youWhere({ kind: 'none' })).toBe('Here, on this page');
    expect(youWhere({ kind: 'page', where: 'unknown' as Where } as WhoPlace)).toBe('Here, on this page');
  });
});

describe('fold state persistence and cross-page sync', () => {
  it('reads and writes the shared storage key safely', () => {
    const box = memoryStorage();
    expect(readWhoFold(box)).toBe(false);
    expect(readWhoFold(null)).toBe(false);
    writeWhoFold(true, box);
    expect(box.data[WHO_FOLD_KEY]).toBe('small');
    expect(readWhoFold(box)).toBe(true);
    writeWhoFold(false, box);
    expect(box.data[WHO_FOLD_KEY]).toBe('wide');
    expect(readWhoFold(box)).toBe(false);
  });

  it('keeps subscribers on different pages in sync when folded or unfolded', () => {
    const box = memoryStorage({ [WHO_FOLD_KEY]: 'small' });
    const store = createWhoFoldStore(box);
    expect(store.get()).toBe(true);

    const onBoard = vi.fn();
    const onMap = vi.fn();
    const offBoard = store.subscribe(onBoard);
    store.subscribe(onMap);

    // Unfolding on the map updates Board and persists 'wide'
    store.toggle();
    expect(store.get()).toBe(false);
    expect(box.data[WHO_FOLD_KEY]).toBe('wide');
    expect(onBoard).toHaveBeenCalledTimes(1);
    expect(onMap).toHaveBeenCalledTimes(1);

    // Setting the same state is a no-op
    store.set(false);
    expect(onBoard).toHaveBeenCalledTimes(1);

    // External storage change is picked up via sync()
    box.data[WHO_FOLD_KEY] = 'small';
    store.sync();
    expect(store.get()).toBe(true);
    expect(onBoard).toHaveBeenCalledTimes(2);
    expect(onMap).toHaveBeenCalledTimes(2);

    // Unsubscribed listener stops receiving updates
    offBoard();
    store.toggle();
    expect(store.get()).toBe(false);
    expect(onBoard).toHaveBeenCalledTimes(2);
    expect(onMap).toHaveBeenCalledTimes(3);
  });

  it('never throws if storage refuses reads or writes', () => {
    const broken: FoldStorage = {
      getItem: () => { throw Error('denied'); },
      setItem: () => { throw Error('quota'); },
    };
    const store = createWhoFoldStore(broken);
    expect(store.get()).toBe(false);
    expect(() => store.toggle()).not.toThrow();
    expect(store.get()).toBe(true);
  });
});

describe('page-owned panel counter', () => {
  it('tracks mounts and idempotent cleanups so PartMap never doubles the panel', () => {
    const panels = createPanelCount();
    const seen: boolean[] = [];
    panels.subscribe(() => seen.push(panels.get()));

    expect(panels.get()).toBe(false);
    const leaveFirst = panels.enter();
    expect(panels.get()).toBe(true);

    const leaveSecond = panels.enter();
    leaveFirst();
    expect(panels.get()).toBe(true);
    // calling cleanup twice does nothing extra
    leaveFirst();
    expect(panels.get()).toBe(true);

    leaveSecond();
    expect(panels.get()).toBe(false);
    expect(seen).toEqual([true, true, true, false]);
  });
});

describe('floating panel layout clearance', () => {
  it('reserves right-side room inside .pagehere .scroll so the floating panel does not overlap page content', () => {
    const css = readFileSync(new URL('../src/renderer/whopanel.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.place:has\(\.whopanel\.floating:not\(\.small\)\)[^\n]*\.pagehere \.scroll\s*\{\s*padding-right:/);
    expect(css).toMatch(/\.place:has\(\.whopanel\.floating\.small\)[^\n]*\.pagehere \.scroll\s*\{\s*padding-right:/);
  });
});
