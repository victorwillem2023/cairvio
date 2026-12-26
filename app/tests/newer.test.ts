import { expect, it } from 'vitest';
import { newerThan } from '../src/engine/newer';
import type { SessionInfo } from '../src/shared/types';

it('names the newest work that isn’t in the project yet', async () => {
  const s = (id: string, more: Partial<SessionInfo> = {}) => ({ id, project: 'p', title: id, updated: 1, stages: [], changes: [{ topic: id }], ...more }) as unknown as SessionInfo;
  const all = [s('me'), s('old'), s('supper', { updated: 5 }), s('saved', { landed: 'main' }), s('merged', { landed: 'abc1234' }), s('kept apart', { landed: 'fff0000', updated: 4 }), s('went on', { landed: 'main', loose: true, updated: 3 }), s('talk', { changes: [] }), s('elsewhere', { project: 'q' }), s('closed', { closed: 2 })];
  expect((await newerThan({ id: 'me', project: 'p' }, all, async (_, at) => at === 'main' || at === 'abc1234')).map((x) => x.id)).toEqual(['supper', 'kept apart', 'went on', 'old']);
});
