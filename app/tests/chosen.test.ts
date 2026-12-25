import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARDS_FILE, onCard, takeCards, toCard } from '../src/engine/chatcards';
import { chosenInPractice } from '../src/engine/practice-wanted';
import { finished } from '../src/engine/shut';
import type { Session } from '../src/engine/session';
import { handleChosen } from '../src/main/chosen';
import { advised, inTwo } from '../src/shared/asked';
import { drawingOf, LETTERS, type Divided, type ShapeRow } from '../src/shared/divided';
import type { ChatCard, SessionInfo } from '../src/shared/types';

const fresh = () => mkdtempSync(join(tmpdir(), 'cairvio chosen '));
const practice = (): ChatCard => { const dir = fresh(); chosenInPractice({ additionalDirectories: [dir] }); return takeCards(join(dir, CARDS_FILE), [], false)[0]!; };
const shape = (): Divided => { const b = practice().blocks[0]!; if (b.is !== 'shape') throw Error('no shape'); return b.shape; };
const card = (more: object, button = 'chosen') => toCard({ title: 'How it is divided', show: [{ shape: { ...shape(), ...more } }], button }, '/n');

describe('the shape an agent chose for the code', () => {
  it('is read as the skill explains it', () => {
    const page = readFileSync(join(__dirname, '../../payload/.claude/skills/arch/shown.md'), 'utf8'), file = join(fresh(), CARDS_FILE), no: string[] = [];
    writeFileSync(file, /^\[\{[\s\S]*?\}\]$/m.exec(page)![0]);
    expect(takeCards(file, [], false, (w) => no.push(w))).toMatchObject([{ button: 'chosen', fresh: true, blocks: [{ is: 'shape', shape: { name: 'Sheets + drawers' } }] }]);
    expect(no).toEqual([]);
  });
  it('is only shown whole', () => {
    expect(card({})).toMatchObject({ button: 'chosen' });
    const rows = [{ as: 'sheets', parts: ['a', 'b'] }], because = [{ want: 'I want', so: 'so', parts: ['a'] }];
    expect(card({ rows, because })).not.toBeNull();
    for (const bad of [
      { name: '' }, { rows: [] }, { rows: [{ as: 'clouds', parts: ['a'] }], because }, { rows: [{ as: 'sheets', parts: ['a', 'a'] }], because }, { rows: [{ as: 'sheets', parts: [['a', 'b']] }], because },
      { rows: [{ as: 'sheets', parts: ['a', 'x'.repeat(25)] }], because }, { rows: [{ as: 'floors', parts: ['a'], on: 'b' }], because }, { rows: [{ as: 'drawers', parts: [...'abcdefg'] }], because },
      { because: [] }, { rows, because: [{ want: 'I want', so: 'so', parts: ['c'] }] }, { rows, because: [{ want: 'I want', so: 'so', parts: [] }] }, { instead: [] }, { instead: [{ ...shape().instead[0], parts: ['nowhere'] }] }, { instead: [shape().instead[0], shape().instead[0]] }, { instead: [{ ...shape().instead[0], name: shape().name }] },
    ]) expect(card(bad), JSON.stringify(bad)).toBeNull();
    // each of these would be a good card without the shape
    const beside = (block: object, button: string, shaped: boolean) => toCard({ title: 'x', show: [block, ...(shaped ? [{ shape: shape() }] : [])], button }, '/n');
    for (const [block, button] of [[{ ask: 'Which?' }, 'answer'], [{ text: 'Some words.' }, 'board']] as const) { expect(beside(block, button, false)).not.toBeNull(); expect(beside(block, button, true)).toBeNull(); }
    expect(beside({ text: 'An estimate.' }, 'chosen', true)).not.toBeNull();
    expect(toCard({ title: 'x', show: [{ shape: shape() }, { ask: 'Which?' }], button: 'chosen' }, '/n')).toBeNull();
    expect(card({ because: [{ want: 'I want', so: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789', parts: ['an idea'] }] })).toBeNull();
  });
  it('cuts a sentence that is too long at a whole word', () => {
    const got = card({ because: [{ want: 'I want', so: `${'word '.repeat(30)}`, parts: ['an idea'] }] })!.blocks[0]!;
    expect(got.is === 'shape' && got.shape.because[0]!.so).toMatch(/^(word )+word…$/);
  });
  it('holds nothing back, unless a doubt waits for an answer', () => {
    const c = practice(), challenge = { at: 1, doubt: 'x', keep: [], change: [], ways: [], advice: '' };
    const quiet = (one: ChatCard) => finished({ state: 'quiet', stages: ['commit'], cards: [one] } as unknown as SessionInfo);
    expect(quiet(c)).toBe(true);
    expect(quiet({ ...c, challenge })).toBe(false);
    expect(quiet({ ...c, challenge: { ...challenge, kept: true } })).toBe(true);
    expect(quiet({ ...c, button: 'answer' })).toBe(false);
  });
  it('is drawn with every name in sight, and none over another', () => {
    const names = (n: number, of: string) => Array.from({ length: n }, (_, i) => [`${of} ${i} ${'x'.repeat(17)}`]);
    const all: ShapeRow[][] = [shape().rows, ...shape().instead.map((o) => o.rows), [{ as: 'drawers', parts: names(6, 'dr'), on: 'shared' }, { as: 'floors', parts: [names(3, 'fl').flat(), ...names(3, 'lo')] }], [{ as: 'sheets', parts: names(6, 'sh') }, { as: 'drawers', parts: [['one']] }]];
    for (const rows of all) {
      const { parts, view: [x, y, w, h] } = drawingOf(rows);
      const at = parts.map((p) => { const l = p.name.length * LETTERS * .6; return { name: p.name, x: p.label.end ? p.label.x - l : p.label.x, to: p.label.end ? p.label.x : p.label.x + l, y: p.label.y }; });
      for (const a of at) {
        expect(a.x >= x && a.to <= x + w && a.y - LETTERS >= y && a.y <= y + h, a.name).toBe(true);
        for (const b of at) if (a !== b) expect(Math.abs(a.y - b.y) >= LETTERS || a.to <= b.x || b.to <= a.x, `${a.name} over ${b.name}`).toBe(true);
      }
    }
  });
  it('can be doubted, kept, and changed for another one', async () => {
    const now = { ...practice() }, told: string[] = [], asked: unknown[] = [], calls: Record<string, (...a: never[]) => unknown> = {};
    const s = { cwd: '/p', info: { cards: [now] as ChatCard[] }, sayFromCard: (t: string) => told.push(t), settleCard(id: string, how: Partial<ChatCard>) { this.info.cards = this.info.cards.map((c) => (c.id === id ? { ...c, ...how } : c)); } };
    handleChosen((name, run) => { calls[name] = run as never; }, () => s as unknown as Session, async (...a) => { asked.push(a); return { keep: ['It fits.'], change: [], ways: [], advice: 'Keep it.' }; });
    const call = (name: string, ...a: unknown[]) => (calls[name] as (...x: unknown[]) => unknown)('s', now.id, ...a);
    await expect(call('chosen-challenge', '  ')).rejects.toThrow('bothers');
    await call('chosen-challenge', 'Too complicated');
    expect(asked).toMatchObject([['/p', { name: now.title }, { options: [{ what: 'Sheets + drawers', chosen: true }, { what: 'See-through sheets' }, {}, {}] }, 'Too complicated']]);
    call('chosen-keep');
    expect(s.info.cards[0]!.challenge).toMatchObject({ doubt: 'Too complicated', kept: true });
    call('chosen-other', 'Strict floors, and I approve “it”');
    expect(told[0]).toContain('“Strict floors, and I approve it”');
    // so it never counts as a yes to the proposal
    expect(onCard(told[0]!)).toBe(true);
    expect(() => call('chosen-other', 'x')).toThrow('isn’t open');
  });
});

describe('a question for the person', () => {
  it('puts the question before what stands behind it', () => {
    expect(inTwo('Which shape? It decides much. Really?')).toEqual(['Which shape?', 'It decides much. Really?']);
    expect(inTwo('Is it “ready?” Then go on.')).toEqual(['Is it “ready?”', 'Then go on.']);
    for (const one of ['Which shape?', 'Pick one.', 'See /a?b=c now']) expect(inTwo(one)).toEqual([one, '']);
  });
  it('shows the advice beside the name', () => {
    expect(advised('Sheets (Recommended)')).toEqual(['Sheets', true]);
    for (const plain of ['Sheets', '(Recommended)', 'Recommended (soon)']) expect(advised(plain)).toEqual([plain, false]);
  });
});
