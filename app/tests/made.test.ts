import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { find, madeOf, reopen, Shelf, together } from '../src/engine/made';
import { practice, practiceSignIn } from '../src/engine/practice';
import { Session } from '../src/engine/session';
import type { Line } from '../src/engine/timeline';
import type { Item } from '../src/shared/types';

const line = (type: 'assistant' | 'user', content: unknown[]) => ({ type, uuid: 'u', session_id: 's', parent_tool_use_id: null, message: { role: type, content } }) as unknown as Line;
const shot = (data: string) => [line('assistant', [{ type: 'tool_use', id: data, name: 'Read', input: { file_path: `/x/${data}-map.png` } }]), line('user', [{ type: 'tool_result', tool_use_id: data, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }] }])];

describe('what a session made', () => {
  it('finds a picture back in the saved session, under the same name each time', () => {
    const lines = [...shot('AAAA'), ...shot('BBBB')];
    const album = new Map([['p1', 'data:image/png;base64,BBBB']]);
    const [made] = madeOf([{ id: 'g', kind: 'pictures', pictures: [{ id: 'p1', name: 'BBBB map' }] }], album);
    expect(made).toMatchObject({ kind: 'picture', name: 'BBBB map' });
    expect(reopen(lines, made!.id)).toBe('data:image/png;base64,BBBB');
    expect(reopen(shot('AAAA'), made!.id)).toBe('');
  });

  it('keeps approved plans and pages on claude.ai, each once, and no other links', () => {
    const items: Item[] = [
      { id: '1', kind: 'plan', state: 'older', text: 'Not this one.' },
      { id: '2', kind: 'plan', state: 'approved', text: '**Five routes in a city.** Today you get three.' },
      { id: '3', kind: 'say', text: 'See [The route page](https://claude.ai/artifact/AbC-1) and https://claude.ai/code/artifact/AbC-2, not https://example.com/artifact/x.' },
      { id: '4', kind: 'say', text: 'Again: https://claude.ai/artifact/AbC-1' },
    ];
    const made = madeOf(items, new Map());
    expect(made.map((m) => [m.kind, m.name, m.url])).toEqual([['plan', 'Five routes in a city.', undefined], ['link', 'The route page', 'https://claude.ai/artifact/AbC-1'], ['link', 'A page on claude.ai', 'https://claude.ai/code/artifact/AbC-2']]);
    expect(find(items, new Map(), made[0]!.id)).toBe('**Five routes in a city.** Today you get three.');
    expect(together(made, made.slice(1))).toEqual(made);
  });

  it('keeps a copy, and only under names of its own', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
    const shelf = new Shelf(dir);
    shelf.keep('s-1', 'picture abc123', 'data:image/png;base64,AAAA');
    expect(await shelf.get('s-1', 'picture abc123')).toBe('data:image/png;base64,AAAA');
    expect(await shelf.get('s-2', 'picture abc123')).toBe('');
    shelf.keep('..', 'picture abc123', 'x');
    expect(await shelf.get('..', 'picture abc123')).toBe('');
    // the file is really there, so only the name keeps it out
    writeFileSync(join(dir, 's-1', 'x'), 'not for you');
    expect(await shelf.get('s-1', 'picture ../../x')).toBe('');
  });

  it('is remembered with the session while it works', async () => {
    const shelve = vi.fn();
    const s = new Session({ id: 's', project: '/p', title: 'T', card: 1, state: 'quiet', stages: [], updated: 0 }, { query: practice(0), history: async () => [], signIn: practiceSignIn, changed: () => {}, shelve });
    s.say('/work 1');
    await vi.waitFor(() => { expect(s.view().question?.kind).toBe('reply'); }, { timeout: 20_000 });
    expect(s.info.made).toBeUndefined();
    await s.answer(s.view().question!.id, ['yes']);
    await vi.waitFor(() => { expect(s.info.made).toMatchObject([{ kind: 'plan', name: 'Five routes in a city.' }]); }, { timeout: 20_000 });
    expect(s.thing(s.info.made![0]!.id)).toContain('Five routes in a city');
    expect(shelve.mock.calls).toEqual([['s', s.info.made![0]!.id, expect.stringContaining('Five routes in a city')]]);
    s.close();
  });
});
