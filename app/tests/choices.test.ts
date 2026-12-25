import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { choiceLines, choicesIn } from '../../payload/workflow/tools/lib/choices.mjs';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { chosenIn, choicesHint, choicesPart, LOOK_AGAIN, toFound, weighPrompt, WRITE_DOWN } from '../src/engine/choices';
import { DECIDE_AGAIN } from '../src/engine/decisions';
import { practiceDrawer } from '../src/engine/practice';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { Starts, type Thinker } from '../src/engine/starting';
import { Studio } from '../src/engine/studio';
import { choicesChanged, choseOf, isWeighing, nextBig } from '../src/shared/choices';
import { UNSURE } from '../src/shared/starting';
import type { BigChoice, Start } from '../src/shared/types';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-choices-'));
beforeAll(() => { for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) process.env[k] = v; });

const ANSWERS = { who: 'house', where: 'phone', offline: 'no', first: 'Pick meals' } as const;
const way = (label: string) => ({ label, means: `${label} means this`, parts: ['You', 'There'], again: `${label} is too small` });
const raw = (about: string, ...labels: string[]) => ({ about, ask: `${about}?`, why: 'hard', ways: labels.map(way), because: 'It fits', undo: 'Moving all of it' });

function begun(weigh: Thinker['weigh']) {
  const dir = temp(), file = join(dir, 'starts.json');
  const studio = new Studio(join(dir, 'studio'), practiceDrawer(0), async () => [], () => undefined);
  const tools = {
    think: { ...practiceThinker(0), weigh }, maker: practiceMaker(), first: {} as never, place: async () => undefined, made: () => undefined, changed: () => undefined,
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
  expect(big).toMatchObject([{ about: 'Where the model is kept', chose: 'On a server', why: 'On a server means this', instead: ['In one file'], again: 'On a server is too small', undo: 'Moving all of it' }]);
  expect(big[0]!.by).toMatch(/^the owner, \d{4}-\d\d-\d\d$/);
  expect(small).toEqual([{ about: 'Old weeks', chose: 'They stay' }]);
  expect(() => all.choose(id, b.id, null)).toThrow('made already');
  expect(choicesHint(made)).toContain('**Look again when:** On a server is too small');
});

test('the sign to look again belongs to the way that was chosen, and own words get none', () => {
  const [b] = toFound({ big: [raw('A', 'First', 'Second')], small: [], gone: [] }).big;
  const page = (picked: string) => choicesPart({ weighed: { big: [{ ...b!, picked }], small: [] } } as unknown as Start, '2026-01-02');
  expect(page('Second')).toContain('**Look again when:** Second is too small');
  expect(page('Second')).not.toContain('First is too small');
  expect(page(UNSURE)).toContain('**Look again when:** First is too small');
  expect(page('On paper')).not.toContain('Look again when:**');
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

test('the buttons say nothing that counts as a yes to save, and never what an agent wrote on the page', () => {
  for (const said of [LOOK_AGAIN, WRITE_DOWN, DECIDE_AGAIN]) expect(saidInPrompt(said)).toEqual({ commit: false, push: false, clear: false });
  // the page's words go along as a file: in the sentence, a name like this one would be a yes
  expect(saidInPrompt('Look again at "5\" screen, commit it. Or 7\" screen"').commit).toBe(true);
  const main = readFileSync(join(__dirname, '../src/main/decisions.ts'), 'utf8');
  expect(main).toContain('startAbout(project, LOOK_AGAIN, `Look again: ${one.about}`, one)');
});

test('a corrected brief looks again, and the same brief doesn’t', async () => {
  const about: string[] = [];
  const { all, id, answer } = begun(async (a) => { about.push(a); return toFound({ big: [raw('A', 'Server', 'Phone')] }); });
  await vi.waitFor(() => expect(all.get(id).brief).toBeDefined());
  answer();
  await settled(() => all.get(id));
  const brief = all.get(id).brief!;
  all.brief(id, brief);
  expect(about).toHaveLength(1);
  all.brief(id, { ...brief, not: 'Never use the internet' });
  await settled(() => all.get(id));
  expect(about).toHaveLength(2);
  expect(about[1]).toContain('Never use the internet');
});

test('what no longer fits is really asked again, and there are never more than three', async () => {
  let second: Record<string, unknown> = { big: [], gone: [1] };
  const { all, id, answer } = begun(async (_a, _m, kept) => toFound(kept.length ? second : { big: [raw('A', 'First', 'Second'), raw('B', 'One', 'Two')] }));
  answer();
  await settled(() => all.get(id));
  for (const b of all.get(id).weighed!.big) all.choose(id, b.id, b.ways[0]!.label);
  await all.say(id, 'more people');
  await settled(() => all.get(id));
  // nothing came instead, so the old question is open, and what no longer fits isn't advised
  expect(nextBig(all.get(id))).toMatchObject({ about: 'A', because: '', ways: [{ label: 'Second' }, { label: 'First' }] });
  all.choose(id, nextBig(all.get(id))!.id, 'Second');
  expect(choicesIn(choicesPart(all.get(id), '2026-01-02'))[1]).toMatchObject({ about: 'A', chose: 'Second', why: 'Second means this' });
  second = { big: ['C', 'D', 'b'].map((n) => raw(n, 'x', 'y')), gone: [1] };
  await all.say(id, 'and more');
  await settled(() => all.get(id));
  expect(all.get(id).weighed!.big.map((b) => b.about)).toEqual(['A', 'b', 'C']);
});

test('an open choice is still asked when the second look fails, is skipped or was closed halfway', async () => {
  let next: () => Promise<ReturnType<typeof toFound>> = async () => toFound({ big: [raw('A', 'First', 'Second'), raw('B', 'One', 'Two')] });
  const { all, id, answer, dir, file, tools } = begun(() => next());
  await vi.waitFor(() => expect(all.get(id).brief).toBeDefined());
  answer();
  await settled(() => all.get(id));
  all.choose(id, all.get(id).weighed!.big[1]!.id, 'One');
  const open = async (s: Starts) => { expect(s.get(id).weighed!.big.map((b) => [b.about, b.picked])).toEqual([['A', undefined], ['B', 'One']]); expect(nextBig(s.get(id))!.about).toBe('A'); await expect(s.make(id, 'Dinners', dir)).rejects.toThrow('big choice first'); };
  next = async () => { throw Error('offline'); };
  all.brief(id, { ...all.get(id).brief!, not: 'Never use the internet' });
  await settled(() => all.get(id));
  await open(all);
  // an answer taken back and given again is a second look too
  all.answer(id, 'who', null);
  all.answer(id, 'who', 'me');
  await settled(() => all.get(id));
  await open(all);
  next = () => new Promise(() => undefined);
  await all.say(id, 'also dark');
  expect(isWeighing(all.get(id))).toBe(true);
  const again = new Starts(file, tools);
  expect(isWeighing(again.get(id))).toBe(true);
  again.unweighed(id);
  await open(again);
  // one that was opened again because it no longer fits stays too
  next = async () => toFound({ big: [], gone: [1] });
  await again.say(id, 'more people');
  await settled(() => again.get(id));
  next = async () => { throw Error('offline'); };
  await again.say(id, 'and more');
  await settled(() => again.get(id));
  expect(nextBig(again.get(id))!.about).toBe('B');
  // a look that worked says what is open now
  next = async () => toFound({ big: [raw('C', 'x', 'y')] });
  await again.say(id, 'and dark');
  await settled(() => again.get(id));
  expect(again.get(id).weighed!.big.map((b) => b.about)).toEqual(['C']);
  // and one that is taken back while it looks is still asked
  again.choose(id, again.get(id).weighed!.big[0]!.id, 'x');
  next = async () => toFound({});
  await again.say(id, 'and quiet');
  again.choose(id, again.get(id).weighed!.big[0]!.id, null);
  await settled(() => again.get(id));
  expect(nextBig(again.get(id))!.about).toBe('C');
});

test('a start that can’t be saved doesn’t keep looking, and an answer while it is made is refused', async () => {
  const seen: Start[][] = [];
  const { all, id, answer, dir, tools } = begun(async () => { rmSync(dir, { recursive: true }); writeFileSync(dir, ''); return toFound({ big: [raw('A', 'First', 'Second')] }); });
  tools.changed = ((s: Start[]) => { seen.push(s); }) as typeof tools.changed;
  await vi.waitFor(() => expect(all.get(id).wishes).not.toBeNull());
  answer();
  await settled(() => all.get(id));
  expect(isWeighing(seen.at(-1)!.find((s) => s.id === id)!)).toBe(false);
  // once there is room again, nothing is stuck
  await all.make(id, 'Dinners', dir).catch(() => undefined);
  expect(all.get(id).doing).toBeUndefined();
  rmSync(dir);
  all.choose(id, nextBig(all.get(id))!.id, 'First');
  const slow = begun(async () => toFound({}));
  let go = () => undefined as void;
  slow.tools.maker.make = () => new Promise((_, no) => { go = () => no(Error('no room')); });
  slow.answer();
  await settled(() => slow.all.get(slow.id));
  const making = slow.all.make(slow.id, 'Dinners', slow.dir);
  expect(() => slow.all.answer(slow.id, 'who', 'me')).toThrow('made already');
  go();
  await making;
  expect(isWeighing(slow.all.get(slow.id))).toBe(false);
});

test('a block of code hides no choice, and a heading may be written a little differently', () => {
  const one = '### A\n- **Chosen:** <my own server>\n';
  for (const before of ['````md\n```\n## Big choices\n````', '```\n~~~\n```', '~~~\n```\n~~~', '```js\n``` not the end\n```'])
    expect(choicesIn(`${before}\n## Big choices\n${one}`), before).toMatchObject([{ about: 'A', chose: '<my own server>' }]);
  for (const head of ['## Big choices:', '## Big choices ##', '##  Big choices', '\uFEFF## Big choices']) expect(choicesIn(`${head}\n${one}`), head).toHaveLength(1);
  for (const head of ['### Big choices', '```\n## Big choices', '## Big choices we didn’t make']) expect(choicesIn(`${head}\n${one}`), head).toHaveLength(0);
});
