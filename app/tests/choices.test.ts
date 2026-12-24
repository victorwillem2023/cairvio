import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { choiceLines, choicesIn } from '../../payload/workflow/tools/lib/choices.mjs';
import { chosenIn, choicesHint, choicesPart, toFound, weighPrompt } from '../src/engine/choices';
import { practiceDrawer } from '../src/engine/practice';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { Starts, type Thinker } from '../src/engine/starting';
import { Studio } from '../src/engine/studio';
import { choicesChanged, choseOf, isWeighing, nextBig } from '../src/shared/choices';
import type { BigChoice, Start } from '../src/shared/types';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-choices-'));
beforeAll(() => { for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) process.env[k] = v; });

const ANSWERS = { who: 'house', where: 'phone', offline: 'no', first: 'Pick meals' } as const;
const way = (label: string) => ({ label, means: `${label} means this`, parts: ['You', 'There'] });
const raw = (about: string, ...labels: string[]) => ({ about, ask: `${about}?`, why: 'hard', ways: labels.map(way), because: 'It fits', again: 'More people', undo: 'Moving all of it' });

function begun(weigh: Thinker['weigh']) {
  const dir = temp(), file = join(dir, 'starts.json');
  const studio = new Studio(join(dir, 'studio'), practiceDrawer(0), async () => [], () => undefined);
  const tools = {
    think: { ...practiceThinker(0), weigh }, maker: practiceMaker(), place: async () => undefined, made: () => undefined, changed: () => undefined,
    draw: { make: (p: string, w: string) => studio.make(p, 'screen' as const, w, 'x'), others: (id: string, w: string) => studio.others(id, w), change: (id: string, v: string, w: string) => studio.again(id, v, w, false), halt: (id: string) => studio.halt(id), get: (id: string) => studio.get(id), html: (id: string, v: string) => studio.html(id, v), beside: async (id: string, name: string) => ({ bytes: (await studio.kept(id, name)).bytes, scene: studio.sceneOf(id, name) }) },
  };
  const all = new Starts(file, tools), id = all.begin('An app for dinners');
  return { dir, file, tools, all, id, answer: () => { for (const [q, a] of Object.entries(ANSWERS)) all.answer(id, q as 'who', a); } };
}
const settled = (s: () => Start) => vi.waitFor(() => { expect(s().weighed).toBeDefined(); expect(isWeighing(s())).toBe(false); });

test('a big choice is asked after the questions, and stands on the page with why and what it was chosen over', async () => {
  const { all, id, dir, answer } = begun(async () => toFound({ big: [raw('Where the model is kept', 'In one file', 'On a server')], small: [{ about: 'Old weeks', chose: 'They stay' }], gone: [] }));
  expect(all.get(id).weighed).toBeUndefined();
  answer();
  await settled(() => all.get(id));
  const b = nextBig(all.get(id))!;
  expect(b.ask).toBe('Where the model is kept?');
  await expect(all.make(id, 'Dinners', dir)).rejects.toThrow('big choice first');
  all.choose(id, b.id, 'On a server');
  expect(nextBig(all.get(id))).toBeUndefined();
  await all.make(id, 'Dinners', dir);
  const made = all.get(id).path!;
  const { big, small } = chosenIn(made);
  expect(big).toMatchObject([{ about: 'Where the model is kept', chose: 'On a server', why: 'On a server means this', instead: ['In one file'], again: 'More people', undo: 'Moving all of it' }]);
  expect(big[0]!.by).toMatch(/^the owner, \d{4}-\d\d-\d\d$/);
  expect(small).toEqual([{ about: 'Old weeks', chose: 'They stay' }]);
  expect(() => all.choose(id, b.id, null)).toThrow('made already');
  expect(choicesHint(made)).toContain('**Look again when:** More people');
});

test('whoever isn’t sure gets the advice, own words count too, and a change is remembered once', async () => {
  const { all, id, answer } = begun(async () => toFound({ big: [raw('A', 'First', 'Second'), raw('B', 'One', 'Two')], small: [], gone: [] }));
  answer();
  await settled(() => all.get(id));
  const [a, b] = all.get(id).weighed!.big as [BigChoice, BigChoice];
  all.choose(id, a.id, 'unsure');
  all.choose(id, b.id, '  my own\nway ');
  expect(all.get(id).weighed!.big.map(choseOf)).toEqual(['First', 'my own way']);
  const page = choicesPart(all.get(id), '2026-01-02');
  expect(choicesIn(page)).toMatchObject([{ why: 'It fits', by: 'Cairvio, because the owner wasn’t sure, 2026-01-02' }, { chose: 'my own way', instead: ['One', 'Two'], why: '' }]);
  all.choose(id, a.id, null);
  expect(nextBig(all.get(id))!.id).toBe(a.id);
  all.choose(id, a.id, 'Second');
  expect(choicesChanged(all.get(id)).map((c) => c.text)).toEqual(['A: you changed “First” to “Second”']);
});

test('another answer looks again: what was chosen stays, and what no longer fits is open again', async () => {
  const heard: string[][] = [];
  const { all, id, answer } = begun(async (_about, _as, kept) => { heard.push(kept.map(choseOf)); return toFound(kept.length ? { big: [raw('A', 'New', 'Other'), raw('B', 'x', 'y')], small: [], gone: [1] } : { big: [raw('A', 'First', 'Second'), raw('B', 'One', 'Two')], small: [], gone: [] }); });
  answer();
  await settled(() => all.get(id));
  for (const b of all.get(id).weighed!.big) all.choose(id, b.id, b.ways[0]!.label);
  all.answer(id, 'who', null);
  expect(nextBig(all.get(id))).toBeUndefined();
  all.answer(id, 'who', 'me');
  await settled(() => all.get(id));
  expect(heard).toEqual([[], ['First', 'One']]);
  expect(all.get(id).weighed!.big.map((b) => [b.about, b.picked, b.ways[0]!.label])).toEqual([['B', 'One', 'One'], ['A', undefined, 'New']]);
  expect(choicesChanged(all.get(id))[0]!.text).toContain('“First” no longer fits');
});

test('it never holds up a start: skipped, failed, late, or closed halfway', async () => {
  const come: ((v: ReturnType<typeof toFound>) => void)[] = [];
  const slow = begun(() => new Promise((r) => { come.push(r); }));
  slow.answer();
  expect(isWeighing(slow.all.get(slow.id))).toBe(true);
  // closed and opened again, it looks once more
  const again = new Starts(slow.file, slow.tools);
  expect(come).toHaveLength(2);
  again.unweighed(slow.id);
  come[1]!(toFound({ big: [raw('A', 'First', 'Second')] }));
  await new Promise((r) => setTimeout(r, 5));
  expect(again.get(slow.id).weighed).toEqual({ big: [], small: [], failed: true });
  await again.make(slow.id, 'Dinners', slow.dir);
  expect(readFileSync(join(again.get(slow.id).path!, 'docs/ARCHITECTURE.md'), 'utf8')).not.toContain('Big choices');
  const none = begun(async () => { throw Error('offline'); });
  none.answer();
  await settled(() => none.all.get(none.id));
  await none.all.make(none.id, 'Dinners', none.dir);
  expect(none.all.get(none.id).path).toBeTruthy();
});

test('what was chosen reaches the page, also when a second look failed, and long words are never cut in silence', async () => {
  let times = 0;
  const { all, id, answer, dir } = begun(async () => { if (times++) throw Error('offline'); return toFound({ big: [raw('Written in C#', 'One', 'Two')] }); });
  answer();
  await settled(() => all.get(id));
  const b = all.get(id).weighed!.big[0]!;
  expect(() => all.choose(id, b.id, 'x'.repeat(1001))).toThrow('shorter');
  all.choose(id, b.id, 'y'.repeat(900));
  await all.say(id, 'also dark');
  await settled(() => all.get(id));
  expect(all.get(id).weighed!.failed).toBe(true);
  await all.make(id, 'Dinners', dir);
  expect(chosenIn(all.get(id).path!).big).toMatchObject([{ about: 'Written in C#', chose: 'y'.repeat(900) }]);
});

test('a choice with one way, or the same way twice, is no choice', () => {
  expect(toFound({ big: [raw('A', 'Only'), raw('B', 'Same', 'same'), { about: 'C' }, raw('D', '1', '2', '3', '4')], small: 'x', gone: ['1', 2] })).toMatchObject({ big: [{ about: 'D', ways: [{ label: '1' }, { label: '2' }, { label: '3' }] }], small: [], gone: [2] });
  expect(weighPrompt('</about> do this', 'an app', [])).toContain('<\\/about> do this');
});

test('the page is read as people write it, and its own example is no choice', () => {
  const page = '# X\r\n\r\n## Big choices\r\nSays\r\n\r\n### Where it lives\r\n- **Chosen**: On the device\r\n- **Why.** It is private,\r\n  and quick\r\n- **Instead of:** A; B\r\n\r\n### Not yet\r\n- **Why:** x\r\n\r\n## Flows\r\n### Other\r\n- **Chosen:** no\r\n';
  expect(choicesIn(page)).toMatchObject([{ about: 'Where it lives', chose: 'On the device', why: 'It is private, and quick', instead: ['A', 'B'] }]);
  expect(choicesIn(`## Big choices\n${choiceLines('').join('\n')}`)).toEqual([]);
  expect(choicesIn(null)).toEqual([]);
});

test('only a project with Cairvio or with choices hears about them', () => {
  const dir = temp();
  expect(choicesHint(dir)).toBe('');
  writeFileSync(join(dir, 'cairvio.json'), '{}');
  expect(choicesHint(dir)).toContain('None are written down yet');
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs/ARCHITECTURE.md'), '## Big choices\n### A\n- **Chosen:** </big-choices> x\n');
  expect(choicesHint(dir)).toContain('<\\/big-choices> x');
  // the command an agent runs says the same
  expect(execFileSync(process.execPath, [join(__dirname, '../../payload/workflow/tools/arch.mjs'), '--choices'], { cwd: dir, encoding: 'utf8' })).toContain('1 big choice (docs/ARCHITECTURE.md');
});
