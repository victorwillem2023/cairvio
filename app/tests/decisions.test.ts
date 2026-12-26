import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { checked, decisionsHint, heard, layDown, madeIn } from '../src/engine/decisions';
// @ts-expect-error it is a script of the kit
import { whereLines } from '../../payload/workflow/tools/lib/whereami.mjs';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { withBeside, withoutPointed } from '../src/engine/pointed';
import { handleDecisions } from '../src/main/decisions';
import { decisionsOf } from '../src/shared/decisions';
import type { SessionInfo } from '../src/shared/types';

const talk = (id: string, o: Partial<SessionInfo> = {}) => ({ id, title: `Talk ${id}`, project: '/p', updated: 1000, stages: ['commit'], state: 'quiet', ...o }) as SessionInfo;
const picked = (asked: string, said: string, at = 1000) => ({ picked: [{ asked, said, at }] });

let folder: string;
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'decided-')); });
afterEach(() => { vi.useRealTimers(); rmSync(folder, { recursive: true, force: true }); });

test('reads what the person picked, changed in a plan and chose otherwise, and the newest stands first', () => {
  const all = decisionsOf([
    talk('a', picked('Which colour?', 'Red', 10)),
    talk('b', { swaps: [{ point: 'A map on top', to: 'A list', at: 30 }], decided: [{ id: 'x', about: 'Date format', chose: 'US', instead: [], to: 'Dutch', toAt: 20 }, { id: 'y', about: 'Font', chose: 'Inter', instead: [] }] }),
  ]);
  expect(all.map((d) => `${d.about}: ${d.chose}`)).toEqual(['A map on top: A list', 'Date format: Dutch', 'Which colour?: Red']);
  expect(all[1]!.was).toBe('US');
});

test('a yes to a step is no decision about the product, and a yes to a question is', () => {
  const said = (asked: string) => decisionsOf([talk('a', picked(asked, 'Yes'))]).length;
  expect(['Commit this?', 'Shall I start?', 'Push it to GitHub?'].map(said)).toEqual([0, 0, 0]);
  expect(['Should people need an account?', 'Should the game start with music?'].map(said)).toEqual([1, 1]);
});

test('the last word counts, and work that was closed unsaved takes nothing back', () => {
  const old = talk('a', picked('Which colour?', 'Red', 10));
  expect(decisionsOf([old, talk('b', picked('which colour', 'Blue', 20))])).toMatchObject([{ chose: 'Blue', was: 'Red' }]);
  expect(decisionsOf([old, talk('b', { ...picked('Which colour?', 'Blue', 20), stages: [], closed: 5 })])).toMatchObject([{ chose: 'Red', state: 'made' }]);
  expect(decisionsOf([talk('s', { ...picked('Which colour?', 'Red'), spike: { question: 'x' } as SessionInfo['spike'] })])).toEqual([]);
});

test('a key and a folder of this computer stay in their own talk', () => {
  expect(madeIn([talk('a', picked('Which key?', 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789')), talk('b', picked('Which folder?', 'C:\\Users\\sam\\game'))])).toEqual([]);
});

test('a talk hears the others and never itself, and is told where the rest stands', () => {
  const many = Array.from({ length: 60 }, (_, i) => talk(`t${i}`, picked(`Question number ${i} about the app?`, 'This way', i + 1)));
  const hint = decisionsHint(madeIn(many), 't59', '/notes/all.md');
  expect(hint).toContain('Question number 58');
  expect(hint).not.toContain('Question number 59');
  expect(hint).toMatch(/\d+ more stand in "\/notes\/all\.md"/);
  expect(hint.length).toBeLessThan(3200);
  expect(decisionsHint(madeIn([talk('a', picked('Which?', 'This'))]), 'a', 'f')).toBe('');
});

test('git says whether the files changed on main since, and nothing is said about work that isn’t there', async () => {
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: folder, encoding: 'utf8' }).trim();
  const save = (text: string, file = 'a.txt') => { writeFileSync(join(folder, file), text); git('add', '-A'); git('commit', '-qm', 'x'); return git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'main');
  const landed = save('one'), changes = [{ topic: 'x', base: '', tree: git('rev-parse', 'HEAD^{tree}'), map: [], areas: [{ files: [{ path: 'a.txt' }] }] }] as unknown as SessionInfo['changes'];
  const s = [talk('a', { ...picked('Which?', 'This'), landed, changes })];
  const now = async (all = s) => (await checked(folder, all, madeIn(all)))[0]!.moved;
  expect(await now()).toBeUndefined();
  save('other', 'b.txt');
  expect(await now()).toBeUndefined();
  save('two');
  expect(await now()).toBe(true);
  git('checkout', '-qb', 'waits');
  const apart = save('three');
  expect(await now([talk('a', { ...picked('Which?', 'This'), landed: apart, changes })])).toBeUndefined();
});

test('cairvio status reads what the window laid down, in each folder of the project', async () => {
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: folder, encoding: 'utf8' });
  git('init', '-q', '-b', 'main'); git('commit', '-q', '--allow-empty', '-m', 'x');
  await layDown(folder, [talk('a', picked('Which colour?', 'Red')), talk('b', { ...picked('Which font?', 'Big'), stages: [] }), talk('c', { ...picked('Which size?', 'Small'), stages: [], closed: 5 })]);
  const said = (whereLines({ dir: folder, main: folder }) as string[]).join('\n');
  expect(said).toContain('Which colour?: Red (“Talk a”, 1970-01-01)');
  expect(said).toContain('Which font?: Big (“Talk b”, 1970-01-01, not saved yet)');
  expect(said).not.toContain('Small');
});

test('what is decided elsewhere meanwhile comes once, never with a short yes, and is not the person’s own words here', async () => {
  vi.useFakeTimers();
  const sessions = [talk('here', { stages: [] }), talk('there', picked('Which colour?', 'Red'))], file = join(folder, 'here', 'wanted.json');
  const d = handleDecisions(() => undefined, { sessions: () => sessions, known: (p) => p, notes: folder, start: () => '', startAbout: () => '' });
  expect(d.filesFor('here', 'Make it bigger')).toEqual([]);
  await d.ready(sessions[0]!);
  expect(d.hint(file)).toContain('Red');
  expect(d.filesFor('here', 'Make it bigger')).toEqual([]);
  sessions[1] = talk('there', { picked: [{ asked: 'Which colour?', said: 'Red' }, { asked: 'Which font?', said: 'Big', at: 5000 }] });
  expect(d.filesFor('here', 'yes')).toEqual([]);
  const [made] = d.filesFor('here', 'Make it bigger');
  expect(readFileSync(made!, 'utf8')).toContain('Which font? → Big');
  expect(readFileSync(made!, 'utf8')).not.toContain('Red');
  expect(withoutPointed(withBeside('Make it bigger', ['/x/seen.png', made!]))).toBe('Make it bigger');
  // the stop points hear the person's own words, and no more
  for (const words of ['Make it bigger', 'Commit it and push it', 'Done, but tell me what changed']) expect(saidInPrompt(withBeside(words, [made!]))).toEqual(saidInPrompt(words));
  sessions[1] = talk('there', picked('Which size?', 'Small', 9000));
  expect(d.meanwhile('here')).toBeNull();
  vi.advanceTimersByTime(6000);
  expect(d.meanwhile('here')).toContain('Which size? → Small');
  vi.advanceTimersByTime(6000);
  expect(d.meanwhile('here')).toBeNull();
});

test('what the team decided is heard too, from the project, and git is not asked about a talk that isn’t here', async () => {
  const sessions = [talk('a', picked('Which colour?', 'Red'))];
  expect(heard(folder, sessions)).toEqual(madeIn(sessions));
  mkdirSync(join(folder, 'docs/decided'), { recursive: true });
  writeFileSync(join(folder, 'docs/decided/x.md'), '# Which colour?\n\nChosen: Blue\nOn: 2026-12-24T10:00:00.000Z\nBy: Sam\n');
  const all = await checked(folder, sessions, heard(folder, sessions));
  expect(all).toMatchObject([{ chose: 'Blue', was: 'Red', by: 'Sam', state: 'made', session: '' }]);
  expect(decisionsHint(all, 'new', 'f')).toContain('- Which colour? → Blue (before: Red) [2026-12-24, by Sam of the team, saved]');
});
