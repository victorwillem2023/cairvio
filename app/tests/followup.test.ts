import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { CARDS_FILE, toCard } from '../src/engine/chatcards';
import { holdsBack, keepHere } from '../src/engine/followup';
import { withCame, withoutPointed } from '../src/engine/pointed';
import { Session, type Tools } from '../src/engine/session';
import { handleChatCards } from '../src/main/chatcards';
import { broughtAlong, followUps } from '../src/main/followup';
import { comingUp } from '../src/shared/followup';
import type { Advice, Card, CardList, SessionInfo } from '../src/shared/types';

const card = (title: string, more: object) => ({ title, show: [{ text: `${title}, so you can use it.` }], button: 'board', kind: 'feature', ...more });
const BOX = card('Draw the box on a crooked scan', { asked: true, on: 'this' });
const HOUSE = card('A house with more floors', { asked: true, on: 'Draw the box on a crooked scan' });
const ALONE = card('A dark look', { asked: true });

/** House Twin: one floor is being built in the talk "floor", and its agent writes `writes` in each turn. */
function twin(writes: (unknown[] | null)[]) {
  const notes = mkdtempSync(join(tmpdir(), 'cairvio follow ')), sent: string[] = [], main = new Set<string>(), board: Card[] = [], bodies: string[] = [], dropped: number[] = [], shut: string[] = [];
  const on = { down: false, tight: false, advice: null as Advice | null, says: 'Fine.' };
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
    started.push({ id, card: c.number, words: along(`/work ${c.number}`, id) });
    all.push({ id, project, title: c.title, card: c.number, state: 'working', stages: [], updated: 0 });
    return id;
  };
  const runner = followUps({ sessions: () => all, sessionOf: () => s, mayChange: (p) => p, list, put, start, onMain, advice: async () => on.advice, tight: () => on.tight, soon: 5, every: 20 });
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
  it('stops waiting for work that was closed without coming on main', async () => {
    const from: SessionInfo = { id: 'a', project: '/a', title: 'A', state: 'quiet', stages: ['plan'], loose: true, closed: 1, updated: 0 };
    const c = toCard(BOX, '/n')!, around = { sessions: [from], onMain: async () => false, advice: async () => null, cards: [], tight: false };
    expect(await holdsBack(from, c, around)).toBe('never');
    // committed and closed: it can still come on main through GitHub
    expect(await holdsBack({ ...from, stages: ['commit'], landed: 'x', loose: undefined } as unknown as SessionInfo, c, around)).toEqual({ for: 'work', name: 'A' });
    expect(withoutPointed(withCame('/work 3', '/n/came-1.md'))).toBe('/work 3');
  });
});
