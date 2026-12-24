import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { agreed } from '../src/engine/ask';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BECOMES_FILE, takeBecomes, toBecomes } from '../src/engine/becomes';
import type { Session } from '../src/engine/session';
import { saidFirst, handleBecomes } from '../src/main/becomes';
import { BECOMES, chosenFirst, INSTEAD, orderOf, type BecomesNow } from '../src/shared/becomes';
import { buttonSaid } from '../src/shared/plain';
import type { SessionInfo } from '../src/shared/types';

const root = mkdtempSync(join(tmpdir(), 'cairvio becomes '));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('saying it first', () => {
  it('is one of the five words at the very start, with something after it', () => {
    expect(chosenFirst('/script count my recipes\nand print them')).toEqual({ kind: 'script', words: 'count my recipes\nand print them' });
    expect(BECOMES.map((b) => chosenFirst(`${b.word} x`)?.kind)).toEqual(BECOMES.map((b) => b.kind));
    for (const t of ['/script', '/script ', 'make a /script now', '/scripts x', '/app/src is empty', '/build 42', '/work 1', 'plugin x']) expect(chosenFirst(t)).toBeNull();
  });
  it('gives the agent their words with what to make of them, and shows them in plain words', () => {
    expect(BECOMES.map((b) => orderOf(b.kind, 'count my recipes').split(' ')[0])).toEqual(['/work', '/idea', '/work', '/plugin', '/plugin']);
    for (const b of BECOMES) { expect(orderOf(b.kind, 'count my recipes')).toContain('count my recipes'); expect(buttonSaid(orderOf(b.kind, 'count my recipes'))).not.toMatch(/^\//); }
  });
});

it('never counts as a yes: not what they want made, and not a press on the label', () => {
  const none = { commit: false, push: false, clear: false };
  for (const b of BECOMES) {
    for (const w of ['push the changes to GitHub', 'commit and push my changes', 'done', 'Add a Done button. Done.', 'push it', '5 routes, yes']) expect([b.kind, w, saidInPrompt(orderOf(b.kind, w))]).toEqual([b.kind, w, none]);
    expect([b.kind, saidInPrompt(INSTEAD[b.kind]), agreed(INSTEAD[b.kind], true)]).toEqual([b.kind, none, false]);
  }
});
it('leaves a command of their own as it is', () => {
  const at = mkdtempSync(join(root, 'p ')), home = mkdtempSync(join(root, 'h '));
  expect(saidFirst(at, '/card x', home)?.kind).toBe('card');
  mkdirSync(join(home, '.claude/commands'), { recursive: true }); writeFileSync(join(home, '.claude/commands/card.md'), 'x');
  mkdirSync(join(at, '.claude/skills/script'), { recursive: true }); writeFileSync(join(at, '.claude/skills/script/SKILL.md'), 'x');
  expect([saidFirst(at, '/card x', home), saidFirst(at, '/script x', home), saidFirst(at, '/skill x', home)?.kind]).toEqual([null, null, 'skill']);
});

describe('what the agent says', () => {
  it('is one of the five with at most one sentence, and nothing of this computer in it', () => {
    expect(toBecomes({ kind: 'plugin', why: 'For all\nyour apps.' })).toEqual({ kind: 'plugin', by: 'agent', why: 'For all your apps.' });
    expect(toBecomes({ kind: 'card', why: 'It is in /home/someone/x.' })).toEqual({ kind: 'card', by: 'agent' });
    for (const raw of [null, 'app', {}, { kind: 'virus' }, { kind: ['app'] }]) expect(toBecomes(raw)).toBeNull();
  });
  it('is taken once, and one that is half written waits', () => {
    const file = join(root, BECOMES_FILE);
    writeFileSync(file, '{ "kind": "app"');
    expect([takeBecomes(file), existsSync(file)]).toEqual([null, true]);
    writeFileSync(file, '{ "kind": "app" }');
    expect([takeBecomes(file), existsSync(file), takeBecomes(file)]).toEqual([{ kind: 'app', by: 'agent' }, false, null]);
  });
});

function desk(more: Partial<SessionInfo> = {}) {
  const dir = mkdtempSync(join(root, 'x ')), notes = join(dir, 'notes'), said: string[] = [], told: string[] = [], calls: Record<string, (...a: never[]) => unknown> = {};
  const info = { id: 's', project: '/p', title: 'T', state: 'working', stages: [], typed: ['m'], pressed: [], updated: 0, ...more } as SessionInfo;
  let time = 0;
  const make = () => handleBecomes((n, run) => { calls[n] = run as never; }, { file: join(dir, 'becomes.json'), notes, awake: () => Promise.resolve({ info, sayFromCard: (t: string) => { said.push(t); } } as unknown as Session), infoOf: (id) => (id === 's' ? info : undefined), ours: (p) => p === '/p', tell: (id) => told.push(id), now: () => time });
  mkdirSync(join(notes, 's'), { recursive: true });
  const becomes = make();
  return {
    becomes, info, said, told, again: make, pass: () => { time += 1000; }, write: (b: object) => writeFileSync(join(notes, 's', BECOMES_FILE), JSON.stringify(b)),
    get: () => calls.becomes!('s' as never) as BecomesNow | null, pick: (k: string) => calls['becomes-pick']!('s' as never, k as never) as Promise<void>, hint: () => becomes.hint(join(notes, 's', 'wanted.json')),
  };
}

describe('the label', () => {
  it('is asked for only when the person typed the first words of new work', () => {
    expect(desk().hint()).toContain(BECOMES_FILE);
    for (const no of [{ typed: [] }, { pressed: ['x'] }, { card: 4 }, { spike: { question: 'x' } }, { agentId: 'a' }, { project: '/other' }, { stages: ['commit'] }] as Partial<SessionInfo>[]) expect(desk(no).hint()).toBe('');
  });
  it('comes while the agent works, once, and is there again after the program closed', () => {
    const d = desk();
    d.becomes.after(d.info);
    d.write({ kind: 'plugin', why: 'x' });
    d.becomes.after(d.info);
    expect(d.get()).toBeNull();
    d.pass(); d.becomes.after(d.info);
    expect([d.get()?.kind, d.told]).toEqual(['plugin', ['s']]);
    d.write({ kind: 'app' }); d.pass(); d.becomes.after(d.info);
    expect(d.get()?.kind).toBe('plugin');
    d.again();
    expect(d.get()?.kind).toBe('plugin');
  });
  it('tells the agent when they pick another one, once, and not after a commit', async () => {
    const d = desk();
    d.becomes.chose('s', 'plugin');
    await d.pick('plugin'); await d.pick('nonsense');
    expect(d.said).toEqual([]);
    await d.pick('script'); await d.pick('script');
    expect([d.said, d.get()]).toEqual([[INSTEAD.script], { kind: 'script', by: 'you' }]);
    d.info.stages = ['commit'];
    await expect(d.pick('app')).rejects.toThrow('committed already');
    expect(d.get()?.kind).toBe('script');
  });
});
