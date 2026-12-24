import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chooseBoard } from '../../payload/workflow/tools/lib/boarduse.mjs';
import { readAdvice, reasons } from '../src/engine/advice';
import { addCard, boardRepo, cardsHere, listCards, toCards } from '../src/engine/cards';
import { noticeFor } from '../src/engine/notice';
import { keyOf, layBoard, only, sideBySide, together } from '../src/renderer/board';
import type { Card, PartCards, SessionInfo } from '../src/shared/types';

// lines `cairvio board --next --brief` printed on a real board, shortened
const NEXT = `where you stopped (2026-12-14): Shipped #978; next: #979
unlocked: #1018 is done, so #1019 Code health: each sport in its own folder can start
focus: Routing engines and request cost (45 of 54 done, picked 21 days ago, #982, #981 in progress (2 sessions), 2 to start)
#980 Places found on the device: town list | place files | Backlog | unlocks 1 card, value high, effort medium (measured: 4 small ones), feasibility medium to high (score 0.64)
#983 Addresses from the place files: "Kerkstraat 12, Gent" | Backlog | value medium, effort medium (measured: 4 small ones), feasibility medium (score 0.38)
(waiting for other cards: #1022 for #620, #1021; #984 for #980; the tree: npm run board -- --graph)
(waiting on another repo until it is closed there: #1034 for someone/map-builder#5)
today: 2 of 5 free, but nothing can start beside the work running
after: #980 after #982 (in progress), both change src/pipeline/resolve/context.ts; #983 after #982 (in progress), both change src/pipeline/resolve/context.ts
(outside the focus but urgent: #1006 Runs in a city: like #12 but milder: a bug of high value)
(385 other cards can be started but wait for a later goal)`;
const ROOM = 'board: 2 in progress, the limit is 5: room for 3 more\n  place-kinds: #982 Kinds of place';
const FULL = 'board: STOP, 5 pieces of work are in progress and the limit is 5:\n  a: #982 Kinds of place';

const card = (number: number, column?: string): Card => ({ number, title: `Card ${number}`, labels: [], summary: '', ...(column ? { column } : {}) });
const session = (n: number, state: SessionInfo['state']): SessionInfo => ({ id: `s${n}`, project: '/p', title: '', card: n, state, stages: [], updated: 0 });

describe('one board for a group', () => {
  const part = (name: string, cards: Card[], more: object = {}): PartCards => ({ part: { name, repo: `me/${name}`, path: `/${name}`, ...more }, list: { ok: true, cards } });
  const parts = [part('app', [card(1, 'Ready'), card(2, 'Ready')], { root: true }), part('route-engine', [card(1, 'Ready'), { ...card(3, 'Ready'), needs: [1] }], { key: 'route' }), { ...part('maps', []), list: { ok: false as const, why: 'no' } }];
  const says = `= #2 Card 2 | Ready | value high (score 0.9)
route#1 Card 1 | Ready | a bug, value high (score 0.8)
(waiting for other cards: route#3 for route#1; #1 for route#3; the tree: x)
today: 0 of 5 free -> /work 2 route#1 
after: route#1 after #2 (in progress), both change a.ts`;
  it('keeps two cards with the same number apart, each with its own part', () => {
    const cards = together(parts);
    expect(cards.map((c) => [keyOf(c), c.part!.name])).toEqual([[1, 'app'], [2, 'app'], ['route#1', 'route-engine'], ['route#3', 'route-engine']]);
    const at = (project: string): SessionInfo => ({ ...session(1, 'working'), project });
    expect(layBoard(cards, null, [at('/route-engine')]).doing.map((s) => keyOf(s.card))).toEqual(['route#1']);
    expect(layBoard(cards, null, [at('/app')]).doing.map((s) => keyOf(s.card))).toEqual([1]);
  });
  it('offers a part that the one on top does not plan for as its own board has it', () => {
    const b = layBoard(together([...parts, part('loose', [card(9, 'Ready'), card(8, 'Backlog')])]), readAdvice(says, '')!, []);
    expect(b.next.map((s) => keyOf(s.card))).toEqual([2, 'route#1', 'loose#9']);
    expect(b.later.map((s) => keyOf(s.card))).toContain('loose#8');
  });
  it('follows one order over all parts, and one part keeps its place in it', () => {
    const a = readAdvice(says, '')!;
    expect(a.order.map((o) => [o.number, o.after])).toEqual([[2, undefined], ['route#1', 2]]);
    expect([a.waits, a.start]).toEqual([{ 'route#3': ['route#1'], 1: ['route#3'] }, [2, 'route#1']]);
    const b = layBoard(together(parts), a, []);
    expect(b.next.map((s) => [keyOf(s.card), s.tag])).toEqual([[2, 'Start here'], ['route#1', 'After “Card 2”']]);
    expect(b.later.map((s) => [keyOf(s.card), s.tag])).toEqual([[1, 'Waits for “Card 3”'], ['route#3', 'Waits for “Card 1”']]);
    const one = only(b, '/route-engine');
    expect([one.next, one.later].map((l) => l.map((s) => keyOf(s.card)))).toEqual([['route#1'], ['route#3']]);
  });
});

describe('cards side by side', () => {
  const order = [1, 2, 3, 4].map((n) => `#${n} Card ${n} | Ready | value high (score 0.${9 - n})`).join('\n');
  const cards = [1, 2, 3, 4].map((n) => card(n, 'Ready'));
  const start = (today: string, room = '', sessions: SessionInfo[] = []) => { const a = readAdvice(`${order}\n${today}`, room); return sideBySide(layBoard(cards, a, sessions), a).map((s) => s.card.number); };
  it('starts one card of each piece of work, and none that nothing could compare', () => {
    expect(start('today: 3 of 5 free -> /work 1 2 3 (3 sessions side by side)')).toEqual([1, 2, 3]);
    expect(start('today: 3 of 5 free -> /work 1 2 3 4 (3 sessions side by side; #1 + #3 in one session)')).toEqual([1, 2, 4]);
    expect(start('today: 3 of 5 free -> /work 1 2 3 (3 sessions side by side)\n(#2: no part on the app map, no "Touches" line and no area label, so nothing could check them against the others)')).toEqual([1, 3]);
  });
  it('offers nothing for one piece of work, and never more than there is room for', () => {
    expect(start('today: 3 of 5 free -> /work 1 2 (one session; 2 places left: nothing else can start beside these)')).toEqual([]);
    expect(start('today: 3 of 5 free -> /work 1 (one card)')).toEqual([]);
    expect(start('today: 3 of 5 free -> /work 1 2 3 (3 sessions side by side)', 'board: 3 in progress, the limit is 5: room for 2 more')).toEqual([1, 2]);
    expect(start('today: 2 of 5 free -> /work 1 2 (2 sessions side by side)', '', [session(1, 'working')])).toEqual([]);
    // one of them was just started by hand: it has a place already, though Cairvio's answer is from before
    expect(start('today: 3 of 3 free -> /work 1 2 3 (3 sessions side by side)', 'board: 0 in progress, the limit is 3: room for 3 more', [session(1, 'working')])).toEqual([2, 3]);
    // and of another one nobody knows whether it fits
    expect(start('today: 3 of 5 free -> /work 1 2 3 (3 sessions side by side)', '', [session(4, 'working')])).toEqual([]);
  });
});

describe('what comes first', () => {
  it('leaves a card with a column it does not know among the later ones', () => {
    expect(layBoard([card(1, 'Constructor'), card(2, '__proto__')], null, []).later.map((s) => s.card.number)).toEqual([1, 2]);
  });
  it('reads Cairvio’s own answer', () => {
    const a = readAdvice(NEXT, ROOM)!;
    expect(a.order).toEqual([
      { number: 980, reasons: ['Opens 1 more', 'High value', 'Medium'], after: 982 },
      { number: 983, reasons: ['Medium'], after: 982 },
    ]);
    expect(a).toMatchObject({ goal: { name: 'Routing engines and request cost', done: 45, total: 54 }, urgent: [1006], start: [], unlocked: [1019], places: { taken: 2, of: 5 } });
    expect(a.waits).toEqual({ 1022: [620, 1021], 984: [980] });
    expect(readAdvice(NEXT, FULL)!.places).toEqual({ taken: 5, of: 5 });
  });
  it('marks cards that are equally good, and says nothing when Cairvio has no answer', () => {
    expect(readAdvice('= #1 A | Ready | value low, effort small, a bug (score 1)', '')!.order).toEqual([{ number: 1, reasons: ['Small', 'Bug'], equal: true }]);
    expect(readAdvice('', '')).toBeNull();
    expect(reasons('value not set, effort unknown')).toEqual([]);
  });
  it('reads the column of a card', () => {
    expect(toCards(JSON.parse('[{"number":1,"title":"A","body":"","labels":[],"projectItems":[{"status":null},{"status":{"name":"Ready"}}]}]'))[0]!.column).toBe('Ready');
    expect(toCards(JSON.parse('[{"number":1,"title":"A","body":"Text\\n**Depends on:** #12, someone/x#4, #15","labels":[]}]'))[0]!.needs).toEqual([12, 15]);
  });
});

describe('the board', () => {
  const cards = [card(980, 'Backlog'), card(982, 'In progress'), card(983, 'Backlog'), card(984, 'Blocked'), card(1006, 'Backlog'), card(7, 'Waiting for your check'), card(8)];

  it('points at the running card when the next ones change the same files', () => {
    const b = layBoard(cards, readAdvice(NEXT, ROOM), []);
    expect(b.next.map((s) => s.card.number)).toEqual([980, 983, 1006]);
    expect(b.next.some((s) => s.glow)).toBe(false);
    expect(b.doing[0]).toMatchObject({ glow: 'finish', tag: 'Finish this first' });
    expect(b.blocked[0]!.tag).toBe('Waits for “Card 980”');
    expect(b.later.map((s) => s.card.number)).toEqual([8]);
    const more = layBoard([...cards, card(1034), card(1019), { ...card(9, 'Blocked'), needs: [5, 8] }], readAdvice(NEXT, ROOM), []);
    expect(more.later.map((s) => [s.card.number, s.tag])).toEqual([[1019, 'Just came free'], [8, undefined], [1034, 'Waits for map-builder']]);
    expect(more.blocked[1]!.tag).toBe('Waits for “Card 8”');
  });
  it('lights up the best card when there is room, and what to finish when there is none', () => {
    const open = NEXT.replace(/^after.*$/m, 'after: #980 after session "tidy" (in progress), both change src/a.ts').replace(', but nothing can start beside the work running', ' -> /work 983 (one card; 1 place left)');
    expect(layBoard(cards, readAdvice(open, ROOM), []).next).toMatchObject([{ tag: 'After “tidy”' }, { glow: 'start', tag: 'Start here' }, {}]);
    const full = layBoard(cards, readAdvice(open, FULL), [session(983, 'needs-you')]);
    expect(full.next.some((s) => s.glow)).toBe(false);
    expect(full.doing.find((s) => s.glow)!.card.number).toBe(983);
    expect(full.guide).toContain('All 5 places');
  });
  it('keeps to the cards Cairvio picked when one of them is in a linked repo', () => {
    const open = NEXT.replace(/^after.*\n/m, '');
    const pick = (cardsToStart: string) => layBoard(cards, readAdvice(open.replace(', but nothing can start beside the work running', ` -> /work ${cardsToStart} (2 sessions side by side)`), ROOM), []);
    expect(pick('mobile#7 983').next.map((s) => s.glow)).toEqual([undefined, 'start', undefined]);
    expect(pick('mobile#7').next.some((s) => s.glow)).toBe(false);
    expect(pick('mobile#7').guide).toBeUndefined();
  });
  it('reads the cards from the repo the board is in', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    expect(boardRepo(dir)).toBeNull();
    writeFileSync(join(dir, 'cairvio.json'), '{"board":{"repo":"someone/app"}}');
    expect(boardRepo(dir)).toBe('someone/app');
    writeFileSync(join(dir, 'cairvio.json'), '{"board":{"repo":"--web"}}');
    expect(boardRepo(dir)).toBeNull();
  });
  it('shows ready cards while the order is not known yet', () => {
    const b = layBoard([card(1, 'Ready'), card(2, 'Backlog'), card(3, 'Ready')], null, [session(3, 'working')]);
    expect([b.next, b.doing, b.later].map((l) => l.map((s) => s.card.number))).toEqual([[1], [3], [2]]);
  });
});

describe('the board on this computer', () => {
  const program = resolve(import.meta.dirname, '../../bin/cairvio.mjs');
  const about = (more: object) => JSON.stringify({ schemaVersion: 1, version: readFileSync(resolve(import.meta.dirname, '../../VERSION'), 'utf8').trim(), profile: 'solo', language: 'typescript', modules: [], ...more });
  it('adds a card in the person’s own words and reads it back, without GitHub', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio own '));
    process.env.CAIRVIO_HOME = mkdtempSync(join(tmpdir(), 'cairvio-home-'));
    execFileSync('git', ['init', '-q'], { cwd: dir });
    writeFileSync(join(dir, 'cairvio.json'), about({}));
    expect(cardsHere(dir)).toBe(true);
    expect(await listCards(dir, program)).toEqual({ ok: true, here: true, cards: [] });
    await addCard(dir, program, { title: '--init "Send" to\n my watch & $HOME', kind: 'bug' });
    const list = await listCards(dir, program);
    expect(list).toMatchObject({ ok: true, here: true, cards: [{ number: 1, title: 'init "Send" to my watch & $HOME', labels: ['bug'], column: 'Backlog' }] });
    const long = `${'Every word I say about it counts. '.repeat(12)}Also the last one.`;
    await addCard(dir, program, { title: long, kind: 'feature' });
    const [, second] = JSON.parse(execFileSync('node', [program, 'board', '--list', '--json'], { cwd: dir, encoding: 'utf8' })).cards.sort((a: Card, b: Card) => a.number - b.number);
    expect(second.title.length).toBeLessThanOrEqual(120);
    expect(second.body).toContain('Also the last one.');
    await addCard(dir, program, { title: 'Rebuild the walls', kind: 'feature', body: 'Pin what it does now first.' });
    expect((await listCards(dir, program) as { cards: { title: string }[] }).cards.map((c) => c.title)).toContain('Rebuild the walls');
    await expect(addCard(dir, program, { title: ' -- ', kind: 'feature' })).rejects.toThrow('Say what');
    writeFileSync(join(dir, 'cairvio.json'), about({ repo: 'someone/app' }));
    expect(cardsHere(dir)).toBe(true); // it stays here once it has cards, also when the project gets a repo
  }, 60_000);
  it('says it can’t read the cards when the choice of board is damaged, and never asks the other board', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    execFileSync('git', ['init', '-q'], { cwd: dir });
    writeFileSync(join(dir, 'cairvio.json'), about({ repo: 'someone/app' }));
    chooseBoard(dir, 'cairvio');
    const file = readdirSync(join(dir, '.git')).find((f) => f.startsWith('cairvio-board-'))!;
    writeFileSync(join(dir, '.git', file), '{ "use"');
    expect(() => cardsHere(dir)).toThrow();
    expect(await listCards(dir, program)).toMatchObject({ ok: false });
    await expect(addCard(dir, program, { title: 'A', kind: 'feature' })).rejects.toThrow();
  });
  it('keeps reading GitHub for a project that is there, until someone chooses', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/someone/app.git'], { cwd: dir });
    writeFileSync(join(dir, 'cairvio.json'), about({}));
    expect(cardsHere(dir)).toBe(false);
    chooseBoard(dir, 'cairvio');
    expect(cardsHere(dir)).toBe(true);
  });
  it('leaves the cards of a GitHub project where they are', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    execFileSync('git', ['init', '-q'], { cwd: dir });
    writeFileSync(join(dir, 'cairvio.json'), about({ repo: 'someone/app' }));
    expect(cardsHere(dir)).toBe(false);
    await expect(addCard(dir, program, { title: 'A', kind: 'feature' })).rejects.toThrow('on GitHub');
  });
});

describe('a notice on the desktop', () => {
  it('comes once, when a session starts to need the person or is done', () => {
    const question = { kind: 'reply' as const, id: 'q', title: 'Shall I build it?', choices: [] };
    expect(noticeFor('working', { title: 'A', state: 'needs-you' }, question)).toEqual({ title: 'A', body: 'Shall I build it?' });
    expect(noticeFor('needs-you', { title: 'A', state: 'needs-you' }, question)).toBeNull();
    expect(noticeFor('working', { title: 'A', state: 'needs-you' }, null, 'Jump Game')?.title).toBe('Jump Game: A');
    expect(noticeFor('working', { title: 'A', state: 'quiet' }, null)).not.toBeNull();
    expect(noticeFor('needs-you', { title: 'A', state: 'working' }, null)).toBeNull();
  });
});
