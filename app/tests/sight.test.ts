import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Linked, Project, SessionInfo, SessionState } from '../src/shared/types';

Object.assign(globalThis, { window: { cairvio: {} } });
const { Sidebar } = await import('../src/renderer/Sidebar');
const { inSight, note, waitElsewhere } = await import('../src/renderer/sight');

const session = (id: string, project: string, state: SessionState): SessionInfo => ({ id, project, state, title: `Work ${id}`, stages: [] }) as unknown as SessionInfo;
const project = (path: string, name: string): Project => ({ path, name, cairvio: true });
const game = project('/p/jump', 'Jump Game'), trails = project('/p/trails', 'Trails'), maps = project('/p/maps', 'Maps');
const all = [session('one', '/p/jump', 'needs-you'), session('two', '/p/trails', 'needs-you'), session('three', '/p/trails', 'needs-you'), session('four', '/p/maps', 'needs-you'), session('five', '/p/trails', 'working')];
const family: Linked[] = [{ name: 'Trails', repo: 'o/trails', path: '/p/trails', root: true }, { name: 'Maps', repo: 'o/maps', path: '/p/maps' }];
const nothing = () => undefined;
const draw = (open: Project, projects: Project[], linked: Linked[] = [], whole = false, under: Record<string, string> = {}, sessions = all) => renderToStaticMarkup(createElement(Sidebar, {
  projects, project: open, unmade: [], linked, whole, under, onWhole: nothing, sessions, openId: null, place: 'board', onStart: nothing, onLinked: nothing, onProject: nothing, onAdd: nothing, onOpen: nothing, onPage: () => undefined, onShut: nothing, onPlace: nothing, onFind: nothing, onThrow: () => undefined, binned: 0, onBin: () => undefined, onOwn: nothing,
}));

describe('a session that was closed', () => {
  const closed = all.map((s) => (s.id === 'one' || s.id === 'two' ? { ...s, closed: 5 } : s));
  it('stands apart, asks nothing anymore, and can still be opened', () => {
    const page = draw(game, [game, trails, maps], [], false, {}, closed);
    expect(page).not.toContain('Needs you');
    expect(page).toMatch(/<details class="shut"><summary>.*Closed<span>1<\/span><\/summary>.*Work one/);
    expect(page).not.toContain('Close “Work one”');
    expect(page).toMatch(/Trails<small class="amber">1 waits for you/);
  });
  it('has a button of its own for that while it is open', () => {
    expect(draw(game, [game])).toContain('Close “Work one”');
  });
});

describe('two projects stay apart', () => {
  it('lists only the work of the open project, also what needs the person', () => {
    const page = draw(game, [game, trails, maps]);
    expect(page).toContain('Work one');
    for (const other of ['two', 'three', 'four', 'five']) expect(page).not.toContain(`Work ${other}`);
  });
  it('says in the list of projects how much waits in another one, with a dot on its button', () => {
    const page = draw(game, [game, trails, maps]);
    expect(page).toContain('Something waits for you in another project');
    expect(page).toMatch(/Trails<small class="amber">2 wait for you/);
    expect(page).toMatch(/Maps<small class="amber">1 waits for you/);
  });
  it('keeps a repo in reach that was never opened here', () => expect(draw(game, [game])).toMatch(/maps<small class="amber">1 waits for you/));
  it('shows the repos that belong together as one', () => {
    const page = draw(trails, [game, trails, maps], family);
    for (const here of ['two', 'three', 'four', 'five']) expect(page).toContain(`Work ${here}`);
    expect(page).not.toContain('Work one');
    expect([...waitElsewhere(all, '/p/trails', family).keys()]).toEqual(['/p/jump']);
  });
  it('draws the parts of a group as a tree, with what waits in each', () => {
    const page = draw(maps, [game, trails, maps], [...family, { name: 'Gone', repo: 'o/gone', at: 'v1.0.0' }]);
    // the button names the group, whichever part is open
    expect(page).toMatch(/Trails<small>3 parts/);
    expect(page).toMatch(/aria-current="true"[^>]*><span class="name">Maps/);
    expect(page).toMatch(/<span class="name">Trails<small class="">The app<\/small><\/span><span class="amber count" role="img" aria-label="2 wait for you"/);
    expect(page).toMatch(/disabled=""[^>]*><span class="name">Gone<small class="">Not on this computer/);
    expect(draw(trails, [trails, maps], family, true)).toMatch(/aria-current="true"[^>]*>.{0,900}Everything together/);
    expect(draw(game, [game])).not.toContain('Everything together');
  });
  it('counts what waits in a part under its group, and leaves the part out of the list of projects', () => {
    const under = { '/p/maps': '/p/trails' };
    expect([...waitElsewhere(all, '/p/jump', [], under)].map(([at, s]) => [at, s.length])).toEqual([['/p/trails', 3]]);
    const page = draw(game, [game, trails, maps], [], false, under);
    expect(page).toMatch(/Trails<small class="amber">3 wait for you/);
    expect(page).not.toContain('Maps');
  });
  it('a project that isn’t made yet has nothing of another one', () => expect(inSight(all, '', [])).toEqual([]));
});

it('never says that it makes a plan while it changes files', () => {
  const at = (more: Partial<SessionInfo>) => note({ ...session('one', '/p/jump', 'working'), ...more });
  expect(at({})).toBe('Making a plan');
  expect(at({ loose: true })).toBe('Building');
  expect(at({ loose: true, stages: ['plan', 'build', 'check', 'commit'] })).toBe('Building');
  expect(at({ loose: true, stages: ['plan', 'build', 'check'] })).toBe('Checked');
  expect(at({ loose: true, state: 'quiet', stages: ['plan', 'build', 'check', 'commit'] })).toBe('Committed');
});
