import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { firstCardWords, firstRules, nameFrom, repairCards, toFound, type Judge, type Talked } from '../src/engine/quick';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { Starts, type First, type Maker, type Thinker } from '../src/engine/starting';
import { makeFolder } from '../src/engine/workshop';
import { isPlaying, isSettled, promisesIn, whereQuick } from '../src/shared/quick';
import type { QuickLook } from '../src/shared/types';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-first-'));
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
beforeAll(() => { for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) process.env[k] = v; });

const WISH = 'An app that plans our dinners for the week, with a shopping list';
const row = (kind: string, say: string, more: Record<string, string> = {}) => ({ kind, say, quote: '', why: '', fix: '', size: 'Small', ...more });
const RAW = { base: 'good', because: 'Each can be repaired by itself.', points: [
  row('said', 'There is a shopping list', { quote: 'shopping list' }), row('extra', 'It gives ideas'), row('extra', 'You can tick things off'),
  row('weak', 'It is all in one piece', { why: 'A change breaks the rest.', fix: 'Take it apart' }), row('next', 'You add a dish.', { fix: 'Add your own dishes' }),
] };

function quick({ judge = async (_f, t) => toFound(RAW, t.said), maker = practiceMaker(), think = practiceThinker(0), make }: { judge?: Judge; maker?: Maker; think?: Thinker; make?: First['make'] } = {}) {
  const dir = temp(), file = join(dir, 'starts.json'), talks = new Map<string, Talked>(), over: string[] = [], asks: (string | undefined)[] = [];
  let working = false;
  const first: First = {
    make: make ?? (async (s, nth, asked) => {
      asks.push(asked);
      const session = `${nth}aaaaaaa-s`, at = await makeFolder(s.path!, session, undefined, true);
      writeFileSync(join(at.folder, 'app.js'), `// version ${nth}\n`);
      talks.set(session, { said: [asked ? `${s.words}\n\n${asked}` : s.words], told: 'Your first version is there.' });
      return { session, ...at };
    }),
    talked: async (id) => talks.get(id) ?? { said: [], told: '' }, busy: () => working, judge: vi.fn(judge), over: (all) => { over.push(...all); }, packages: vi.fn(async () => undefined),
  };
  const tools = { think, maker, first, place: async () => undefined, made: () => undefined, changed: () => undefined, draw: {} as never };
  return { dir, file, tools, talks, over, asks, first, work: (on: boolean) => { working = on; }, all: new Starts(file, tools) };
}
const begun = async (q: ReturnType<typeof quick>) => {
  const id = q.all.quick(WISH, q.dir);
  await vi.waitFor(() => { expect(q.all.get(id).quick!.versions).toHaveLength(1); expect(q.all.get(id).doing).toBeUndefined(); }, { timeout: 30_000 });
  return id;
};

test('a first version is made without a single question, in a folder of its own beside an empty project', async () => {
  const q = quick(), id = await begun(q), s = q.all.get(id);
  expect(s).toMatchObject({ name: 'Dinner plan', path: join(q.dir, 'dinner-plan'), answers: {} });
  expect(isPlaying(s)).toBe(true);
  expect(isSettled(s)).toBe(false);
  const { folder } = s.quick!.versions[0]!;
  expect(existsSync(join(folder, 'app.js'))).toBe(true);
  expect(existsSync(join(s.path!, 'app.js'))).toBe(false);
  // nothing claims that something was decided
  expect(readFileSync(join(s.path!, 'docs/PRODUCT.md'), 'utf8')).toContain('Nothing is decided yet');
  expect(existsSync(join(s.path!, 'docs/ARCHITECTURE.md'))).toBe(false);
  await expect(q.all.say(id, 'make it blue')).rejects.toThrow('in the talk of your version');
});

test('its packages are its own, and those of the project are never touched', async () => {
  const project = temp();
  git(project, 'init', '-b', 'main');
  writeFileSync(join(project, 'package.json'), '{}');
  mkdirSync(join(project, 'node_modules'));
  git(project, 'add', 'package.json'); git(project, 'commit', '-m', 'x');
  expect(existsSync(join((await makeFolder(project, 'aaaaaaaa', undefined, true)).folder, 'node_modules'))).toBe(false);
  expect(existsSync(join((await makeFolder(project, 'bbbbbbbb')).folder, 'node_modules'))).toBe(true);
});

test('a name is found without help, and a folder that is taken gets a number', async () => {
  expect(nameFrom(WISH)).toBe('Plans dinners');
  expect(nameFrom('!!')).toBe('First version');
  const q = quick({ think: { ...practiceThinker(0), wishes: async () => { throw Error('offline'); } } });
  mkdirSync(join(q.dir, 'plans-dinners'));
  expect(q.all.get(await begun(q)).name).toBe('Plans dinners 2');
});

test('one that stops halfway goes on where it was, also after the program closed', async () => {
  const keep = practiceMaker(), made = vi.fn(keep.make);
  let fails = true;
  const q = quick({ maker: { ...keep, make: made }, make: async (s, nth) => { if (fails) throw Error('The disk is full.'); return { session: `s${nth}`, folder: s.path!, topic: 'live-x' }; } });
  const id = q.all.quick(WISH, q.dir);
  await vi.waitFor(() => expect(q.all.get(id)).toMatchObject({ why: 'The disk is full.' }));
  const again = new Starts(q.file, q.tools);
  expect(again.get(id)).toMatchObject({ path: join(q.dir, 'dinner-plan'), quick: { versions: [] } });
  fails = false;
  await again.quickOn(id);
  expect(again.get(id).quick!.versions).toHaveLength(1);
  expect(again.get(id).why).toBeUndefined();
  expect(made).toHaveBeenCalledTimes(1);
});

test('trying again follows the version that was played, not the newest one', async () => {
  const ways: (string | undefined)[] = [], q = quick({ make: async (_s, nth, _asked, made) => { ways.push(made); return { session: `s${nth}`, folder: q.dir, topic: 'live-x', made: made ?? 'code' }; } }), id = await begun(q);
  await q.all.another(id, 'the same in Godot', 's1', 'godot');
  await q.all.another(id, 'calmer', 's1');
  expect(ways).toEqual([undefined, 'godot', 'code']);
});

test('another version stands beside the first, and starts from the same wish', async () => {
  const q = quick(), id = await begun(q);
  await expect(q.all.another(id, ' ')).rejects.toThrow('Say first');
  const session = await q.all.another(id, 'A calmer look');
  const { versions } = q.all.get(id).quick!;
  expect(versions.map((v) => v.asked)).toEqual([undefined, 'A calmer look']);
  expect(versions[1]!.session).toBe(session);
  expect(readFileSync(join(versions[0]!.folder, 'app.js'), 'utf8')).toContain('version 1');
  expect(q.talks.get(session)!.said[0]).toBe(`${WISH}\n\nA calmer look`);
  await q.all.another(id, 'x'); await q.all.another(id, 'y');
  await expect(q.all.another(id, 'z')).rejects.toThrow('4 versions already');
  const bad = quick({ make: async (_s, nth) => { if (nth > 1) throw Error('No room.'); return { session: 's1', folder: q.dir, topic: 'live-x' }; } }), other = await begun(bad);
  await expect(bad.all.another(other, 'x')).rejects.toThrow('No room.');
  expect(bad.all.get(other).quick!.versions).toHaveLength(1);
});

test('only what the person really said becomes a promise', () => {
  const found = toFound({ ...RAW, points: [...RAW.points,
    row('said', 'It syncs with your calendar', { quote: 'syncs with my calendar' }), row('said', 'It is fast'),
    row('liked', 'The list fills itself', { quote: 'I like how the list “fills  itself”' }), row('liked', 'The list fills itself', { quote: 'fills itself' }),
  ] }, [WISH, 'i like how the list "fills itself"!']);
  expect(found.keeps.map((k) => [k.say, k.from])).toEqual([['There is a shopping list', 'said'], ['The list fills itself', 'liked']]);
  expect(found.extras.map((e) => e.say)).toEqual(['It gives ideas', 'You can tick things off']);
  expect(found.next).toEqual({ title: 'Add your own dishes', what: 'You add a dish.', size: 'Small' });
  expect(toFound({ points: [] }, [WISH])).toMatchObject({ keeps: [], weak: [], advice: 'repair' });
  expect(toFound({ base: 'wrong', points: [] }, [WISH]).advice).toBe('again');
});

test('a yes to repair makes the version the start of the project, with what it keeps, what goes and what is weak', async () => {
  const q = quick(), id = await begun(q), { session, folder } = q.all.get(id).quick!.versions[0]!, path = q.all.get(id).path!;
  await expect(q.all.goOn(id)).rejects.toThrow('Look at the version first');
  await q.all.buildOn(id, session);
  // looking saves nothing
  expect(git(folder, 'status', '--porcelain')).toContain('app.js');
  q.all.settle(id, 'e1', 'out'); q.all.settle(id, 'e2', 'keep');
  expect(promisesIn(q.all.get(id).quick!.look!).map((k) => k.from)).toEqual(['said', 'kept']);
  await q.all.goOn(id);
  const s = q.all.get(id);
  expect(s.why).toBeUndefined();
  expect(s.quick!.end).toEqual({ session, way: 'repair' });
  expect(readFileSync(join(path, 'app.js'), 'utf8')).toContain('version 1');
  expect(git(path, 'status', '--porcelain')).toBe('');
  expect(s.cards!.map((c) => c.title)).toEqual(['Take out what you didn’t want', 'Take it apart', 'Add your own dishes']);
  const page = readFileSync(join(path, 'docs/PRODUCT.md'), 'utf8');
  expect(page).toContain('- There is a shopping list (asked by the owner)');
  expect(page).toContain('- You can tick things off (kept by the owner)');
  expect(page).toMatch(/## What has to go[\s\S]*- It gives ideas/);
  expect(q.over).toEqual([session]);
  expect(isSettled(s)).toBe(true);
  await expect(q.all.another(id, 'x')).rejects.toThrow('built on this version already');
});

test('built again, the project gets none of its code and the version stays as the example', async () => {
  const q = quick(), id = await begun(q), one = q.all.get(id).quick!.versions[0]!, path = q.all.get(id).path!;
  await q.all.buildOn(id, one.session);
  q.all.way(id, 'again');
  await q.all.goOn(id);
  expect(q.all.get(id).quick!.end).toEqual({ session: one.session, way: 'again' });
  expect(existsSync(join(path, 'app.js'))).toBe(false);
  expect(git(path, 'show', `${one.topic}:app.js`)).toContain('version 1');
  expect(q.first.packages).not.toHaveBeenCalled();
  expect(readFileSync(join(path, 'docs/PRODUCT.md'), 'utf8')).toContain(one.topic);
  expect(q.all.get(id).cards!.length).toBeGreaterThan(0);
  expect(firstCardWords('Plan', 'again', one)).toContain('copy no code');
  expect(firstCardWords('Plan', 'repair', one)).not.toContain(one.topic);
});

test('a look counts for the code and the words it was about, and going back keeps what was chosen', async () => {
  const q = quick(), id = await begun(q), { session, folder } = q.all.get(id).quick!.versions[0]!;
  q.work(true);
  await expect(q.all.buildOn(id, session)).rejects.toThrow('still working');
  q.work(false);
  await q.all.buildOn(id, session);
  q.all.settle(id, 'k1', 'off');
  q.all.playOn(id);
  expect(whereQuick(q.all.get(id).quick!, false)).toBe('Playing with it');
  await q.all.buildOn(id, session);
  expect(q.first.judge).toHaveBeenCalledTimes(1);
  expect(q.all.get(id).quick!.look).toMatchObject({ open: true, keeps: [{ off: true }] });
  // changed behind its back: a yes would be about something else
  writeFileSync(join(folder, 'app.js'), 'changed');
  await expect(q.all.goOn(id)).rejects.toThrow('changed since');
  q.all.playOn(id);
  await q.all.buildOn(id, session);
  expect(q.first.judge).toHaveBeenCalledTimes(2);
  expect(q.all.get(id).quick!.look!.keeps[0]!.off).toBeUndefined();
});

test('a look that fails or is cut off changes nothing and can be done again', async () => {
  let fails = true;
  const q = quick({ judge: async (_f, t) => { if (fails) throw Error('limit'); return toFound(RAW, t.said); } }), id = await begun(q), { session } = q.all.get(id).quick!.versions[0]!;
  await q.all.buildOn(id, session);
  expect(q.all.get(id).quick!.look!.why).toContain('try it again');
  await expect(q.all.goOn(id)).rejects.toThrow('Look at the version first');
  fails = false;
  await q.all.buildOn(id, session);
  expect(q.all.get(id).quick!.look).toMatchObject({ keeps: [{ say: 'There is a shopping list' }] });
  expect(q.all.get(id).quick!.look!.why).toBeUndefined();
  // closed halfway a look
  const kept = JSON.parse(readFileSync(q.file, 'utf8')) as { quick: { look: QuickLook } }[];
  kept[0]!.quick.look.busy = true;
  writeFileSync(q.file, JSON.stringify(kept));
  const after = new Starts(q.file, q.tools);
  expect(after.get(id).quick!.look).toBeUndefined();
  await after.buildOn(id, session);
  expect(q.first.judge).toHaveBeenCalledTimes(3);
});

test('when git can’t bring the two together the project stays as it was, and the yes can be given again', async () => {
  const q = quick(), id = await begun(q), { session } = q.all.get(id).quick!.versions[0]!, path = q.all.get(id).path!;
  await q.all.buildOn(id, session);
  writeFileSync(join(path, 'app.js'), 'mine');
  await q.all.goOn(id);
  expect(q.all.get(id).why).toContain('Git didn’t take it');
  expect(q.all.get(id).quick!.end).toBeUndefined();
  expect(readFileSync(join(path, 'app.js'), 'utf8')).toBe('mine');
  execFileSync('rm', [join(path, 'app.js')]);
  await q.all.goOn(id);
  expect(q.all.get(id).quick!.end).toBeDefined();
  expect(q.all.get(id).why).toBeUndefined();
});

test('a yes that is cut off halfway can only be finished, and never leaves two versions in one project', async () => {
  const q = quick(), id = await begun(q), one = q.all.get(id).quick!.versions[0]!, other = await q.all.another(id, 'calmer');
  let cut = () => {};
  q.first.packages = () => new Promise((_r, fail) => { cut = () => fail(Error('cut')); });
  await q.all.buildOn(id, one.session);
  const going = q.all.goOn(id);
  await vi.waitFor(() => expect(q.all.get(id).doing).toBe('Fetching its packages'), { timeout: 10_000 });
  // what is on disk now is what the program finds after it closed
  const kept = join(q.dir, 'kept.json');
  writeFileSync(kept, readFileSync(q.file));
  cut(); await going;
  q.first.packages = async () => undefined;
  const after = new Starts(kept, q.tools);
  await expect(after.buildOn(id, other)).rejects.toThrow('Finish that first');
  expect(() => after.way(id, 'again')).toThrow('Finish that first');
  await after.goOn(id);
  expect(after.get(id).quick).toMatchObject({ end: { session: one.session, way: 'repair' } });
  expect(after.get(id).quick!.going).toBeUndefined();
  expect(git(after.get(id).path!, 'log', '--format=%s').split('\n').filter((l) => l.startsWith('The first version'))).toHaveLength(1);
});

test('no look is needed to go on, and what the person filled in comes along', async () => {
  const q = quick({ judge: async () => { throw Error('not signed in'); } }), id = await begun(q), one = q.all.get(id).quick!.versions[0]!, path = q.all.get(id).path!;
  writeFileSync(join(one.folder, '.gitignore'), 'data/\n');
  mkdirSync(join(one.folder, 'data')); writeFileSync(join(one.folder, 'data/week.json'), '{"Mon":"Soup"}');
  await q.all.buildOn(id, one.session);
  q.all.unlooked(id);
  await q.all.goOn(id);
  expect(q.all.get(id)).toMatchObject({ quick: { end: { way: 'repair' } }, cards: [{ title: 'Put tests around what it does' }] });
  expect(readFileSync(join(path, 'data/week.json'), 'utf8')).toContain('Soup');
  expect(git(path, 'status', '--porcelain')).toBe('');
});

test('a yes waits for every version that is still being made', async () => {
  const q = quick(), id = await begun(q), { session } = q.all.get(id).quick!.versions[0]!, other = await q.all.another(id, 'calmer');
  await q.all.buildOn(id, session);
  q.first.busy = (x) => x === other;
  await expect(q.all.goOn(id)).rejects.toThrow('version 2');
  expect(q.over).toEqual([]);
});

test('the rules keep what the agent may do, and name the versions it leaves alone', () => {
  const rules = firstRules({ folder: '/a', topic: 'live-a', sees: true, others: ['/b'] });
  for (const part of ['no questions', 'Don’t commit', 'What you may do on this computer stays as it is', '`/b`', 'PORT'].map((x) => x.replace('Don’t', 'Don\'t'))) expect(rules).toContain(part);
  expect(repairCards({ extras: [], weak: [] } as unknown as QuickLook)).toHaveLength(1);
});

test('a first version gets what is theirs from other projects, and nobody is asked', async () => {
  const one = { key: 'shelf:week', name: 'Week', app: 'Trips', does: 'Shows a week.', kind: 'part' as const, why: 'It shows the dinners.' };
  const q = quick(), seen: unknown[] = [], make = q.first.make;
  q.first.make = async (s, ...rest) => { seen.push(s.again); return make(s, ...rest); };
  const all = new Starts(q.file, { ...q.tools, again: { fits: async () => [one, { ...one, key: 'find:1', licence: 'MIT' }, { ...one, key: 'find:2', loose: true as const }], unseen: () => 0, look: async () => undefined } });
  const id = all.quick(WISH, q.dir);
  await vi.waitFor(() => expect(all.get(id).quick!.versions).toHaveLength(1), { timeout: 30_000 });
  expect(seen).toEqual([{ settled: true, found: [{ ...one, use: true }] }]);
});

test('a first version starts just the same when the other projects can\'t be read', async () => {
  const q = quick(), all = new Starts(q.file, { ...q.tools, again: { fits: async () => { throw Error('limit'); }, unseen: () => 0, look: async () => undefined } });
  const id = all.quick(WISH, q.dir);
  await vi.waitFor(() => expect(all.get(id).quick!.versions).toHaveLength(1), { timeout: 30_000 });
  expect(all.get(id).again).toBeUndefined();
});

test('while a yes is carried out nothing can be said to a version, and a try that fails later can only be finished', async () => {
  const q = quick(), id = await begun(q), { session } = q.all.get(id).quick!.versions[0]!;
  const keep = q.tools.maker.keep.bind(q.tools.maker);
  await q.all.buildOn(id, session);
  expect(q.all.saving(id)).toBe(false);
  let fails = true;
  q.tools.maker.keep = async (...a) => { expect(q.all.saving(id)).toBe(true); if (fails) throw Error('disk full'); return keep(...a); };
  await q.all.goOn(id);
  expect(q.all.get(id).quick!.going).toBeDefined();
  const lock = join(q.all.get(id).quick!.versions[0]!.folder, 'later.js');
  writeFileSync(lock, 'x');
  const { folder } = q.all.get(id).quick!.versions[0]!, index = git(folder, 'rev-parse', '--git-path', 'index.lock');
  writeFileSync(index, '');
  await q.all.goOn(id);
  expect(q.all.get(id).why).toMatch(/Git/);
  expect(q.all.get(id).quick!.going).toBeDefined();
  rmSync(index); fails = false;
  await q.all.goOn(id);
  expect([q.all.get(id).quick!.end?.session, q.all.saving(id)]).toEqual([session, false]);
});

test('a version nobody read says so, and is read when they ask again', async () => {
  let fails = true;
  const q = quick({ judge: async (_f, t) => { if (fails) throw Error('limit'); return toFound(RAW, t.said); } }), id = await begun(q), { session } = q.all.get(id).quick!.versions[0]!;
  await q.all.buildOn(id, session); q.all.unlooked(id);
  expect(q.all.get(id).quick!.look!.unread).toBe(true);
  q.all.playOn(id); fails = false;
  await q.all.buildOn(id, session);
  expect(q.all.get(id).quick!.look!.unread).toBeUndefined();
  expect(q.all.get(id).quick!.look!.keeps).toHaveLength(1);
});

test('says at once that it is at it, also when the code takes long to read', async () => {
  const q = quick(), id = await begun(q), { session } = q.all.get(id).quick!.versions[0]!, talked = q.first.talked;
  let go = () => undefined as void;
  q.first.talked = async (of) => { await new Promise<void>((r) => { go = () => r(); }); return talked(of); };
  const looks = q.all.buildOn(id, session);
  expect(q.all.get(id).quick!.look).toMatchObject({ session, open: true, busy: true });
  // they can go back meanwhile, and nothing they say is refused
  q.all.playOn(id);
  expect(q.all.saving(id)).toBe(false);
  go(); await looks;
  expect(q.all.get(id).quick!.look).toMatchObject({ open: false, keeps: [{ say: 'There is a shopping list' }] });
  // what couldn't be read says why, and what was found before stays
  q.first.talked = async () => { throw Error('disk'); };
  await expect(q.all.buildOn(id, session)).rejects.toThrow('disk');
  expect(q.all.get(id).quick!.look).toMatchObject({ open: false, keeps: [{ say: 'There is a shopping list' }] });
  expect(q.all.get(id).quick!.look!.busy).toBeUndefined();
});
