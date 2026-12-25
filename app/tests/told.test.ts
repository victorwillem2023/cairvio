import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARDS_FILE, takeCards, toCard } from '../src/engine/chatcards';
import { toldInPractice } from '../src/engine/practice-told';
import { waitsOn } from '../src/shared/ending';
import { priceOf, sumsOf } from '../src/shared/figures';
import type { ChatCard, ToldBlock } from '../src/shared/types';

const fresh = () => mkdtempSync(join(tmpdir(), 'cairvio told '));
const KINDS = { views: 'advise', costs: 'estimate', stack: 'setup', jobs: 'anatomy' } as const;
type Kind = keyof typeof KINDS;
const all = Object.keys(KINDS) as Kind[];
const practice = (kind: Kind): ChatCard => { const dir = fresh(); toldInPractice({ additionalDirectories: [dir] }, kind); return takeCards(join(dir, CARDS_FILE), [], false)[0]!; };
const inside = (kind: Kind) => (practice(kind).blocks[0] as unknown as Record<string, Record<string, unknown>>)[kind]!;
const card = (kind: Kind, more: object, button = 'shown', beside: object[] = []) => toCard({ title: 'x', button, show: [{ [kind]: { ...inside(kind), ...more } }, ...beside] }, '/n');

describe('a drawing that an agent tells', () => {
  it.each(all)('is read as the skill explains it: %s', (kind) => {
    const page = readFileSync(join(__dirname, `../../payload/.claude/skills/${KINDS[kind]}/shown.md`), 'utf8'), file = join(fresh(), CARDS_FILE), no: string[] = [];
    writeFileSync(file, /^\[\{[\s\S]*?\}\]$/m.exec(page)![0]);
    const got = takeCards(file, [], false, (w) => no.push(w));
    expect(no).toEqual([]);
    expect(got).toMatchObject([{ button: 'shown', fresh: true, blocks: [{ is: kind }] }]);
    expect(waitsOn(got[0]!)).toBe(false);
  });
  it.each(all)('goes with words beside it, and with no question: %s', (kind) => {
    expect(card(kind, {}, 'shown', [{ text: 'An estimate.' }])).not.toBeNull();
    expect(card(kind, {}, 'shown', [{ ask: 'Which?' }])).toBeNull();
    for (const button of ['answer', 'board', 'chosen']) expect(card(kind, {}, button)).toBeNull();
    expect(toCard({ title: 'x', button: 'shown', show: [{ text: 'Only words.' }] }, '/n')).toBeNull();
  });
  it('is only shown whole', () => {
    const see = [{ option: 'A', says: 'x' }], options = [{ name: 'A' }, { name: 'B' }], advisors = [{ role: 'r', sees: see }], ok = { options, advisors, advise: 'A' };
    expect(card('views', ok)).not.toBeNull();
    for (const bad of [{ advise: 'C' }, { options: [{ name: 'A' }] }, { options: [...options, { name: 'A' }] }, { advisors: [] }, { advisors: [{ role: 'r', takes: 'C', sees: see }] }, { advisors: [...advisors, ...advisors] }, { advisors: [{ role: 'r', sees: [{ option: 'C', says: 'x' }] }] }, { why: '' }]) expect(card('views', { ...ok, ...bad }), JSON.stringify(bad)).toBeNull();
    const row = { what: 'a', now: 1, later: 2 };
    expect(card('costs', { rows: [row] })).not.toBeNull();
    for (const bad of [{ rows: [] }, { rows: [{ ...row, now: '1' }] }, { rows: [{ ...row, once: -1 }] }, { rows: [{ ...row, once: 'x' }] }, { rows: [row], today: '38' }, { rows: [row], money: '' }]) expect(card('costs', bad), JSON.stringify(bad)).toBeNull();
    for (const bad of [{ rows: [] }, { rows: [{ part: 'a', choice: 'b' }] }, { left: [{ what: 'a' }] }]) expect(card('stack', bad), JSON.stringify(bad)).toBeNull();
    const job = { job: 'a', home: ['b'] };
    expect(card('jobs', { jobs: [job, job] })).not.toBeNull();
    for (const bad of [{ jobs: [job] }, { end: '' }, { jobs: [job, { ...job, wrong: 'two' }] }, { jobs: [job, { job: 'a', home: [] }] }, { jobs: [job, { ...job, wrong: 'odd' }] }]) expect(card('jobs', bad), JSON.stringify(bad)).toBeNull();
    expect(card('stack', { left: [{ what: 'a', when: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' }] })).toBeNull();
  });
  it('adds up what it costs, and says which price nobody checked', () => {
    const b = practice('costs').blocks[0] as ToldBlock;
    if (b.is !== 'costs') throw Error('no costs');
    expect(sumsOf(b.costs)).toEqual({ now: 38.7, later: 368, once: 40 });
    expect(b.costs.rows.filter((r) => !r.checked)).toHaveLength(1);
    expect(sumsOf({ money: '€', rows: [{ what: 'a', now: .1, later: 0 }, { what: 'b', now: .2, later: 0 }] }).now).toBe(.3);
    expect([priceOf('€', 38), priceOf('USD', 9.5), priceOf('€', -5)]).toEqual(['€38', 'USD 9.50', '−€5']);
  });
});
