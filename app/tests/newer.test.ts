import { expect, it } from 'vitest';
import { newerThan } from '../src/engine/newer';
import type { SessionInfo } from '../src/shared/types';

it('names the newest work that isn’t in the project yet', async () => {
  const s = (id: string, more: Partial<SessionInfo> = {}) => ({ id, project: 'p', title: id, updated: 1, stages: [], changes: [{ topic: id }], ...more }) as unknown as SessionInfo;
  const all = [s('me'), s('old'), s('supper', { updated: 5 }), s('saved', { landed: 'main' }), s('merged', { landed: 'abc1234' }), s('kept apart', { landed: 'fff0000', updated: 4 }), s('went on', { landed: 'main', loose: true, updated: 3 }), s('talk', { changes: [] }), s('elsewhere', { project: 'q' }), s('closed', { closed: 2 })];
  const names = async (list: SessionInfo[], unsaved: boolean) => (await newerThan({ id: 'me', project: 'p' }, list, { onMain: async (_p, at) => at === 'main' || at === 'abc1234', unsaved: async () => unsaved })).map((x) => x && x.id);
  expect(await names(all, false)).toEqual(['supper', 'kept apart', 'went on', 'old']);
  // work in the project's own folder that nobody saved: the talk that did it, or else that there is something
  const bowl = s('bowl', { changes: [], loose: true, updated: 9 });
  expect(await names([bowl], true)).toEqual(['bowl']);
  expect(await names([bowl], false)).toEqual([]);
  expect(await names([s('saved', { landed: 'main' })], true)).toEqual([null]);
});
