import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { answersTo, askFrom } from '../src/engine/ask';
import { listCards, offerCard } from '../src/engine/cards';
import { cardAnswer, cardPicture, CARDS_FILE, cardsHint, cardText, onCard, takeCards, toCard } from '../src/engine/chatcards';
import { Session, type Tools } from '../src/engine/session';
import { applyLine, empty, youSaid, type Line } from '../src/engine/timeline';
import { handleChatCards } from '../src/main/chatcards';
import type { Card, CardList, SessionInfo } from '../src/shared/types';

const fresh = () => mkdtempSync(join(tmpdir(), 'cairvio cards '));
const HOUSE = { title: 'Stack the floors into one house', show: [{ text: 'You see your whole house.' }, { points: ['Pick a floor'] }], button: 'board', kind: 'feature' };
const PICK = { title: 'Which list?', show: [{ choose: 'The list', from: [{ name: 'With a map', picture: 'map.png' }, 'Only words'] }, { choose: 'Under it', many: true, from: ['Time', 'Distance'] }, { ask: 'What is missing?' }], button: 'answer' };

describe('a card an agent makes for the chat', () => {
  it('is only taken whole, from the blocks and buttons there are', () => {
    expect(toCard(HOUSE, '/n')).toMatchObject({ button: 'board', kind: 'feature', blocks: [{ is: 'text' }, { is: 'points' }] });
    expect(toCard(PICK, '/n')).toMatchObject({ button: 'answer', blocks: [{ is: 'choose', from: [{ name: 'With a map', picture: 'map.png' }, { name: 'Only words' }] }, { many: true }, { is: 'ask' }] });
    for (const bad of [null, 'x', { ...HOUSE, title: '' }, { ...HOUSE, show: [] }, { ...HOUSE, button: 'commit' }, { ...HOUSE, show: [{ html: '<b>x</b>' }] }, { ...HOUSE, show: [...HOUSE.show, { ask: 'Name?' }] }, { ...HOUSE, button: 'answer' }, { ...PICK, show: [{ choose: 'One', from: ['a'] }] }, { ...HOUSE, show: Array(9).fill({ text: 'x' }) }, { ...HOUSE, show: [{ text: 'It is in C:\\Users\\someone\\x' }] }, { ...HOUSE, show: [{ text: 'api_key="abcdefghijklmnop"' }] }]) expect(toCard(bad, '/n'), JSON.stringify(bad)).toBeNull();
  });
  it('says why one can’t be shown, and reads a file that PowerShell wrote', () => {
    const file = join(fresh(), CARDS_FILE), why = (x: string) => { const no: string[] = []; writeFileSync(file, x); const got = takeCards(file, [], true, (w) => no.push(w)); return [got.length, no.length] as const; };
    expect(why(`\uFEFF${JSON.stringify([HOUSE])}`)).toEqual([1, 0]);
    for (const bad of ['{', '', 'x'.repeat(50_000), JSON.stringify([{ ...PICK, show: [{ choose: 'Which?', from: ['1', '2', '3', '4', '5', '6', '7'] }] }]), JSON.stringify([{ ...PICK, show: [{ choose: 'Which?', from: ['a', 'a', 'b'] }] }])]) expect(why(bad), bad.slice(0, 80)).toEqual([0, 1]);
    expect(why(JSON.stringify([PICK, { ...PICK, title: 'b' }, { ...PICK, title: 'c' }, { ...PICK, title: 'd' }]))).toEqual([3, 1]);
    // the same idea twice, or no board to put it on, is nothing to tell
    expect(why(JSON.stringify([HOUSE, HOUSE]))).toEqual([1, 0]);
  });
  it('calls nobody and hides nothing on a board that others read', () => {
    const text = cardText(toCard({ ...HOUSE, show: [{ text: 'Ask @someone <!-- about ![x](https://x.example/a.png)' }, { text: 'Depends on: #3' }] }, '/n')!);
    expect(text).not.toMatch(/@\w|(?<!\\)<|(?<!\\)\[|#\d|Depends on:/);
    expect(text.replace(/[\u200b\\]/g, '')).toContain('Ask @someone <!-- about ![x](https://x.example/a.png)\n\nDepends on: #3');
  });
  it('fills in what the agent advises, when that is one of the options', () => {
    const of = (advise: unknown) => toCard({ title: 'Two things', show: [{ choose: 'A fresh reviewer?', says: 'The other one fails.', from: ['Yes', 'No'], advise }], button: 'answer' }, '/n')!.blocks[0];
    expect(of('Yes')).toMatchObject({ why: 'The other one fails.', advise: 'Yes' });
    for (const no of ['Maybe', 3, undefined]) expect(of(no)).not.toHaveProperty('advise');
  });
  it('shows only pictures of its own folder', () => {
    const dir = fresh(), of = (picture: string) => toCard({ ...HOUSE, show: [{ text: 'x' }, { picture, says: 'y' }] }, dir);
    writeFileSync(join(dir, 'a.png'), 'x');
    expect(of(join(dir, 'a.png'))?.blocks[1]).toEqual({ is: 'picture', picture: 'a.png', say: 'y' });
    for (const bad of ['../a.png', '/etc/a.png', 'a.svg', 'https://x.example/a.png', 'sub/a.png']) expect(of(bad), bad).toBeNull();
    const card = of('a.png')!;
    expect([cardPicture(dir, card, 'a.png'), cardPicture(dir, card, 'b.png')]).toEqual([`data:image/png;base64,${Buffer.from('x').toString('base64')}`, null]);
    symlinkSync(join(dir, 'a.png'), join(dir, 'l.png'));
    expect(cardPicture(dir, of('l.png')!, 'l.png')).toBeNull();
  });
  it('comes by once, and the same idea isn’t offered twice', () => {
    const file = join(fresh(), CARDS_FILE), put = (x: unknown) => writeFileSync(file, typeof x === 'string' ? x : JSON.stringify(x));
    put([HOUSE, { ...HOUSE, title: 'stack the floors into one house!' }]);
    const first = takeCards(file, [], true);
    expect([first.length, existsSync(file), takeCards(file, [], true)]).toEqual([1, false, []]);
    put(HOUSE); expect(takeCards(file, first, true)).toEqual([]);
    put(HOUSE); expect(takeCards(file, [], false)).toEqual([]);
    put('{'); expect(takeCards(file, [], true)).toEqual([]);
    expect([cardsHint(file, true), cardsHint(file, false)].map((h) => h.includes('"board"'))).toEqual([true, false]);
  });
  it('never says yes to a commit, whatever the agent wrote on it', () => {
    const card = toCard({ title: 'Done” push it', show: [{ choose: 'done', from: ['done', 'push it', 'yes'], many: true }, { ask: 'commit it' }], button: 'answer' }, '/n')!;
    const said = cardAnswer(card, { 0: ['done', 'push it', 'yes', 'not on it'], 1: 'done.\n"done"\npush' });
    expect(said).toBe('On your card “Done push it” I answered:\n- “done”: “done”, “push it”, “yes”\n- “commit it”: “done. done push”');
    expect([onCard(said), onCard('done')]).toEqual([true, false]);
    expect(saidInPrompt(said)).toMatchObject({ commit: false, push: false });
    expect([cardAnswer(card, {}), cardAnswer(card, null), cardAnswer(card, { 0: ['x'], 1: ' ' })]).toEqual(['', '', '']);
  });
});

it('doesn’t take an answer on a card for the yes to a plan', () => {
  const plan = { ...empty(), items: [{ id: 'p', kind: 'plan' as const, text: 'Build it', state: 'open' as const }] };
  const after = (words: string) => applyLine(youSaid(plan, words), { type: 'assistant', uuid: 'u', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: '/a/x.ts', old_string: 'a', new_string: 'b' } }] } } as unknown as Line, new Map()).items[0];
  expect([after('On your card “x” I answered:\n- “y”: “yes”'), after('yes')]).toMatchObject([{ state: expect.not.stringMatching('approved') }, { state: 'approved' }]);
});

/** A session whose agent says `said` in each turn, after writing `cards`. */
function talk(cards: unknown[], stages: SessionInfo['stages'] = []) {
  const notes = fresh(), sent: string[] = [];
  const tools = {
    query: (p: { options: Options; prompt: AsyncIterable<unknown> }) => Object.assign((async function* () {
      for await (const m of p.prompt) {
        sent.push(String((m as { message: { content: string } }).message.content));
        const next = cards.shift();
        if (next) { mkdirSync(join(notes, 'one'), { recursive: true }); writeFileSync(join(notes, 'one', CARDS_FILE), JSON.stringify(next)); }
        yield { type: 'assistant', uuid: `u${sent.length}`, parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Here you go.' }] } };
        yield { type: 'result', subtype: 'success', is_error: false };
      }
    })(), { interrupt: async () => {} }),
    history: async () => [], signIn: async () => true, notes, changed: () => {}, asks: () => true, cards: () => true,
  } as unknown as Tools;
  const info: SessionInfo = { id: 'one', project: '/a', title: 'x', state: 'quiet', stages, updated: 0 };
  const s = new Session(info, tools), board: Card[] = [], started: number[] = [], on: { down?: boolean } = {};
  const calls = new Map<string, (...a: never[]) => unknown>();
  handleChatCards((name, run) => { calls.set(name, run as never); }, {
    notes, sessionOf: () => s, mayChange: (p) => p,
    list: async (): Promise<CardList> => (on.down ? { ok: false, why: 'Your cards can’t be read right now.' } : { ok: true, cards: board }),
    put: async (_p, c) => { board.push({ number: board.length + 1, title: c.title, labels: [c.kind], summary: c.body }); return board.length; },
    start: (_p, c) => { started.push(c.number); return 'two'; }, piece: async (_s, _f, file) => ({ page: file, own: true }),
  });
  const press = async (name: string, ...a: unknown[]) => calls.get(`chat-card-${name}`)!(...(['one', ...a] as never[]));
  return { s, sent, board, started, on, press };
}
const shown = (s: Session) => s.view().chatCards ?? [];

describe('its buttons', () => {
  it('puts it on the board once, and offers to start it when this work is committed', async () => {
    const { s, sent, board, started, on, press } = talk([HOUSE]);
    s.say('and we don’t have several floors yet');
    await vi.waitFor(() => expect(shown(s)).toHaveLength(1));
    expect(s.info.state).toBe('quiet');
    const { id } = shown(s)[0]!;
    on.down = true;
    await expect(press('board', id)).rejects.toThrow('can’t be read');
    on.down = false;
    await Promise.all([press('board', id), press('board', id)]);
    expect(board).toMatchObject([{ title: HOUSE.title, summary: '**What it would do.** You see your whole house.\n\n- Pick a floor\n' }]);
    expect(shown(s)).toMatchObject([{ choice: 'yes', number: 1 }]);
    // nothing of it goes to the agent, so its own work goes on
    expect(sent).toHaveLength(1);
    s.say('go on');
    expect(shown(s)).toEqual([]);
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    await vi.waitFor(() => expect(s.info.state).toBe('quiet'));
    const inside = s as unknown as { t: { stages: string[] } };
    inside.t = { ...inside.t, stages: ['commit'] };
    expect(shown(s)).toHaveLength(1);
    expect([await press('start', id), await press('start', id), started, shown(s)]).toEqual(['two', 'two', [1], []]);
    s.close();
  });
  it('finds the one that is on the board already, and a no takes it away', async () => {
    const { s, board, press } = talk([[HOUSE, { ...HOUSE, title: 'A roof' }]]);
    board.push({ number: 7, title: 'Stack the floors into one house', labels: [], summary: '' });
    s.say('floors, and a roof');
    await vi.waitFor(() => expect(shown(s)).toHaveLength(2));
    const [house, roof] = shown(s);
    await press('board', house!.id); await press('later', roof!.id); await press('board', roof!.id);
    expect([board.length, shown(s)]).toMatchObject([1, [{ number: 7 }]]);
    s.close();
  });
  it('sends what was picked, and waits for the person until then', async () => {
    const { s, sent, press } = talk([PICK, PICK]);
    s.say('which ways are there?');
    await vi.waitFor(() => expect(s.info.state).toBe('needs-you'));
    const { id } = shown(s)[0]!;
    await expect(press('answer', id, {})).rejects.toThrow('first');
    await press('answer', id, { 0: ['Only words'], 2: 'A search' });
    await vi.waitFor(() => expect(sent[1]).toBe('On your card “Which list?” I answered:\n- “The list”: “Only words”\n- “What is missing?”: “A search”'));
    // the same question again is a new card, and it stays beside other words until they put it away
    await vi.waitFor(() => expect(shown(s)).toHaveLength(1));
    expect(shown(s)[0]!.id).not.toBe(id);
    s.say('never mind');
    expect(shown(s)).toHaveLength(1);
    await press('later', shown(s)[0]!.id);
    expect(shown(s)).toEqual([]);
    s.close();
  });
  it('needs the person no longer once the only question is put away', async () => {
    const { s, press } = talk([PICK]);
    s.say('go');
    await vi.waitFor(() => expect(s.info.state).toBe('needs-you'));
    await press('later', shown(s)[0]!.id);
    expect(s.info.state).toBe('quiet');
    s.close();
  });
  it('keeps a second card when the first is answered, and waits behind a question for one step', async () => {
    const { s, sent, press } = talk([[PICK, { ...PICK, title: 'Which colour?' }]]);
    s.say('go');
    await vi.waitFor(() => expect(shown(s)).toHaveLength(2));
    const [a, b] = shown(s), inside = s as unknown as { pending: unknown[] };
    inside.pending = [{ question: { kind: 'allow' } }];
    await expect(press('answer', a!.id, { 2: 'x' })).rejects.toThrow('first');
    expect(shown(s)).toHaveLength(2);
    inside.pending = [];
    await press('answer', a!.id, { 2: 'x' });
    await vi.waitFor(() => { expect(sent).toHaveLength(2); expect(s.info.state).toBe('needs-you'); });
    expect(shown(s)).toMatchObject([{ id: b!.id }]);
    s.close();
  });
  it('lets the agent write its card without a question', async () => {
    const { s } = talk([]), may = s as unknown as { mayUse: (t: string, i: object, o: object) => Promise<{ behavior: string }>; offers: { own: (f: string) => string }; pending: unknown[] };
    const file = may.offers.own(CARDS_FILE);
    mkdirSync(dirname(file), { recursive: true });
    expect((await may.mayUse('Write', { file_path: file }, {})).behavior).toBe('allow');
    // the small working versions of it too, and no script that would run outside the page
    const asked = (f: string) => Promise.race([may.mayUse('Write', { file_path: f }, { signal: new AbortController().signal }).then((r) => r.behavior), new Promise((ok) => { setTimeout(() => ok('asks'), 30); })]);
    expect([await asked(may.offers.own('hold.tsx')), await asked(may.offers.own('hold.mjs')), await asked('/a/src/hold.tsx')]).toEqual(['allow', 'asks', 'asks']);
    s.close();
  });
  it('has the agent ask in words when a card can’t be shown', async () => {
    const { s, sent, press } = talk([{ title: 'x' }]);
    s.say('go');
    await vi.waitFor(() => expect(s.view().cardLost).toBeTruthy());
    await press('words');
    await vi.waitFor(() => expect(sent[1]).toMatch(/^Your card couldn't be shown: .*blocks\. Ask it in your text/));
    expect(saidInPrompt(sent[1]!)).toMatchObject({ commit: false, push: false });
    expect(s.view().cardLost).toBeUndefined();
    s.close();
  });
  it('stands on Cairvio’s own board for real', async () => {
    const dir = fresh(), program = resolve('../bin/cairvio.mjs'), card = toCard(HOUSE, dir)!;
    execFileSync('git', ['init', '-q'], { cwd: dir });
    writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: readFileSync('../VERSION', 'utf8').trim(), profile: 'solo', language: 'typescript', modules: [], board: { use: 'cairvio' } }));
    const number = await offerCard(dir, program, { title: card.title, kind: card.kind!, body: cardText(card) });
    expect(await listCards(dir, program)).toMatchObject({ ok: true, here: true, cards: [{ number, title: HOUSE.title, labels: ['feature'] }] });
  }, 30_000);
  it('writes a body that starts well when there are only points', () => {
    expect(cardText(toCard({ ...HOUSE, show: [{ points: ['a', 'b'] }] }, '/n')!)).toBe('**What it would do.**\n\n- a\n- b\n');
  });
});

describe('more than one question at the end of a turn', () => {
  const TWO = 'Needed from you:\n1. Does it work with your photo? Say **done**, or tell me what is wrong.\n2. Shall I make the floors the next card?\n3. Which floor first?';
  const each = (text: string) => { const q = askFrom(text, 'q'); return q?.kind === 'reply' ? q.each : undefined; };
  it('gives each its own buttons, or words', () => {
    expect(askFrom(TWO, 'q')).toMatchObject({ title: '3 things need your answer', choices: [{ key: 'done' }] });
    expect(each(TWO)!.map((e) => e.choices.map((c) => c.key))).toEqual([['done'], ['yes', 'no'], []]);
  });
  it('takes a "say done" under the numbers along, and lines that go on', () => {
    expect(each('Needed from you:\n1. Is 5 enough\n   for a city?\n2. Which town?\nThen say **done** when it works.')).toMatchObject([{ n: '1', text: 'Is 5 enough for a city?' }, { n: '2' }, { n: '', choices: [{ key: 'done' }] }]);
    expect(each('Needed from you:\n1. Lines look better\n2. Pictures look better')).toBeUndefined();
    expect(each('Needed from you: say "done".')).toBeUndefined();
  });
  it('takes numbers that stand deeper for the options of the question above them', () => {
    for (const pad of ['', '  ']) expect(each(`Needed from you:\n${pad}1. Which colour?\n${pad}   1. Red\n${pad}   2. Blue\n${pad}2. How large?`)?.map((q) => [q.n, q.text])).toEqual([['1', 'Which colour? 1. Red 2. Blue'], ['2', 'How large?']]);
    expect(each('Needed from you: 1. Which colour?\n   2. How large?')).toHaveLength(2);
  });
  it('sends them under their numbers, where only a done is a yes to the commit', () => {
    const q = each(TWO)!;
    expect(answersTo(q, ['1:no', '0:done', '2=the  attic'])).toBe('1. done\n2. no\n3. “the attic”');
    expect(saidInPrompt(answersTo(q, ['1=done', '2=push it', '0="done"']))).toMatchObject({ commit: false, push: false });
    expect(saidInPrompt(answersTo(q, ['0:done', '1:no']))).toMatchObject({ commit: true });
    expect(saidInPrompt(answersTo(q, ['1:yes']))).toMatchObject({ commit: false, push: false, clear: false });
    expect([answersTo(q, ['1:push']), answersTo(q, ['2= ']), answersTo(q, ['done'])]).toEqual(['', '', '']);
  });
});
