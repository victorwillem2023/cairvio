import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Linked, Project, SessionInfo, SessionState } from '../src/shared/types';

Object.assign(globalThis, { window: { cairvio: {} } });
const { Sidebar } = await import('../src/renderer/Sidebar');
const { inSight, waitElsewhere } = await import('../src/renderer/sight');

const session = (id: string, project: string, state: SessionState): SessionInfo => ({ id, project, state, title: `Work ${id}`, stages: [] }) as unknown as SessionInfo;
const project = (path: string, name: string): Project => ({ path, name, cairvio: true });
const game = project('/p/jump', 'Jump Game'), trails = project('/p/trails', 'Trails'), maps = project('/p/maps', 'Maps');
const all = [session('one', '/p/jump', 'needs-you'), session('two', '/p/trails', 'needs-you'), session('three', '/p/trails', 'needs-you'), session('four', '/p/maps', 'needs-you'), session('five', '/p/trails', 'working')];
const family: Linked[] = [{ name: 'Trails', repo: 'o/trails', path: '/p/trails', root: true }, { name: 'Maps', repo: 'o/maps', path: '/p/maps' }];
const nothing = () => undefined;
const draw = (open: Project, projects: Project[], linked: Linked[] = []) => renderToStaticMarkup(createElement(Sidebar, {
  projects, project: open, unmade: [], linked, sessions: all, openId: null, place: 'board', onStart: nothing, onLinked: nothing, onProject: nothing, onAdd: nothing, onOpen: nothing, onPlace: nothing, onFind: nothing, onOwn: nothing,
}));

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
  it('a project that isn’t made yet has nothing of another one', () => expect(inSight(all, '', [])).toEqual([]));
});
