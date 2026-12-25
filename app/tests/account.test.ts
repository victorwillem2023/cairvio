import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { expect, test, vi } from 'vitest';
import { Account, claudeKnows } from '../src/engine/account';
import type { Drawer } from '../src/engine/draw';
import { practiceDrawer } from '../src/engine/practice';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { Starts } from '../src/engine/starting';
import { answerer, type Answerer } from '../src/engine/starting-ask';
import { Studio } from '../src/engine/studio';
import { asksSomething, asksToSignIn, HOW_TO_SIGN_IN, isSignIn, needsYou, SIGN_IN } from '../src/shared/account';
import { storyOf } from '../src/shared/story';
import type { CodePlace } from '../src/shared/types';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-account-'));

test.skipIf(process.platform === 'win32')('the agent’s own program says whether somebody is signed in, and what it can’t say stays unknown', async () => {
  const says = (out: string, code: number) => { const f = join(temp(), 'claude'); writeFileSync(f, `#!/bin/sh\necho '${out}'\nexit ${code}\n`); chmodSync(f, 0o755); return claudeKnows(() => f, () => process.env); };
  expect(await says('{"loggedIn": false}', 1).known()).toBe(false);
  expect(await says('{"loggedIn": true, "authMethod": "api_key"}', 0).known()).toBe(true);
  expect(await says('unknown command', 1).known()).toBeNull();
  expect(await claudeKnows(() => join(temp(), 'gone'), () => process.env).known()).toBeNull();
  expect(await claudeKnows(() => { throw Error('not here'); }, () => process.env).known()).toBeNull();
  const open = (code: number) => says('', code).open(new AbortController().signal);
  expect([await open(0), await open(1)]).toEqual([true, false]);
});

test.skipIf(process.platform === 'win32')('a sign-in that isn’t finished ends with the window', async () => {
  const f = join(temp(), 'claude'), pid = join(temp(), 'pid');
  writeFileSync(f, `#!/bin/sh\necho $$ > '${pid}'\nexec sleep 60\n`); chmodSync(f, 0o755);
  const a = new Account(claudeKnows(() => f, () => process.env), () => undefined), did = a.signIn();
  await vi.waitFor(() => { expect(Number(readFileSync(pid, 'utf8'))).toBeGreaterThan(0); }, { timeout: 10_000 });
  a.close();
  expect(await did).toBe(false);
  await vi.waitFor(() => { expect(() => process.kill(Number(readFileSync(pid, 'utf8')), 0)).toThrow(); }, { timeout: 10_000 });
});

test('what Claude refuses is said the same everywhere, and after signing in the window hears it once', async () => {
  let known: boolean | null = false, open = async () => true;
  const told: boolean[] = [], ins = vi.fn();
  const a = new Account({ known: async () => known, open: () => open() }, (n) => told.push(needsYou(n)), ins);
  expect(needsYou(a.now)).toBe(false);
  await a.look();
  expect([a.now.out, a.now.refused]).toEqual([true, false]);
  const ask = a.watch(async function* () { yield { type: 'assistant', error: 'authentication_failed' } as unknown as SDKMessage; yield { type: 'result' } as SDKMessage; });
  const all = async () => { for await (const m of ask({})) void m; };
  await expect(all()).rejects.toThrow(SIGN_IN);
  expect(a.now.refused).toBe(true);
  open = async () => false;
  expect(await a.signIn()).toBe(false);
  expect([needsYou(a.now), a.now.busy]).toEqual([true, false]);
  open = async () => true;
  expect(await a.signIn()).toBe(true);
  expect([needsYou(a.now), ins.mock.calls.length, told.at(-1)]).toEqual([false, 1, false]);
  // a sign-in that ran out still counts as one for the program, so only signing in again helps
  known = true;
  await expect(all()).rejects.toThrow(SIGN_IN);
  await a.look();
  expect(needsYou(a.now)).toBe(true);
  // in Terminal
  known = false; await a.look(); known = true; await a.look();
  expect([needsYou(a.now), ins.mock.calls.length]).toEqual([false, 2]);
});

test('pressed again it opens a new page, and the first one has no say anymore', async () => {
  const ends: ((did: boolean) => void)[] = [], stopped: boolean[] = [];
  const a = new Account({ known: async () => false, open: (s) => new Promise((done) => { const n = ends.push(done) - 1; s.addEventListener('abort', () => { stopped[n] = true; done(false); }); }) }, () => undefined);
  const first = a.signIn(), second = a.signIn();
  expect(await first).toBe(false);
  expect([stopped[0], a.now.busy]).toEqual([true, true]);
  ends[1]!(true);
  expect([await second, a.now]).toEqual([true, { out: false, refused: false, busy: false }]);
});

test('a question is told from a wish about the looks', () => {
  expect(['how can i sign in?', 'How do I log in', 'where can I sign in to claude?', 'Is my idea saved?', 'What happens after I pick one?'].map(asksSomething)).toEqual([true, true, true, true, true]);
  expect(['make it darker', 'What about a darker look?', 'Is it possible to make it blue?', 'Can you make it calmer?', 'How it looks is fine', 'big numbers on top'].map(asksSomething)).toEqual([false, false, false, false, false, false]);
  expect(['how can i sign in?', 'How do I log in', 'Why must I sign in again?'].map(asksToSignIn)).toEqual([true, true, true]);
  expect(['How do users sign in to my app?', 'Where is my sign in screen?', 'What colour is it?'].map(asksToSignIn)).toEqual([false, false, false]);
  expect([SIGN_IN, `${SIGN_IN} Your pick is still there.`, 'Claude doesn’t know you anymore. Sign in first, then try again.', 'No drawing came out of it.', undefined].map(isSignIn)).toEqual([true, true, true, false, false]);
});

/** A project whose looks are being drawn, while `out()` says nobody is signed in. */
async function started(out: () => boolean, answer?: Answerer) {
  const dir = temp(), draw = practiceDrawer(0);
  const drawer: Drawer = async (w) => { if (out()) throw Error(SIGN_IN); return draw(w); };
  const studio = new Studio(join(dir, 'studio'), drawer, async () => [], () => undefined);
  const all = new Starts(join(dir, 'starts.json'), {
    think: practiceThinker(0), ...(answer ? { answer } : {}), maker: practiceMaker(), first: {} as never, place: async (_p: string, _c: CodePlace) => undefined, made: () => undefined, changed: () => undefined,
    draw: { make: (p: string, w: string) => studio.make(p, 'screen', w, 'The first screen'), others: (id: string, w: string) => studio.others(id, w), change: (id: string, v: string, w: string) => studio.again(id, v, w, false), halt: (id: string) => studio.halt(id), better: async () => null, rest: (id: string) => studio.rest(id), get: (id: string) => studio.get(id), html: (id: string, v: string) => studio.html(id, v), beside: async () => { throw Error('nothing'); } } as never,
  });
  const id = all.begin('An app for dinners');
  for (const [q, a] of [['who', 'me'], ['where', 'both'], ['offline', 'no'], ['first', 'Pick meals']] as const) all.answer(id, q, a);
  await all.make(id, 'Dinners', dir);
  const d = () => studio.get(all.get(id).drawing!);
  return { all, id, d, studio, rests: () => vi.waitFor(() => expect(d().state).not.toBe('drawing')) };
}

test('looks that stopped because nobody was signed in are drawn after it, and so is a change', async () => {
  let out = true;
  const { all, id, d, rests } = await started(() => out);
  await rests();
  expect([d().state, d().why, d().rounds.length]).toEqual(['stopped', SIGN_IN, 0]);
  out = false;
  await all.redo(id); await rests();
  expect([d().state, d().rounds[0]!.versions.length]).toEqual(['ready', 3]);
  all.pick(id, d().rounds[0]!.versions[0]!.id);
  out = true;
  await all.say(id, 'bigger letters'); await rests();
  expect([d().state, d().rounds.length]).toEqual(['stopped', 1]);
  out = false;
  await all.redo(id); await rests();
  expect(d().rounds.map((r) => r.asked)).toEqual(['Three looks', 'bigger letters']);
  expect(storyOf(all.get(id), d()).filter((b) => b.kind === 'said').map((b) => b.text)).toEqual(['bigger letters']);
  // nothing is waiting anymore
  await all.redo(id);
  expect(d().rounds.length).toBe(2);
});

test('a question in the box for the looks gets an answer, and nothing is drawn for it', async () => {
  let out = false;
  const asked: string[] = [];
  const { all, id, d, rests } = await started(() => false, async (about, q) => { asked.push(q); expect(about).toContain('An app for dinners'); if (out) throw Error(SIGN_IN); return q.startsWith('Which') ? null : 'Yes, on this computer.'; });
  await rests();
  const talk = () => storyOf(all.get(id), d()).flatMap((b) => (b.kind === 'question' ? [[b.text, b.answer]] : []));
  await all.say(id, 'how can i sign in?');
  expect([talk(), asked]).toEqual([[['how can i sign in?', HOW_TO_SIGN_IN]], []]);
  await all.say(id, 'Is my idea saved?');
  expect(talk()[1]).toEqual(['Is my idea saved?', 'Yes, on this computer.']);
  expect(d().rounds.length).toBe(1);
  // it stays, and is asked again once they are signed in
  out = true;
  await all.say(id, 'Is it safe here?');
  expect([talk()[2], all.get(id).why]).toEqual([['Is it safe here?', undefined], SIGN_IN]);
  out = false;
  await all.redo(id);
  expect([talk()[2], all.get(id).why, d().rounds.length]).toEqual([['Is it safe here?', 'Yes, on this computer.'], undefined, 1]);
  // it was a wish after all
  await all.say(id, 'Which look is the darkest? Give me that one, darker?'); await rests();
  expect([talk().length, d().rounds.length]).toEqual([3, 2]);
});

test('before the project is made, a question about signing in doesn’t become a part of the idea', async () => {
  const { all } = await started(() => false);
  const id = all.begin('An app for lunches');
  await expect(all.say(id, 'how can i sign in?')).rejects.toThrow(HOW_TO_SIGN_IN);
  expect(all.get(id).words).toBe('An app for lunches');
});

test('a drawing in Studio that stopped goes again as it was asked', async () => {
  let out = true;
  const { studio } = await started(() => out);
  const id = studio.make('/p', 'screen', 'A page with prices'), rests = () => vi.waitFor(() => expect(studio.get(id).state).not.toBe('drawing'));
  await rests();
  out = false;
  await studio.redo(id); await rests();
  expect([studio.get(id).state, studio.get(id).rounds[0]!.asked, studio.get(id).rounds[0]!.versions.length]).toEqual(['ready', 'A page with prices', 3]);
  await expect(studio.redo(id)).rejects.toThrow('Say again');
});

test('the answer comes from one question to Claude, that can read nothing', async () => {
  const gave = (points: unknown[]) => vi.fn((_p: unknown) => (async function* () { yield { type: 'result', subtype: 'success', structured_output: { points } } as unknown as SDKMessage; })());
  const ask = gave([{ wish: false, answer: 'It is.' }]);
  expect(await answerer(ask, '/n')('about', 'Is it?')).toBe('It is.');
  expect(ask.mock.calls[0]![0]).toMatchObject({ options: { tools: [], settingSources: [] } });
  expect(await answerer(gave([{ wish: true, answer: '' }]), '/n')('about', 'x')).toBeNull();
});
