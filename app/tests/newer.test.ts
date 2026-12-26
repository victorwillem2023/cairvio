import { expect, it } from 'vitest';
import { notIn } from '../src/engine/newer';
import type { SessionInfo } from '../src/shared/types';

it('names the newest work that isn’t in the project yet', async () => {
  const s = (id: string, more: Partial<SessionInfo> = {}) => ({ id, project: 'p', title: id, updated: 1, stages: [], changes: [{ topic: id }], ...more }) as unknown as SessionInfo;
  const all = [s('me'), s('old'), s('supper', { updated: 5 }), s('saved', { landed: 'main' }), s('merged', { landed: 'abc1234' }), s('kept apart', { landed: 'fff0000', updated: 4 }), s('went on', { landed: 'main', loose: true, updated: 3 }), s('talk', { changes: [] }), s('elsewhere', { project: 'q' }), s('closed', { closed: 2 })];
  const look = (list: SessionInfo[], unsaved: boolean, behind = false) => notIn({ id: 'me', project: 'p', beside: { folder: '/f', topic: 't' } }, list, { onMain: async (_p, at) => at === 'main' || at === 'abc1234', unsaved: async () => unsaved, behind: async () => behind });
  expect((await look(all, false)).work.map((x) => x.id)).toEqual(['supper', 'kept apart', 'went on', 'old']);
  // what isn't committed in the project's own folder, with a talk that worked there when there is one
  const bowl = s('bowl', { changes: [], loose: true, updated: 9 });
  expect(await look([bowl], true)).toEqual({ old: false, work: [], open: { by: { id: 'bowl', title: 'bowl' } } });
  expect(await look([bowl], false)).toEqual({ old: false, work: [] });
  expect(await look([s('saved', { landed: 'main' })], true)).toEqual({ old: false, work: [], open: {} });
  // saved in the project after this app opened
  expect(await look([s('saved', { landed: 'main' })], false, true)).toEqual({ old: true, work: [] });
});
