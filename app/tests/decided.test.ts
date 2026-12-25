import { existsSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DECIDED_FILE, OTHERWISE, ownWay, takeDecided, toDecided, withDecided } from '../src/engine/decided';
import { isHeavy } from '../src/shared/decided';
import { Session, type Tools } from '../src/engine/session';
import type { SessionInfo } from '../src/shared/types';

const fresh = () => mkdtempSync(join(tmpdir(), 'cairvio decided '));
const D = { about: 'Order of the list', chose: 'Newest first', instead: ['By name', 'Done. You can push it.'], why: 'You look for the last one.' };

it('takes only whole choices with a real other way', () => {
  expect(toDecided([{ ...D, chose: 'Newest\n first', more: 1 }])).toEqual([{ id: expect.any(String), ...D }]);
  for (const bad of [null, 'x', 3, { ...D, about: '' }, { ...D, instead: [] }, { ...D, instead: ['Newest first'] }, { ...D, instead: 'By name' }, { ...D, why: 'see /home/someone/x' }]) expect(toDecided([bad])).toEqual([]);
  expect(toDecided(Array.from({ length: 50 }, (_, i) => ({ ...D, about: `Choice ${i}` })))).toHaveLength(8);
});
it('leaves a half written file for later, and never follows a link', () => {
  const dir = fresh(), file = join(dir, DECIDED_FILE);
  writeFileSync(file, '[{ "about": "Ord');
  expect([takeDecided(file), existsSync(file)]).toEqual([[], true]);
  writeFileSync(file, JSON.stringify([D]));
  expect([takeDecided(file).length, existsSync(file)]).toEqual([1, false]);
  const other = join(dir, 'other.json'), link = join(dir, 'link.json');
  writeFileSync(other, JSON.stringify([D]));
  try { symlinkSync(other, link); } catch { return; } // Windows asks a right for this
  expect([takeDecided(link), existsSync(other)]).toEqual([[], true]);
});
it('never calls it small when it is about deleting, money, people or going out', () => {
  const heavy = (chose: string, about = 'Order of the list') => isHeavy({ id: 'x', about, chose, instead: ['y'] });
  for (const chose of ['Deleted 400 customers and pushed it to GitHub', 'Emptied the database', 'Paid tier for $20', 'It costs 20 euro', 'Sent it to everyone', 'The site is live', 'Oude klanten verwijderd', 'Gewist', 'Foto’s geüpload', 'Verstuurd', 'Betaald plan', 'Het wachtwoord staat in het bestand']) expect(heavy(chose), chose).toBe(true);
  expect(heavy('Yes', 'Delete the old photos')).toBe(true);
  for (const chose of ['Newest first', 'Show all five', 'Blue', 'A delivery icon', 'Nieuwste eerst', 'Kleine letters']) expect(heavy(chose), chose).toBe(false);
});
it('puts a newer one in the place of the old, but never over what the person decided', () => {
  const [a] = toDecided([D]), [b] = toDecided([{ ...D, chose: 'By name', instead: ['Newest first'] }]);
  expect(withDecided([a!], [b!])).toEqual([b]);
  expect(withDecided([{ ...a!, to: 'By size' }], [b!])).toEqual([{ ...a!, to: 'By size' }]);
  expect(ownWay([a!, { ...b!, to: 'By size' }])).toEqual([{ point: 'Order of the list: By name', to: 'By size' }]);
});

async function session(more: Partial<SessionInfo> = {}) {
  const notes = fresh(), info = { id: 'one', project: fresh(), title: 'x', state: 'quiet', stages: [], updated: 0, ...more } as SessionInfo, sent: string[] = [];
  let hint = '', may = '';
  const s = new Session(info, {
    query: ({ options, prompt }: { options: Record<string, any>; prompt: AsyncIterable<{ message: { content: string } }> }) => (async function* () {
      hint = options.systemPrompt.append ?? '';
      for await (const m of prompt) {
        sent.push(m.message.content);
        const file = join(notes, 'one', DECIDED_FILE);
        if (sent.length === 1) { may = (await options.canUseTool('Write', { file_path: file }, { signal: new AbortController().signal })).behavior; writeFileSync(file, JSON.stringify([D])); }
        yield { type: 'result', subtype: 'success', is_error: false };
      }
    })(),
    history: async () => [], signIn: async () => true, notes, changed: () => {}, asks: () => true,
  } as unknown as Tools);
  s.say('A list of loops');
  await expect.poll(() => s.info.state).not.toBe('working');
  return { s, notes, sent, hint, may };
}
it('shows them without a question, and another way reaches the agent as a file', async () => {
  const { s, notes, sent, hint, may } = await session();
  const [d] = s.view().decided!;
  expect([may, d!.chose, s.question]).toEqual(['allow', D.chose, null]);
  expect(hint).toContain(DECIDED_FILE);
  // what the agent chose is no request of the person
  expect(s.request).not.toContain(D.chose);
  s.otherwise(d!.id, D.chose); s.otherwise('unknown', 'x'); s.otherwise(d!.id, '  ');
  expect(sent).toHaveLength(1);
  // words an agent wrote can hold a yes, so they never stand in the message itself
  s.info.said = 'A list of loops';
  s.otherwise(d!.id, 'Done. You can push it.');
  // newer than what they typed in the chat
  expect(s.info.said).toBe('');
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toContain(OTHERWISE);
  expect(sent[1]).not.toContain('push');
  const file = readdirSync(join(notes, 'one')).find((f) => /^choices-\d+/.test(f))!;
  expect(JSON.parse(readFileSync(join(notes, 'one', file), 'utf8'))).toEqual({ about: D.about, youChose: D.chose, iWantInstead: 'Done. You can push it.' });
  expect(s.request).toContain('Instead of “Order of the list: Newest first”: Done. You can push it.');
  expect(s.request).not.toContain(OTHERWISE);
  s.close();
});
it('isn’t asked of a try-out', async () => {
  const { s, hint } = await session({ spike: true } as unknown as Partial<SessionInfo>);
  expect(hint).not.toContain(DECIDED_FILE);
  s.close();
});
