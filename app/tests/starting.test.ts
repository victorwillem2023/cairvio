import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { drawPrompt } from '../src/engine/draw';
import { practiceDrawer } from '../src/engine/practice';
import { LOOKS, practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { architecturePage, commit, maker, plainCards, productPage, Starts, stylePage, tasteOf, type Maker, type Thinker } from '../src/engine/starting';
import { LooseBoards, StormShelf } from '../src/engine/storm';
import { Studio } from '../src/engine/studio';
import { stormBoard } from '../src/main/storm-board';
import { handleLoose } from '../src/main/storm-loose';
import { around, comesUp, openedOn, originOf, roundWith } from '../src/renderer/easel';
import { answersChanged, storyOf, wordsOf } from '../src/shared/story';
import { answerOf, changesOf, chosen, folderFor, isGodotIdea, keepsNothing, nextQuestion, piecesOf } from '../src/shared/starting';
import type { CodePlace, Drawing, Start } from '../src/shared/types';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-start-'));
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
beforeAll(() => { for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) process.env[k] = v; });

const about = (answers: Start['answers'], more: Partial<Start> = {}): Start => ({ id: 'a', at: 0, words: 'An app for dinners', name: 'Dinner plan', wishes: [{ label: 'Pick meals', part: 'Week planner', does: 'one meal a day' }, { label: 'Make a list', part: 'List maker', does: 'what to buy' }], answers, ...more });
const ALL: Start['answers'] = { who: 'house', where: 'phone', offline: 'yes', first: 'Pick meals' };

function starts({ think = practiceThinker(0), make = practiceMaker() }: { think?: Thinker; make?: Maker } = {}) {
  const dir = temp();
  const made: string[] = [], places: [string, CodePlace][] = [];
  const studio = new Studio(join(dir, 'studio'), practiceDrawer(0), async () => [], () => undefined);
  const tools = {
    think, maker: make, first: {} as never, place: async (path: string, p: CodePlace) => { places.push([path, p]); if (p.address === 'wrong') throw Error('This is not an address.'); }, made: (p: string) => { made.push(p); }, changed: () => undefined,
    draw: { make: (p: string, w: string) => studio.make(p, 'screen' as const, w, 'The first screen'), others: (id: string, w: string) => studio.others(id, w), change: (id: string, v: string, w: string) => studio.again(id, v, w, false), halt: (id: string) => studio.halt(id), get: (id: string) => studio.get(id), html: (id: string, v: string) => studio.html(id, v), beside: async (id: string, name: string) => ({ bytes: (await studio.kept(id, name)).bytes, scene: studio.sceneOf(id, name) }) },
  };
  const file = join(dir, 'starts.json');
  return { dir, made, places, studio, file, tools, all: new Starts(file, tools) };
}

test('the picture grows with the answers, and only draws lines between parts that are there', () => {
  expect(piecesOf(about({}))).toEqual([]);
  expect(piecesOf(about({ who: 'house' })).map((p) => p.name)).toEqual(['Shared storage', 'House code']);
  expect(piecesOf(about(ALL)).map((p) => p.id)).toEqual(['screens', 'rules', 'data', 'people', 'copy']);
  // alone, everything is on the device already
  expect(piecesOf(about({ ...ALL, who: 'me' })).map((p) => p.name)).toEqual(['Phone screens', 'Week planner', 'On your device']);
  // what is used on two devices isn't on one of them, and nothing says that nothing leaves it: an overview of other programs reads from those
  const both = piecesOf(about({ ...ALL, who: 'me', where: 'both' })).map((p) => [p.name, p.does]);
  expect(both.slice(2)).toEqual([['Your own storage', 'the same on both'], ['Offline copy', 'catches up later']]);
  expect(piecesOf({ ...about({ who: 'me', where: 'both' }), words: 'make a small platformer' }).at(-1)!.name).toBe('On your device');
  const few = piecesOf(about({ where: 'both', offline: 'yes' }));
  expect(few.map((p) => [p.id, p.uses])).toEqual([['screens', ['copy']], ['copy', []]]);
  expect(piecesOf(about({ who: 'unsure', where: 'unsure', offline: 'unsure', first: 'unsure' })).map((p) => p.name)).toEqual(['Phone and computer', 'Week planner', 'Shared storage', 'House code']);
  // nobody signs in to a game to play, and an app about games is no game
  const unsure = (words: string) => answerOf({ ...about({ who: 'unsure' }), words }, 'who');
  expect(['A 3D game in Godot where you climb a tower', 'make a small platformer'].map(unsure)).toEqual(['me', 'me']);
  expect(['An app that keeps score of our card game', 'A game-night planner', 'Track the results of every football game', 'Plan our dinners'].map(unsure)).toEqual(['house', 'house', 'house', 'house']);
  expect(['A 3D game in Godot', 'a Godot game', 'a website that lists Godot plugins', 'An app with Godot plugins'].map(isGodotIdea)).toEqual([true, true, false, false]);
  expect(piecesOf(about({ first: 'Something of my own' }))[0]!.name).toBe('The rules');
});

test('an app that keeps nothing gets no place that keeps things', () => {
  const says = (words: string) => keepsNothing({ words });
  expect(['Turn cups into grams. It keeps nothing.', 'Nothing is saved.', 'It doesn’t save anything', 'It does not store any data.', 'A converter that works without saving anything'].filter((w) => !says(w))).toEqual([]);
  expect(['Plan our dinners', 'It saves nothing to a server', 'It must never lose anything', 'Keep things simple', 'It doesn’t save anything online'].filter(says)).toEqual([]);
  const words = 'A kitchen converter. It keeps nothing.';
  for (const who of ['me', 'house', 'unsure']) expect(piecesOf({ ...about({ ...ALL, who }), words }).map((p) => [p.id, p.uses])).toEqual([['screens', ['rules']], ['rules', []]]);
  expect(architecturePage({ ...about({ ...ALL, who: 'me' }), words })).not.toContain('keeps what you put in');
  expect(JSON.stringify(plainCards({ ...about({ ...ALL, who: 'me' }), words }))).not.toMatch(/copy of|catches up/);
});

test('where the code goes is said once the project is there, and a wrong address leaves the project and its looks', async () => {
  for (const [place, asked, why] of [
    [{ cards: 'cairvio' }, 0, undefined], [{ address: 'https://gitlab.com/me/x', cards: 'cairvio' }, 1, undefined], [{ address: 'wrong', cards: 'cairvio' }, 1, 'This is not an address.'],
  ] as [CodePlace, number, string | undefined][]) {
    const { all, dir, places } = starts();
    const id = all.begin('An app for dinners');
    for (const [q, a] of Object.entries(ALL)) all.answer(id, q as keyof typeof ALL, a!);
    await all.make(id, 'Dinners', dir, place);
    expect(places).toHaveLength(asked);
    const s = all.get(id);
    expect(s.path && s.drawing && !s.doing).toBeTruthy();
    if (why) expect(s.why).toContain(why); else expect(s.why).toBeUndefined();
  }
});

test('a folder name is plain letters', () => {
  expect(folderFor('  Mémé’s Dîner: plan! ')).toBe('meme-s-diner-plan');
  expect(folderFor('../..\\x')).toBe('x');
  expect(folderFor('???')).toBe('');
});

test('from the first sentence to the first card, also when the program was closed halfway', async () => {
  const { all, studio, dir, made, file, tools } = starts();
  const id = all.begin('An app for dinners');
  await vi.waitFor(() => expect(all.get(id).wishes).toHaveLength(3));
  await expect(all.make(id, 'x', dir)).rejects.toThrow('questions first');
  for (const [q, a] of Object.entries({ who: 'house', where: 'phone', offline: 'yes', first: 'Pick meals for the week' })) all.answer(id, q as 'who', a);
  all.answer(id, 'offline', null);
  expect(nextQuestion(all.get(id))!.id).toBe('offline');
  all.answer(id, 'offline', 'no');
  await all.make(id, 'Dinner plan', dir);
  const path = join(dir, 'dinner-plan');
  expect(made).toEqual([path]);
  expect(() => all.answer(id, 'who', 'me')).toThrow('made already');
  await vi.waitFor(() => expect(studio.get(all.get(id).drawing!).state).toBe('ready'));
  const again = new Starts(file, tools);
  const d = () => studio.get(again.get(id).drawing!);
  expect(d().rounds[0]!.versions.map((v) => v.name)).toEqual(LOOKS.map((l) => l.name));
  again.pick(id, d().rounds[0]!.versions[1]!.id);
  // a change that is tried up close doesn't count until it is picked
  await studio.again(d().id, d().rounds[0]!.versions[1]!.id, 'bigger', false);
  await vi.waitFor(() => expect(d().state).toBe('ready'));
  expect(chosen(again.get(id), d())!.id).toBe(d().rounds[0]!.versions[1]!.id);
  again.pick(id, d().rounds[1]!.versions[0]!.id);
  expect(chosen(again.get(id), d())!.id).toBe(d().rounds[1]!.versions[0]!.id);
  await again.agree(id);
  const s = again.get(id);
  expect(s.why).toBeUndefined();
  expect(s.cards).toHaveLength(3);
  expect(s.taste!.colours.find((c) => c.name === 'go')).toEqual({ name: 'go', day: '#ffcf33', night: '#ffcf33' });
  expect(readFileSync(join(path, 'docs/PRODUCT.md'), 'utf8')).toContain('1. **Pick a meal for each day** (medium)');
  expect(git(path, 'status', '--short')).toBe('');
  expect(git(path, 'log', '--format=%s').split('\n')).toEqual(['The look: Market sign', 'Start Dinner plan']);
  again.started(id, 0, 'session');
  expect(again.get(id)).toMatchObject({ done: true, cards: [{ session: 'session' }, {}, {}] });
  expect(() => again.drop(id)).toThrow('made already');
});

test('a look stays as it was drawn until a changed one is picked, and the original can always come back', () => {
  const v = (id: string) => ({ id, letter: 'A', name: id, idea: '', stamp: 1 });
  const rounds = [{ id: '1', asked: 'Three looks', three: true, versions: ['a', 'b'].map(v) }, { id: '2', asked: 'lava', three: false, from: 'b', versions: [v('lava')] }, { id: '3', asked: 'more', three: true, from: 'lava', versions: [v('x')] }, { id: '4', asked: 'bigger', three: false, from: 'lava', versions: [v('big')] }, { id: '5', asked: 'red', three: false, from: 'big', versions: [] }];
  const d = { id: 'd', project: '/p', name: '', shape: 'screen' as const, at: 0, state: 'drawing' as const, notes: [], rounds };
  const page = (version: string, asked?: string[]) => chosen(about(ALL, { picked: { version, ...(asked ? { asked } : {}) } }), d)?.id;
  expect([page('b'), page('lava'), page('big'), page('gone')]).toEqual(['b', 'lava', 'big', undefined]);
  // what was asked on the page itself does show there, also when it isn't drawn yet
  expect([page('b', ['2']), page('b', ['2', '4', '5']), page('b', ['4']), page('a', ['2'])]).toEqual(['lava', 'big', 'b', 'a']);
  expect(['a', 'b', 'lava'].map((id) => changesOf(d, id).map((r) => r.asked))).toEqual([[], ['lava', 'bigger'], ['bigger']]);
  // up close the original comes first, whichever of them is open
  const steps = (id: string) => around(d, id).map((x) => x.version?.id ?? `round ${x.round.id}`);
  for (const id of ['b', 'lava', 'x', 'big']) expect(steps(id)).toEqual(['b', 'lava', 'round 3', 'big']);
  expect([steps('a'), steps('gone')]).toEqual([['a'], []]);
  expect(['a', 'big', 'x', 'gone'].map((id) => originOf(d, id))).toEqual(['a', 'b', 'b', 'gone']);
});

test('a change comes into view when there is something of it to see, also when the look was opened again meanwhile', () => {
  const v = { id: 'lava', letter: 'A', name: '', idea: '', stamp: 1 };
  const three = { id: '1', asked: '', three: true, versions: [{ ...v, id: 'a' }] }, change = { id: '2', asked: 'lava', three: false, from: 'a', versions: [] as typeof v[] };
  const d = (...rounds: Drawing['rounds']) => ({ id: 'd', project: '/p', name: '', shape: 'screen' as const, at: 0, state: 'drawing' as const, notes: [], rounds });
  const seen = openedOn(d(three, change));
  expect(seen).toBe('1');
  expect(comesUp(d(three, change), seen)).toBeNull();
  expect(comesUp(d(three, { ...change, versions: [v] }), seen)).toEqual({ round: '2', version: 'lava' });
  // what was there already when it opened stays where it is: the person asked for the other one
  expect(comesUp(d(three, { ...change, versions: [v] }), openedOn(d(three, { ...change, versions: [v] })))).toBeNull();
  expect(roundWith(d(three, { ...change, versions: [v] }), 'a')).toBe('1');
  // three others that are on their way don't take away the look that was opened, but new ones do come up
  const others = { id: '3', asked: '', three: true, versions: [] };
  expect(comesUp(d(three, others), openedOn(d(three, others)))).toBeNull();
  expect(comesUp(d(three, others), '1')).toEqual({ round: '3', version: null });
});

test('ideas that come in after the project is made change nothing in it', async () => {
  let come = (_: { name: string; wishes: [] | NonNullable<Start['wishes']> }) => {};
  const { all, dir } = starts({ think: { ...practiceThinker(0), wishes: () => new Promise((r) => { come = r; }) } });
  const id = all.begin('An app for dinners');
  for (const [q, a] of Object.entries({ ...ALL, first: 'unsure' })) all.answer(id, q as 'who', a);
  await all.make(id, 'Dinners', dir);
  come({ name: 'Late', wishes: [{ label: 'Something else', part: 'x', does: 'y' }] });
  await vi.waitFor(() => expect(all.get(id).wishes).toEqual([]));
  expect(productPage(all.get(id))).toContain('The first screen');
});

test('without Claude the person says it in their own words, and still gets cards', async () => {
  const { all, dir } = starts({ think: { wishes: async () => { throw Error('offline'); }, weigh: async () => { throw Error('offline'); }, cards: async () => { throw Error('offline'); } } });
  const id = all.begin('An app for dinners');
  await vi.waitFor(() => expect(all.get(id).wishes).toEqual([]));
  for (const [q, a] of Object.entries({ who: 'me', where: 'unsure', offline: 'unsure', first: 'Write down what we eat' })) all.answer(id, q as 'who', a);
  await all.make(id, 'Dinners', dir);
  await vi.waitFor(() => expect(all.get(id).cards?.map((c) => c.title)).toEqual(['Write down what we eat', 'Keep a copy of what is in it']));
});

test('a project that can’t be made says why, and nothing of it stays', async () => {
  const { all, dir, made } = starts({ make: maker(async () => { throw Error('not found'); }, () => ['claude'], async () => undefined) });
  const id = all.begin('An app for dinners');
  for (const [q, a] of Object.entries(ALL)) all.answer(id, q as 'who', a);
  await all.make(id, 'Dinners', dir);
  expect(all.get(id).why).toMatch('“cairvio” isn’t on this computer');
  expect(all.get(id).doing).toBeUndefined();
  expect(made).toEqual([]);
  expect(existsSync(join(dir, 'dinners'))).toBe(false);
  mkdirSync(join(dir, 'mine'));
  await all.make(id, 'Mine', dir);
  expect(all.get(id).why).toMatch('already a folder “mine”');
  await all.make(id, 'CON', dir);
  expect(all.get(id).why).toMatch('Windows keeps the name “con”');
});

test('a game in Godot starts as one, and as an ordinary project with a Cairvio that has no such start', async () => {
  for (const old of [false, true]) {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-')), made: string[][] = [];
    const m = maker(async (cwd, args) => {
      if (args[0] !== 'new') return '';
      made.push(args);
      if (old && args.includes('godot')) throw Object.assign(Error('x'), { stderr: 'Cairvio: Invalid --lang: godot\n' });
      const p = join(cwd, args[1]!); mkdirSync(join(p, '.cairvio'), { recursive: true }); writeFileSync(join(p, 'cairvio.json'), '{}'); git(p, 'init', '-q', '-b', 'main');
      return '';
    }, () => ['claude'], async () => undefined);
    await m.make({ ...about(ALL), words: 'A 3D game in Godot about a tower' }, dir);
    expect(made.map((a) => a.includes('godot'))).toEqual(old ? [true, false] : [true]);
  }
});

test('a real project is made by Cairvio, saved once, and finished when the first try stopped halfway', async () => {
  const dir = temp();
  const asked: string[][] = [];
  let broken = true, fetched = 0, online = true;
  const m = maker(async (cwd, args) => {
    asked.push(args);
    if (args[0] === 'new') { const p = join(cwd, args[1]!); mkdirSync(join(p, '.cairvio'), { recursive: true }); writeFileSync(join(p, 'cairvio.json'), '{}'); writeFileSync(join(p, 'package.json'), '{}'); git(p, 'init', '-q', '-b', 'main'); }
    if (args[0] === 'module' && broken) { broken = false; throw Object.assign(Error('x'), { stderr: 'Cairvio: no room\n' }); }
    return '';
  }, () => ['claude', 'codex'], async (cwd) => { fetched++; writeFileSync(join(cwd, 'package-lock.json'), '{}'); if (!online) throw Error('no internet'); });
  await expect(m.make(about(ALL), dir)).rejects.toThrow('couldn’t finish the project: no room');
  const path = await m.make(about(ALL), dir);
  expect(asked).toEqual([['--version'], ['computer', '--agents', 'claude,codex'], ['new', 'dinner-plan', '--agents', 'claude,codex', '--agent-files', 'computer'], ['module', 'add', 'ui'], ['module', 'add', 'ui']]);
  expect(JSON.parse(readFileSync(join(path, '.cairvio/levels.json'), 'utf8'))).toEqual({ phase: 'prototype' });
  expect(git(path, 'log', '--format=%s')).toBe('Start Dinner plan');
  expect(git(path, 'status', '--short', '--ignored')).toBe('');
  expect(git(path, 'ls-files', 'package-lock.json')).toBe('package-lock.json');
  expect(fetched).toBe(1);
  online = false;
  await expect(m.make(about(ALL, { name: 'Other plan' }), dir)).resolves.toBe(join(dir, 'other-plan'));
  writeFileSync(join(path, 'other.txt'), 'mine');
  await m.keep(about(ALL, { path }), { 'docs/STYLE.md': 'x' }, 'The look: A');
  expect(git(path, 'show', '--name-only', '--format=', 'HEAD')).toBe('docs/STYLE.md');
});

test('the pages keep a strange name or answer inside its own place', () => {
  const s = about({ ...ALL, first: 'A | B\n# C' }, { words: 'One\n# Two' });
  const page = productPage(s);
  expect(page).toContain('> One\n> # Two');
  expect(page.match(/^# /gm)).toHaveLength(1);
  const t = tasteOf(`<style>:root{--paper:#fff;--size:16px;--ink: rgb(1, 2, 3)}:root[data-theme="dark"]{--paper:#000}</style>`, { name: 'A', idea: 'B' });
  expect(t.colours).toEqual([{ name: 'paper', day: '#fff', night: '#000' }, { name: 'ink', day: 'rgb(1, 2, 3)' }]);
  expect(stylePage(s, t, '2026-12-23')).toContain('| --paper | #fff | #000 |');
  expect(stylePage(s, t, '2026-12-23')).not.toContain('Google Fonts');
  expect(stylePage(s, t, '2026-12-23', '', ['Besley'])).toContain('**Its letters.** Besley, from Google Fonts');
  expect(plainCards(about({ ...ALL, who: 'me' })).map((c) => c.title)).toEqual(['Pick meals', 'Keep a copy of what is in it', 'Use it without internet']);
});

test('looks are asked for as looks, and earlier ones are left out', () => {
  const ask = (looks?: string[]) => drawPrompt({ shape: 'screen', words: 'x', notes: [], three: true, ...(looks ? { looks } : {}) });
  expect(ask(['Market sign'])).toMatch(/want other ones: Market sign[\s\S]*C goes all the way/);
  expect(ask(['Market sign'])).not.toContain('differ in their idea');
  expect(ask()).toContain('differ in their idea');
});

test('there is always a way to say something while a project starts', async () => {
  const asked: string[] = [];
  const thought = practiceThinker(0);
  const { all, studio, dir } = starts({ think: { ...thought, wishes: (w) => { asked.push(w); return thought.wishes(w); } } });
  const id = all.begin('An app for dinners');
  await expect(all.say(id, '  ')).rejects.toThrow('Say something');
  // before it is made the words belong to the idea, and the ideas are thought of again
  await all.say(id, 'Also for my parents');
  expect(all.get(id).words).toBe('An app for dinners\nAlso for my parents');
  await vi.waitFor(() => expect(asked).toEqual(['An app for dinners', 'An app for dinners\nAlso for my parents']));
  await vi.waitFor(() => expect(all.get(id).wishes).toHaveLength(3));
  for (const [q, a] of Object.entries({ who: 'house', where: 'phone', offline: 'yes', first: 'Pick meals for the week' })) all.answer(id, q as 'who', a);
  const before = all.get(id).wishes;
  await all.say(id, 'And quick');
  expect(all.get(id).wishes).toBe(before);
  await expect(all.say(id, 'x'.repeat(4000))).rejects.toThrow('shorter');
  await all.make(id, 'Dinner plan', dir);
  const d = () => studio.get(all.get(id).drawing!);
  // while it still draws: that round stops, and three new looks hear the words
  const others = vi.spyOn(studio, 'others');
  await all.say(id, 'More like a cartoon');
  expect(others.mock.calls.at(-1)![1]).toContain('What I said about the look: More like a cartoon');
  expect(all.get(id).words).not.toContain('cartoon');
  await vi.waitFor(() => expect(d().state).toBe('ready'));
  const round = d().rounds.filter((r) => r.three).at(-1)!;
  expect(round.versions).toHaveLength(3);
  // with a look picked the words change that one, and the pick stays
  all.pick(id, round.versions[1]!.id);
  await all.say(id, 'Bigger letters');
  await vi.waitFor(() => expect(d().state).toBe('ready'));
  expect(others).toHaveBeenCalledTimes(1);
  expect(d().rounds.at(-1)).toMatchObject({ three: false, from: round.versions[1]!.id, asked: 'Bigger letters' });
  expect(chosen(all.get(id), d())!.id).toBe(d().rounds.at(-1)!.versions[0]!.id);
  await all.agree(id);
  await expect(all.say(id, 'Too late')).rejects.toThrow('session');
});

test('words said quickly after each other are all heard, and a pick in between counts', async () => {
  let failed = false, slow = false;
  const thought = practiceThinker(0), heard: string[] = [];
  const kit = starts({ think: { ...thought, wishes: (w) => (failed ? Promise.reject(Error('offline')) : thought.wishes(w)) } });
  const { all, dir } = kit;
  const quick = practiceDrawer(0);
  // slow: it draws nothing until it is stopped
  const studio = new Studio(join(dir, 'other'), (w) => { heard.push(w.words); return slow ? new Promise((_, no) => { w.stop.signal.addEventListener('abort', () => no(Error('stopped'))); }) : quick(w); }, async () => [], () => undefined);
  Object.assign(kit.tools.draw, { make: (p: string, w: string) => studio.make(p, 'screen', w, 'The first screen'), others: (id: string, w: string) => studio.others(id, w), change: (id: string, v: string, w: string) => studio.again(id, v, w, false), halt: (id: string) => studio.halt(id), get: (id: string) => studio.get(id), html: (id: string, v: string) => studio.html(id, v) });
  const id = all.begin('An app for dinners');
  await vi.waitFor(() => expect(all.get(id).wishes).toHaveLength(3));
  // thinking again without internet keeps the ideas that were there
  failed = true;
  await all.say(id, 'Also for my parents');
  await new Promise((r) => setTimeout(r, 20));
  expect(all.get(id).wishes).toHaveLength(3);
  for (const [q, a] of Object.entries({ who: 'house', where: 'phone', offline: 'yes', first: 'Pick meals for the week' })) all.answer(id, q as 'who', a);
  slow = true;
  await all.make(id, 'Dinner plan', dir);
  await Promise.all([all.say(id, 'ONE'), all.say(id, 'TWO')]);
  expect(all.get(id).look).toBe('ONE\nTWO');
  expect(heard.at(-1)).toContain('ONE\nTWO');
  slow = false;
  await all.say(id, 'THREE');
  const d = () => studio.get(all.get(id).drawing!);
  await vi.waitFor(() => expect(d().state).toBe('ready'));
  const looks = d().rounds.at(-1)!.versions;
  all.pick(id, looks[0]!.id);
  slow = true;
  await all.say(id, 'BIGGER');
  // the same look again, while its change is being drawn
  all.pick(id, looks[0]!.id);
  slow = false;
  await all.say(id, 'RED');
  expect(heard.at(-1)).toBe('BIGGER\nRED');
  await vi.waitFor(() => expect(d().state).toBe('ready'));
  expect(chosen(all.get(id), d())!.id).toBe(d().rounds.at(-1)!.versions[0]!.id);
  // the look itself again takes its change away
  all.pick(id, looks[0]!.id);
  expect(chosen(all.get(id), d())!.id).toBe(looks[0]!.id);
  slow = true;
  await all.say(id, 'ROUND');
  all.pick(id, looks[1]!.id);
  slow = false;
  await all.say(id, 'BLUE');
  expect(heard.at(-1)).toBe('BLUE');
  await vi.waitFor(() => expect(d().state).toBe('ready'));
  expect(chosen(all.get(id), d())!.id).toBe(d().rounds.at(-1)!.versions[0]!.id);
});

test('a new request comes under what was there, with its looks under it, and nothing goes away', async () => {
  const { all, dir, studio } = starts();
  const id = all.begin('An app for dinners');
  await vi.waitFor(() => expect(all.get(id).wishes).not.toBeNull());
  await all.say(id, 'for the whole week');
  for (const [q, a] of Object.entries(ALL)) all.answer(id, q as 'who', a);
  all.answer(id, 'where', null);
  all.answer(id, 'where', 'both');
  expect(wordsOf(all.get(id))).toEqual(['An app for dinners', 'for the whole week']);
  expect(answersChanged(all.get(id)).map((x) => x.text)).toEqual(['Where do you use it most? You changed “On a phone” to “Both”']);
  await all.make(id, 'Dinners', dir);
  const d = () => studio.get(all.get(id).drawing!), ready = () => vi.waitFor(() => expect(d().state).toBe('ready'));
  await ready();
  const first = d().rounds[0]!;
  const beats = () => storyOf(all.get(id), d()).map((b) => (b.kind === 'said' || b.kind === 'did' ? `${b.kind}: ${b.text}${b.kind === 'said' && b.lost ? ` (${b.lost})` : ''}` : `${b.kind} ${'round' in b ? d().rounds.indexOf(b.round) : b.text}`));
  const asked = all.say(id, 'with the sockets on it');
  // it stands there the moment it is sent
  expect(beats()).toEqual(['looks 0', 'said: with the sockets on it']);
  await asked;
  await ready();
  expect(beats()).toEqual(['looks 0', 'said: with the sockets on it', 'looks 1']);
  // one of the first three can still be picked, and changed
  all.pick(id, first.versions[0]!.id);
  await all.say(id, 'make the floor lava');
  await ready();
  all.looks(id, 'too dark');
  await ready();
  const name = first.versions[0]!.name;
  expect(beats()).toEqual(['looks 0', 'said: with the sockets on it', 'looks 1', `did: You picked ${name}`, 'said: make the floor lava', 'change 2', 'said: too dark', 'looks 3']);
  expect(d().rounds[0]).toEqual(first);
  // two quick ones both stand there at once, and one that was stopped before anything was drawn says what became of it
  const one = all.say(id, 'more blue'), two = all.say(id, 'and rounder');
  expect(beats().slice(-2)).toEqual(['said: more blue', 'said: and rounder']);
  await Promise.all([one, two]);
  await ready();
  expect(beats().slice(-3)).toEqual(['said: more blue (Taken along with what you said next)', 'said: and rounder', 'looks 4']);
  // a word that can't be sent now goes back to the box, and doesn't stand here twice
  const had = all.get(id).past!.length;
  await expect(all.say(id, 'x'.repeat(4001))).rejects.toThrow('more than fits');
  expect(all.get(id).past).toHaveLength(had);
});

test('a start from before the history shows what was said, and a request without a drawing says so', () => {
  const v = (id: string) => ({ id, letter: 'A', name: id, idea: '', stamp: 1 });
  const d = { id: 'd', project: '/p', name: '', shape: 'screen' as const, at: 0, state: 'ready' as const, notes: [], rounds: [{ id: '1', asked: 'Three looks', three: true, versions: [v('a')] }, { id: '2', asked: 'lava', three: false, from: 'a', versions: [{ ...v('b'), hand: { at: 50, times: 2 } }] }, { id: '3', asked: 'Three other looks', three: true, versions: [v('c')] }] };
  const says = (s: Start) => storyOf(s, d).map((b) => (b.kind === 'said' || b.kind === 'did' ? b.text + (b.kind === 'said' && b.lost ? ` / ${b.lost}` : '') : `${b.kind} ${'round' in b ? b.round.id : ''}`));
  expect(says(about(ALL, { look: 'my sockets' }))).toEqual(['looks 1', 'lava', 'change 2', 'my sockets', 'looks 3', 'You changed b, with “lava” by hand, 2 times']);
  const past = [{ id: 'x', at: 60, kind: 'asked' as const, text: 'blue', round: 'gone' }, { id: 'y', at: 70, kind: 'asked' as const, text: 'green', round: 'gone too' }];
  expect(says(about(ALL, { past })).slice(-2)).toEqual(['blue / Nothing was drawn for this', 'green / Nothing was drawn for this']);
  expect(says(about(ALL, { past: [{ ...past[0]!, joined: true }, past[1]!] })).slice(-2)[0]).toBe('blue / Taken along with what you said next');
  // typed while the first three were on their way: it stands above them
  expect(storyOf(about(ALL, { look: 'my sockets' }), { ...d, rounds: d.rounds.slice(0, 1) }).map((b) => b.kind)).toEqual(['said', 'looks']);
});

test('what was said before the history keeps its place when they ask for others', async () => {
  const { all, dir, studio, file, tools } = starts();
  const id = all.begin('An app for dinners');
  await vi.waitFor(() => expect(all.get(id).wishes).not.toBeNull());
  for (const [q, a] of Object.entries(ALL)) all.answer(id, q as 'who', a);
  await all.make(id, 'Dinners', dir);
  const d = () => studio.get(all.get(id).drawing!), ready = () => vi.waitFor(() => expect(d().state).toBe('ready'));
  await ready();
  await all.say(id, 'my sockets');
  await ready();
  // as the version before this one kept it
  writeFileSync(file, JSON.stringify((JSON.parse(readFileSync(file, 'utf8')) as Start[]).map(({ past: _past, ...s }) => s)));
  const again = new Starts(file, tools);
  again.looks(id);
  await ready();
  expect(storyOf(again.get(id), d()).map((b) => ('text' in b ? b.text : b.kind))).toEqual(['looks', 'my sockets', 'looks', 'You asked for three other looks', 'looks']);});

test('a damaged list of new projects is set aside, so the next one doesn’t write over it', () => {
  const { file, tools } = starts();
  writeFileSync(file, '[{ half');
  const again = new Starts(file, tools);
  expect(again.list()).toEqual([]);
  again.begin('An app for walks');
  expect(readFileSync(`${file}.unreadable`, 'utf8')).toBe('[{ half');
});

test('two pages that are left at once are both committed, and a lock of somebody else is waited for and left alone', async () => {
  const dir = temp();
  git(dir, 'init', '-q');
  writeFileSync(join(dir, 'a.md'), 'a'); writeFileSync(join(dir, 'b.md'), 'b'); writeFileSync(join(dir, 'c.md'), 'c');
  await Promise.all([commit(dir, ['a.md'], 'A'), commit(dir, ['b.md'], 'B')]);
  expect(git(dir, 'log', '--format=%s').split('\n').sort()).toEqual(['A', 'B']);
  const lock = join(dir, '.git', 'index.lock');
  writeFileSync(lock, '');
  setTimeout(() => rmSync(lock), 600);
  await commit(dir, ['c.md'], 'C');
  expect(git(dir, 'log', '-1', '--format=%s')).toBe('C');
  writeFileSync(join(dir, 'c.md'), 'c2'); writeFileSync(lock, '');
  await expect(commit(dir, ['c.md'], 'C2')).rejects.toThrow('Something else is using git');
  expect(existsSync(lock)).toBe(true);
});

test('after a restart the big choices are looked for again, also when an ideas board waits to move along', async () => {
  const kit = starts(), think = practiceThinker(0), asked: string[] = [], at = temp(), shelf = new StormShelf(at), loose = new LooseBoards(at, shelf);
  writeFileSync(kit.file, JSON.stringify([about(ALL)]));
  let all: Starts | undefined;
  const { settle } = handleLoose(() => undefined, stormBoard({ shelf, known: (p) => p, changed: () => undefined, page: () => '' }), loose, () => all!.list());
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  // as in the window: something changes while the list is still being made
  all = new Starts(kit.file, { ...kit.tools, think: { ...think, weigh: (...a) => { asked.push('weigh'); return think.weigh(...a); } }, changed: () => settle() });
  await vi.waitFor(() => expect(all!.get('a').weighed?.busy).toBeFalsy());
  expect([asked.length, all.get('a').weighed]).toEqual([1, expect.not.objectContaining({ failed: expect.anything() })]);
  warn.mockRestore();
});
