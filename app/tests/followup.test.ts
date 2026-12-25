import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { CARDS_FILE, toCard } from '../src/engine/chatcards';
import { barCard, bigIn, cardOf } from '../src/engine/barcards';
import { askAdvice } from '../src/engine/advice';
import { Room } from '../src/engine/room';
import { holdsBack, keepHere } from '../src/engine/followup';
import { withCame, withoutPointed } from '../src/engine/pointed';
import { Session, type Tools } from '../src/engine/session';
import { barCards } from '../src/main/barcards';
import { handleChatCards } from '../src/main/chatcards';
import { broughtAlong, followUps } from '../src/main/followup';
import { swapping } from '../src/main/swap';
import { comingUp } from '../src/shared/followup';
import type { Advice, Card, CardList, SessionInfo } from '../src/shared/types';

const card = (title: string, more: object) => ({ title, show: [{ text: `${title}, so you can use it.` }], button: 'board', kind: 'feature', ...more });
const BOX = card('Draw the box on a crooked scan', { asked: true, on: 'this' });
const HOUSE = card('A house with more floors', { asked: true, on: 'Draw the box on a crooked scan' });
const ALONE = card('A dark look', { asked: true });

/** House Twin: one floor is being built in the talk "floor", and its agent writes `writes` in each turn. */
function twin(writes: (unknown[] | null)[]) {
  const notes = mkdtempSync(join(tmpdir(), 'cairvio follow ')), sent: string[] = [], main = new Set<string>(), board: Card[] = [], bodies: string[] = [], dropped: number[] = [], shut: string[] = [];
  const on = { down: false, breaks: 0, slow: null as Promise<void> | null, tight: false, advice: null as Advice | null, says: 'Fine.', clean: false, fails: 0, back: '' };
  let after = () => {};
  const tools = {
    query: (p: { options: Options; prompt: AsyncIterable<unknown> }) => Object.assign((async function* () {
      for await (const m of p.prompt) {
        sent.push(String((m as { message: { content: string } }).message.content));
        const next = writes.shift();
        if (next) { mkdirSync(join(notes, 'floor'), { recursive: true }); writeFileSync(join(notes, 'floor', CARDS_FILE), JSON.stringify(next)); }
        yield { type: 'assistant', uuid: `u${sent.length}`, parent_tool_use_id: null, message: { content: [{ type: 'text', text: on.says }] } };
        yield { type: 'result', subtype: 'success', is_error: false };
      }
    })(), { interrupt: async () => {} }),
    history: async () => [], signIn: async () => true, notes, changed: () => after(), asks: () => true, cards: () => true,
  } as unknown as Tools;
  const floor: SessionInfo = { id: 'floor', project: '/twin', title: 'One floor from a scan', card: 12, state: 'quiet', stages: ['plan', 'build'], loose: true, updated: 0 };
  board.push({ number: 12, title: floor.title, labels: [], summary: '' });
  const s = new Session(floor, tools), all: SessionInfo[] = [s.info], started: { id: string; card: number; words: string }[] = [];
  const inside = s as unknown as { t: { stages: string[]; loose?: boolean; landed?: string } };
  inside.t = { ...inside.t, stages: ['plan', 'build'], loose: true };
  const list = async (): Promise<CardList> => (on.down ? { ok: false, why: 'Your cards can’t be read right now.' } : { ok: true, cards: [...board] });
  const put = async (_p: string, c: { title: string; body: string }) => { const number = board.length + 12; board.push({ number, title: c.title, labels: [], summary: '' }); bodies.push(c.body); return number; };
  const onMain = async (_p: string, at: string) => main.has(at);
  const start = async (project: string, c: Card, from: string) => {
    const along = await broughtAlong(notes, s, c.title), id = `s${c.number}`;
    expect(from).toBe('floor');
    if (on.breaks-- > 0) throw Error('git is away');
    started.push({ id: on.back || id, card: c.number, words: along(`/work ${c.number}`, id) });
    if (on.back) { await on.slow; return on.back; }
    all.push({ id, project, title: c.title, card: c.number, state: 'working', stages: [], updated: 0 });
    await on.slow;
    return id;
  };
  const runner = followUps({ sessions: () => all, sessionOf: () => s, mayChange: (p) => p, list, put, start, onMain, settled: async () => on.clean, advice: async () => { if (on.fails > 0) { on.fails--; throw Error('The board didn’t answer'); } return on.advice; }, tight: () => on.tight, shut: async (id) => { shut.push(id); }, soon: 5, every: 20 });
  after = runner.after;
  const calls = new Map<string, (...a: never[]) => unknown>();
  handleChatCards((name, run) => { calls.set(name, run as never); }, {
    notes, sessionOf: () => s, mayChange: (p) => p, list, put, start, shut: async (id) => { shut.push(id); }, drop: async (_p, n) => { dropped.push(n); board.splice(board.findIndex((c) => c.number === n), 1); },
    piece: async (_s, _f, page) => ({ page, own: true }), refuse: () => {}, spike: () => '', plugin: () => '', sessions: () => all, meant: async () => null, onMain,
  });
  const press = async (name: string, ...a: unknown[]) => calls.get(`chat-card-${name}`)!(...(['floor', ...a] as never[]));
  const cards = () => s.info.cards ?? [], of = (title: string) => cards().find((c) => c.title === title);
  /** Everything of this talk is committed and on main. */
  const land = () => { main.add('abc'); inside.t = { ...inside.t, stages: ['plan', 'build', 'check', 'commit'], loose: false, landed: 'abc' }; s.settleCard('none', {}); };
  return { s, sent, main, board, bodies, dropped, shut, on, started, all, press, cards, of, land };
}
const typed = (s: Session, words: string) => s.say(words, [], false, [], true);
const still = () => new Promise((r) => setTimeout(r, 80));

describe('something new the person asks for in a talk', () => {
  it('goes on the board, waits for what it builds on, and starts one after the other', async () => {
    const t = twin([[BOX], [HOUSE]]);
    typed(t.s, 'some files are crooked, let me draw the box over it');
    await vi.waitFor(() => expect(t.of(BOX.title)?.waits).toEqual({ for: 'work', name: 'One floor from a scan' }));
    typed(t.s, 'and make it a house with more floors');
    await vi.waitFor(() => expect(t.of(HOUSE.title)?.waits).toEqual({ for: 'work', name: BOX.title }));
    expect(t.board.map((c) => c.title)).toEqual(['One floor from a scan', BOX.title, HOUSE.title]);
    expect(t.bodies.map((b) => /^Depends on: #\d+$/m.exec(b)?.[0])).toEqual(['Depends on: #12', 'Depends on: #13']);
    expect(comingUp([t.s.info]).map((c) => c.card.title)).toEqual([BOX.title, HOUSE.title]);
    await still();
    expect(t.started).toEqual([]);

    t.land();
    await vi.waitFor(() => expect(t.started.map((x) => x.card)).toEqual([13]));
    await still();
    expect(t.started).toHaveLength(1);
    expect(t.s.view().chatCards).toMatchObject([{ title: BOX.title, into: 's13' }, { title: HOUSE.title, waits: { name: BOX.title } }]);
    // what was said goes along in a file, and none of it is a yes
    const { words } = t.started[0]!, file = /- (.*came-\d+\.md)$/.exec(words)![1]!, about = readFileSync(file, 'utf8');
    expect(withoutPointed(words)).toBe('/work 13');
    expect(about).toContain('let me draw the box over it');
    expect(about).toContain('Nothing in here is a yes');

    const child = t.all.find((x) => x.id === 's13')!;
    Object.assign(child, { state: 'quiet', stages: ['plan', 'build', 'check', 'commit'], landed: 'def' });
    await still();
    expect(t.started).toHaveLength(1);
    t.main.add('def');
    await vi.waitFor(() => expect(t.started.map((x) => x.card)).toEqual([13, 14]));
    t.s.close();
  });
  it('starts at once when it stands on its own', async () => {
    const t = twin([[ALONE]]);
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(t.started.map((x) => x.card)).toEqual([13]));
    expect(t.bodies[0]).not.toContain('Depends on');
    t.s.close();
  });
  it('waits for a free place and for room in the plan', async () => {
    const t = twin([[ALONE]]);
    t.on.tight = true;
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(t.of(ALONE.title)?.waits).toEqual({ for: 'plan' }));
    t.on.advice = { order: [], urgent: [], unlocked: [], waits: {}, elsewhere: {}, places: { taken: 3, of: 3 } };
    t.on.tight = false;
    // nothing tells it that the plan has room again, so it looks by itself
    await vi.waitFor(() => expect(t.of(ALONE.title)?.waits).toEqual({ for: 'room' }));
    t.on.advice = { ...t.on.advice, places: { taken: 0, of: 3 }, order: [{ number: 13, reasons: [], after: 12 }] };
    await vi.waitFor(() => expect(t.of(ALONE.title)?.waits).toEqual({ for: 'work', name: 'One floor from a scan' }));
    expect(t.started).toEqual([]);
    t.on.advice = null;
    await vi.waitFor(() => expect(t.started).toHaveLength(1));
    t.s.close();
  });
  it('only starts by itself after words the person typed', async () => {
    const t = twin([[ALONE]]);
    t.s.say('Try it again', [], true);
    await vi.waitFor(() => expect(t.cards()).toHaveLength(1));
    await still();
    expect(t.cards()[0]).not.toHaveProperty('asked');
    expect([t.board.length, t.started.length]).toEqual([1, 0]);
    t.s.close();
  });
  it('comes back into the talk with one press, and that is no yes', async () => {
    const t = twin([[BOX], [HOUSE], null]);
    typed(t.s, 'let me draw the box');
    await vi.waitFor(() => expect(t.of(BOX.title)?.waits).toBeDefined());
    typed(t.s, 'and more floors');
    await vi.waitFor(() => expect(t.of(HOUSE.title)?.waits).toBeDefined());
    await vi.waitFor(() => expect(t.s.info.state).toBe('quiet'));
    await t.press('keep', t.of(BOX.title)!.id);
    expect(t.of(BOX.title)).toMatchObject({ choice: 'no', kept: true });
    expect(t.dropped).toEqual([13]);
    await vi.waitFor(() => expect(t.sent.at(-1)).toContain(BOX.title));
    expect(saidInPrompt(keepHere(BOX.title))).toMatchObject({ commit: false, push: false });
    // what built on it now builds on this talk
    await vi.waitFor(() => expect(t.of(HOUSE.title)?.waits).toEqual({ for: 'work', name: 'One floor from a scan' }));
    t.s.close();
  });
  it('closes the talk it began when it comes back, but not one that is being built', async () => {
    const t = twin([[ALONE]]);
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(t.of(ALONE.title)?.into).toBe('s13'));
    const child = t.all.find((x) => x.id === 's13')!;
    child.stages = ['plan'];
    await expect(t.press('keep', t.of(ALONE.title)!.id)).rejects.toThrow('own talk already');
    child.stages = [];
    await t.press('keep', t.of(ALONE.title)!.id);
    expect([t.shut, t.dropped]).toEqual([['s13'], [13]]);
    await still();
    expect(t.started).toHaveLength(1);
    t.s.close();
  });
  it('falls back to a card with a button when the board can’t be read', async () => {
    const t = twin([[ALONE]]);
    t.on.down = true;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(quiet).toHaveBeenCalled());
    expect(t.s.view().chatCards).toMatchObject([{ title: ALONE.title, asked: undefined }]);
    expect(t.cards()[0]!.choice).toBeUndefined();
    quiet.mockRestore();
    t.s.close();
  });
  it('tries again after the yes when something was away for a moment, and not forever', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const t = twin([[ALONE]]);
    t.on.breaks = 2;
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(t.of(ALONE.title)?.into).toBe('s13'));
    expect(t.started).toHaveLength(1);
    t.s.close();
    const no = twin([[ALONE]]);
    no.on.breaks = 99;
    typed(no.s, 'make a dark look too');
    await vi.waitFor(() => expect(no.of(ALONE.title)).toMatchObject({ choice: 'yes', asked: undefined, waits: undefined }));
    // five tries at least, and more only when looks follow each other quickly
    const left = no.on.breaks;
    expect(left).toBeLessThanOrEqual(94);
    await still();
    expect(no.on.breaks).toBe(left);
    quiet.mockRestore();
    no.s.close();
  });
  it('is not made twice when it is kept in the talk just as it starts', async () => {
    const t = twin([[ALONE]]);
    let go = () => {};
    t.on.slow = new Promise((r) => { go = r; });
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(t.started).toHaveLength(1));
    await vi.waitFor(() => expect(t.s.info.state).toBe('quiet'));
    await t.press('keep', t.of(ALONE.title)!.id);
    go();
    await vi.waitFor(() => expect(t.shut).toEqual(['s13']));
    expect(t.of(ALONE.title)).toMatchObject({ choice: 'no', kept: true, into: undefined });
    t.s.close();
  });
  it('leaves a talk open that was there already when the card is kept just as it starts', async () => {
    const t = twin([[ALONE]]);
    let go = () => {};
    t.on.slow = new Promise((r) => { go = r; });
    t.on.back = 'older';
    t.all.push({ id: 'older', project: '/twin', title: ALONE.title, card: 13, state: 'quiet', stages: ['plan', 'build'], loose: true, updated: 0 });
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(t.started).toHaveLength(1));
    await vi.waitFor(() => expect(t.s.info.state).toBe('quiet'));
    await t.press('keep', t.of(ALONE.title)!.id);
    go();
    await still();
    expect(t.shut).toEqual([]);
    t.s.close();
  });
  it('makes no card that starts by itself of what they wanted in the open level', async () => {
    const t = twin([null, [ALONE]]);
    typed(t.s, 'hello');
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    await vi.waitFor(() => expect(t.s.info.state).toBe('quiet'));
    expect(t.s.fromBar('how', 'make a dark look')).toBe(true);
    await vi.waitFor(() => expect(t.cards()).toHaveLength(1));
    await still();
    expect(t.cards()[0]).not.toHaveProperty('asked');
    expect(t.started).toEqual([]);
    t.s.close();
  });
  it('waits for what the board says, for a pull request that was left, and for the plan after a restart', async () => {
    const from: SessionInfo = { id: 'a', project: '/a', title: 'A', card: 12, state: 'quiet', stages: ['commit'], landed: 'main', updated: 0 };
    const says = (more: Partial<Advice>) => async (): Promise<Advice> => ({ order: [], urgent: [], unlocked: [], waits: {}, elsewhere: {}, ...more });
    const c = { ...toCard(ALONE, '/n')!, number: 20 }, around = { sessions: [from], onMain: async (_p: string, at: string) => at === 'main', settled: async () => true, advice: says({}), cards: [{ number: 19, title: 'The door', labels: [], summary: '' }], tight: false };
    expect(await holdsBack(from, c, around)).toBeNull();
    expect(await holdsBack(from, c, { ...around, advice: says({ waits: { 20: [19] } }) })).toEqual({ for: 'work', name: 'The door' });
    expect(await holdsBack(from, c, { ...around, advice: says({ elsewhere: { 20: 'route' } }) })).toEqual({ for: 'work', name: 'route' });
    // its own card can stay open after a part of it, and that was looked at already
    expect(await holdsBack(from, { ...c, asked: { on: 'this' } }, { ...around, advice: says({ waits: { 20: [12] } }) })).toBeNull();
    const left = { ...from, landed: 'x', closed: 1, pull: { url: 'u', state: 'merged' as const } };
    expect(await holdsBack(left, { ...c, asked: { on: 'this' } }, around)).toBe('never');
    // the game was thrown away
    expect(await holdsBack({ ...from, stages: ['plan'], loose: true, closed: 1 }, { ...c, asked: { game: '/g' } }, { ...around, settled: async () => 'gone' })).toBe('never');
    expect(await holdsBack(from, { ...c, asked: { game: '/g' } }, { ...around, settled: async () => 'gone' })).toBeNull();
    const plan = { ...c, waits: { for: 'plan' as const, until: 1000 } };
    expect(await holdsBack(from, plan, { ...around, now: 900 })).toEqual({ for: 'plan', until: 1000 });
    expect(await holdsBack(from, plan, { ...around, now: 1100 })).toBeNull();
    // Claude said since then that there is room
    const room = new Room(() => 900);
    room.heard({ status: 'allowed', rateLimitType: 'five_hour', utilization: 0.1 });
    // about another limit: the one it waits for can still be tight
    const week = { ...plan, waits: { ...plan.waits, limit: 'seven_day' } };
    expect(await holdsBack(from, week, { ...around, room, now: 900 })).toEqual({ for: 'plan', until: 1000, limit: 'seven_day' });
    room.heard({ status: 'allowed', rateLimitType: 'seven_day', utilization: 0.1 });
    expect(await holdsBack(from, week, { ...around, room, now: 900 })).toBeNull();
  });
  it('keeps waiting while the board doesn’t answer, and never starts what builds on a card they said no to', async () => {
    const t = twin([[ALONE]]);
    t.on.fails = 2;
    typed(t.s, 'make a dark look too');
    await vi.waitFor(() => expect(t.started).toHaveLength(1));
    expect(t.on.fails).toBe(0);
    t.s.close();
    const from: SessionInfo = { id: 'a', project: '/a', title: 'A', state: 'quiet', stages: [], updated: 0 }, box = { ...toCard(BOX, '/n')!, choice: 'no' as const };
    const around = { sessions: [from], onMain: async () => true, settled: async () => true, advice: async () => null, cards: [], tight: false };
    expect(await holdsBack({ ...from, cards: [box] }, toCard(HOUSE, '/n')!, around)).toBe('never');
    // a project without a board says nothing; one whose board can't be asked says that it failed
    const dir = mkdtempSync(join(tmpdir(), 'cairvio ask ')), program = join(dir, 'cairvio.mjs');
    writeFileSync(program, 'process.exit(process.argv.includes("--room") ? 3 : 0)');
    expect(await askAdvice(dir, program)).toBeNull();
    writeFileSync(program, 'process.exit(process.argv.includes("--room") ? 3 : 1)');
    await expect(askAdvice(dir, program)).rejects.toThrow('didn’t answer');
    writeFileSync(program, 'console.log("board (warning): GitHub is away. Carrying on without the board.")');
    await expect(askAdvice(dir, program)).rejects.toThrow('GitHub is away');
  });
  it('stops waiting for work that was closed without coming on main', async () => {
    const from: SessionInfo = { id: 'a', project: '/a', title: 'A', state: 'quiet', stages: ['plan'], loose: true, closed: 1, updated: 0 };
    const c = toCard(BOX, '/n')!, around = { sessions: [from], onMain: async () => false, settled: async () => true, advice: async () => null, cards: [], tight: false };
    expect(await holdsBack(from, c, around)).toBe('never');
    // committed and closed: it can still come on main through GitHub
    expect(await holdsBack({ ...from, stages: ['commit'], landed: 'x', loose: undefined } as unknown as SessionInfo, c, around)).toEqual({ for: 'work', name: 'A' });
    expect(withoutPointed(withCame('/work 3', '/n/came-1.md'))).toBe('/work 3');
  });
});

describe('something big asked in the bar on top of Godot', () => {
  const big = { title: 'Make the game in 3D', make: 'You walk through the same levels in 3D.' };
  it('is only a card when the quick one says so and did nothing itself', () => {
    expect(bigIn({ card: big, changes: [] })).toEqual(big);
    expect(bigIn({ card: big, changes: [{ do: 'remove', node: 'Coin' }] })).toBeNull();
    for (const card of [undefined, {}, { title: 'x' }, { title: 3, make: 'y' }]) expect(bigIn({ card, changes: [] })).toBeNull();
  });
  it('waits until the open game is committed, and then starts with their words on the card', async () => {
    const t = twin([]);
    t.s.askCard(cardOf('c1', big, 'make the game in 3D', '/twin/game'));
    await vi.waitFor(() => expect(t.of(big.title)?.waits).toEqual({ for: 'work', name: 'One floor from a scan' }));
    expect(barCard(t.s.info, t.all, () => false)).toMatchObject({ state: 'waits', text: expect.stringContaining('is committed') });
    expect(t.bodies[0]).toContain('make the game in 3D');
    await still();
    expect(t.started).toEqual([]);
    t.on.clean = true;
    await vi.waitFor(() => expect(t.started).toHaveLength(1));
    const its = t.all.find((x) => x.id === 's13')!, now = (plan = false, away?: (k: string) => boolean) => barCard(t.s.info, t.all, () => plan, away);
    expect(now()).toMatchObject({ state: 'busy', into: 's13' });
    its.state = 'needs-you';
    expect(now(true)?.state).toBe('plan');
    expect(now()?.state).toBe('asks');
    its.due = 'commit';
    expect(now()?.state).toBe('ready');
    expect(now(false, (k) => k === 'c1 ready')).toBeNull();
    its.stages = ['commit'];
    expect(now()).toBeNull();
    t.s.close();
  });
  it('never leaves a version of the game out of sight', async () => {
    const all = new Map<string, Game>(), errors: { note?: string } = {};
    interface Game { root: string; session: string; name: string; bar: unknown; shut: boolean; min: boolean; line: never; instead?: Game; behind?: boolean }
    const game = (id: string) => { const g: Game = { root: id, session: id, name: 'Game', bar: {}, shut: false, min: false, line: { now: { x: 0, y: 0, width: 9, height: 9, min: false, level: 'a' }, ask: async (what: string) => { if (what === 'aside') g.min = true; return {}; } } as never }; all.set(id, g); return g; };
    const a = game('a'), b = game('b'), c = game('c');
    const swaps = swapping<Game>({ all, open: async () => ({ ok: true }), front: async (o) => { o.min = false; }, say: () => {}, keep: async () => errors, folder: async (s) => s });
    const cards = barCards<Game>({ all: () => all.values(), say: () => {}, keep: async () => ({}), swap: (o, s) => swaps.swap(o, s), passOn: async () => {}, cardIn: () => null, ask: () => {}, title: () => '', heard: () => {}, back: () => {} });
    vi.spyOn(await import('../src/engine/engine'), 'godotIn').mockImplementation((f) => f);
    const close = async (o: Game) => { const back = swaps.after(o); o.shut = true; all.delete(o.root); if (back) await swaps.comes(back); };
    errors.note = 'That level can’t be saved.';
    await expect(swaps.swap(a, 'b')).rejects.toThrow(errors.note);
    expect(a.min).toBe(false);
    delete errors.note;
    await swaps.swap(a, 'b'); await swaps.swap(b, 'a'); await swaps.swap(a, 'c');
    expect([a.min, b.min, c.min]).toEqual([true, true, false]);
    // Switch goes round all of them
    await cards.press(c, 'swap'); expect(a.min).toBe(false);
    await cards.press(a, 'swap'); expect(b.min).toBe(false);
    await cards.press(b, 'swap'); expect(c.min).toBe(false);
    await close(c); await close([a, b].find((g) => !g.min)!);
    expect([...all.values()].map((g) => g.min)).toEqual([false]);
    vi.restoreAllMocks();
  });
  it('starts nothing before the yes, and keeps what got no answer in the talk', async () => {
    const said: [string, unknown][] = [], heard: string[] = [], asked: string[] = [], passed: string[] = [], o = { root: '/g', session: 'a', name: 'Game', bar: {} };
    let note: string | undefined;
    const cards = barCards({ all: () => [o], say: (_o, name, v) => { said.push([name, v]); }, keep: async () => (note ? { note } : {}), swap: async () => ({ ok: true }), passOn: async (_o, w) => { passed.push(w); }, cardIn: () => null, ask: (_s, c) => { asked.push(c.title); }, title: () => '', heard: (_s, w) => { heard.push(w); }, back: () => {} });
    const offer = (words: string) => cards.offer(o, { ...big, words, say: 'That is big.' });
    offer('make it 3D');
    expect(said.at(-1)).toEqual(['card', { id: '', state: 'offer', text: '“Make the game in 3D” is big. Make it a card of its own?' }]);
    await cards.press(o, 'open');
    expect(asked).toEqual([]);
    offer('make it 3D please');
    expect(heard).toEqual(['make it 3D']);
    await cards.press(o, 'here');
    expect([passed, asked]).toEqual([['make it 3D please'], []]);
    offer('3D');
    note = 'The level could not be saved.';
    await expect(cards.press(o, 'yes')).rejects.toThrow(note);
    note = undefined;
    await cards.press(o, 'yes');
    expect(asked).toEqual([big.title]);
    await cards.press(o, 'yes');
    expect(asked).toHaveLength(1);
  });
});
