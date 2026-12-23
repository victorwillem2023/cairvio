import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { folderOf, readChanges } from '../src/engine/changes';
import { withoutPointed } from '../src/engine/pointed';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { practiceDrop } from '../src/engine/practice-spike';
import { Session, type Tools } from '../src/engine/session';
import { buildIt, dropSpike, headOf, isSpike, lookAtSpike, readNote, spikeIn, spikesOf, threwAway, trySomething } from '../src/engine/spike';
import { typed } from '../src/engine/timeline';
import type { SessionInfo, SpikePlace } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });
const PAGE = 'docs/decisions/spike-x.md';
const note = (learned: string, decision = 'Build it.', build = '') => readNote(`# Can it?\n\n## What we learned\n${learned}\n\n## Decision\n${decision}\n\n## If we build it\n${build}\n`, PAGE);

describe('the words of a try-out', () => {
  it('sends the question to Cairvio’s own command, and shows the person only their own words', () => {
    const text = trySomething('Can the map work offline?', 14);
    expect(text).toMatch(/^\/spike #14 Can the map work offline\?\n/);
    expect(withoutPointed(text)).toBe('/spike #14 Can the map work offline?');
    // out of a saved session too, where the command stands apart from its words
    expect(typed(`<command-name>/spike</command-name><command-args>${text.slice(7)}</command-args>`)).toBe('/spike #14 Can the map work offline?');
  });

  it('knows a try-out the person typed themselves', () => {
    expect(spikeIn('/spike 14')).toEqual({ question: '', card: 14 });
    expect(spikeIn('/spike #14 Is it fast?')).toEqual({ question: 'Is it fast?', card: 14 });
    expect(spikeIn('/spike 3D on a phone?')).toEqual({ question: '3D on a phone?' });
    expect(spikeIn('/spike 3 ways to draw the map')).toEqual({ question: '3 ways to draw the map' });
    expect(spikeIn('/spike #14 Is it fast?\nOnly on Android.')).toEqual({ question: 'Is it fast?\nOnly on Android.', card: 14 });
    expect(headOf('Is it fast?\nOnly on Android.')).toBe('Is it fast?');
    expect(spikeIn('/spikes')).toBeNull();
    expect(spikeIn('what is a /spike')).toBeNull();
  });

  it('never lets a question that starts with a number pass for a card, and leaves typed words as they are', () => {
    const text = withoutPointed(trySomething('3 ways to draw the map'));
    expect(text).toBe('/spike Question: 3 ways to draw the map');
    expect(spikeIn(text)).toEqual({ question: '3 ways to draw the map' });
    const own = '/spike 14 Is it fast?\nOnly on Android.';
    expect(withoutPointed(trySomething('x', undefined, own))).toBe(own);
  });

  it('puts nothing of the question in the words of its buttons, and no word that lets a commit through', () => {
    for (const text of [threwAway('spike-x'), buildIt('spike-x'), buildIt('spike-x', 14)]) expect(text).not.toMatch(/\b(?:done|commit|push|merge|ship)\b/i);
    expect(buildIt('spike-x', 14)).toMatch(/^\/work 14 /);
  });
});

describe('what a note says', () => {
  it('takes the answer, the advice, the size and what it has to cover', () => {
    expect(note('Yes, it **works** offline. It is quick too.', 'Build it, with lines.', 'Size: medium\n- Save a city.\n- Say how old\n  it is.')).toMatchObject({
      question: 'Can it?', answer: 'Yes, it works offline.', advice: 'build', size: 'medium', covers: ['Save a city.', 'Say how old it is.'], ways: [], rows: [],
    });
  });

  it('reads an older note without any of that, and claims nothing it doesn’t say', () => {
    const n = note('- 3 of 5 watches work\n- the rest is closed', 'We wait.');
    expect(n).toMatchObject({ answer: '3 of 5 watches work', covers: [] });
    expect(n).not.toHaveProperty('advice');
    expect(n).not.toHaveProperty('size');
    expect(note('No.', 'Do not build it.').advice).toBe('drop');
    expect(note('No.', 'Change the idea: a list first.').advice).toBe('change');
    expect(readNote('just words', PAGE)).toMatchObject({ question: 'x', answer: '' });
  });

  it('lays the ways side by side, with bars only where one row has one unit', () => {
    const { ways, rows } = note('Lines win.\n\n| | Pictures | **Lines** |\n|---|---|---|\n| Room | 84 MB | 6 MB |\n| Works | yes | no |\n| Open | 400 ms | 0.9 s |');
    expect(ways).toEqual([{ name: 'Pictures' }, { name: 'Lines', picked: true }]);
    expect(rows[0]).toEqual({ label: 'Room', cells: [{ says: '84 MB', part: 1 }, { says: '6 MB', part: 6 / 84 }] });
    expect(rows.slice(1).flatMap((r) => r.cells).every((c) => c.part === undefined)).toBe(true);
  });

  it('turns a table that was written the other way round', () => {
    const { ways, rows } = note('Lines win.\n\n| Way | Room | Open |\n|---|---|---|\n| Pictures | 84 MB | 0.4 s |\n| **Lines** | 6 MB | 0.9 s |');
    expect(ways.map((w) => w.name)).toEqual(['Pictures', 'Lines']);
    expect(ways[1]!.picked).toBe(true);
    expect(rows.map((r) => r.label)).toEqual(['Room', 'Open']);
  });
});

describe('a note as people really write them', () => {
  it('finds an answer that starts bold or with a number, and never takes the advice for it', () => {
    expect(note('**Yes, the map works offline.** Saving takes a while.\n\nSurprise: the phone gets warm.').answer).toBe('Yes, the map works offline.');
    expect(note('2.5 seconds is fast enough.\n\nMore words.').answer).toBe('2.5 seconds is fast enough.');
    expect(note('Lines win.\n| | A | **B** |\n|---|---|---|\n| Room | 2 MB | 1 MB |')).toMatchObject({ answer: 'Lines win.', ways: [{ name: 'A' }, { name: 'B', picked: true }] });
    expect(note('| | A | B |\n|---|---|---|\n| Room | 2 MB | 1 MB |').answer).toBe('');
  });

  it.each([
    ['Build it.', 'build'], ['**Build it**, with lines.', 'build'], ['We build it.', 'build'], ['- Build it', 'build'], ['Drop it. Ask again when more watches share their routes.', 'drop'], ['Don’t build it.', 'drop'], ['We should change the idea: a list first.', 'change'],
    ['Building this is not worth it.', undefined], ['Build nothing yet.', undefined], ['Build it, change the idea, or drop it.', undefined], ['Don’t build it yet.', undefined], ['Build it?', undefined], ['Build it if the licence allows it.', undefined], ['', undefined],
  ])('reads the decision “%s” as %s', (decision, advice) => { expect(note('Yes.', decision).advice).toBe(advice); });

  it('takes a size only when there is one', () => {
    expect(note('Yes.', 'Build it.', 'Size: **large**\n- A').size).toBe('large');
    expect(note('Yes.', 'Build it.', 'Size: small to medium\n- A')).not.toHaveProperty('size');
  });

  it('reads the same with Windows line endings, and finds the choice in a heading too', () => {
    const text = '# Can it?\n\n## What we learned\nYes. It can.\n\n| | A | **B** |\n|---|---|---|\n| Room | 2 MB | 1 MB |\n\n## Decision: build it\n\n## If we build it\nSize: small\n- Say how old\n  it is.\n';
    expect(readNote(text.replaceAll('\n', '\r\n'), PAGE)).toEqual(readNote(text, PAGE));
    expect(readNote(text, PAGE)).toMatchObject({ advice: 'build', size: 'small', covers: ['Say how old it is.'] });
  });

  const table = (...rows: string[]) => { const [head, ...rest] = rows; const t = note(`Yes.\n\n${[head, head!.replace(/[^|]+/g, '---'), ...rest].join('\n')}`); return { ways: t.ways.map((w) => w.name), rows: t.rows.map((r) => [r.label, ...r.cells.map((c) => c.part?.toFixed(2))]) }; };
  it('knows the ways from the measures, also in the first column', () => {
    expect(table('| Way | Room |', '| Pictures | 84 MB |', '| Lines | 42 MB |')).toEqual({ ways: ['Pictures', 'Lines'], rows: [['Room', '1.00', '0.50']] });
    expect(table('| Way | First open | Next open |', '| Pictures | 2 s | 1 s |', '| Lines | 4 s | 1 s |')).toEqual({ ways: ['Pictures', 'Lines'], rows: [['First open', '0.50', '1.00'], ['Next open', '1.00', '1.00']] });
    expect(table('|  | First open | Next open |', '| Pictures | 2 s | 1 s |', '| **Lines** | 4 s | 1 s |').ways).toEqual(['Pictures', 'Lines']);
  });
  it('shows no comparison when it can’t tell which side the ways are on', () => {
    expect(table('| Thing | One | Two |', '| Red | yes | no |', '| Blue | no | yes |')).toEqual({ ways: [], rows: [] });
  });
  it('draws bars only from numbers that mean one thing', () => {
    const row = (a: string, b: string) => table('|  | A | B |', `| X | ${a} | ${b} |`).rows[0]!.slice(1);
    expect(row('0,125 s', '0,250 s')).toEqual(['0.50', '1.00']);
    expect(row('1,250 ms', '2,500.0 ms')).toEqual(['0.50', '1.00']);
    expect(row('1,250 s', '2,500 s')).toEqual([undefined, undefined]);
    expect(row('0.5 s', '0,5 s')).toEqual([undefined, undefined]);
    expect(row('3-5 MB', '1-5 MB')).toEqual([undefined, undefined]);
  });
});

/** A project with a folder for a try-out, and a stand-in for Cairvio's own way to throw it away. `hold`: another program keeps the folder open. */
function throwing(hold = false) {
  const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'spike-')), 'practice'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: project, encoding: 'utf8' });
  const [topic, dir] = ['spike-x', `${project}-spike-x`];
  const page = join(project, PAGE);
  const program = join(mkdtempSync(join(tmpdir(), 'kit-')), 'kit.mjs');
  writeFileSync(program, `import { execFileSync } from 'node:child_process'; import { mkdirSync } from 'node:fs';
const t = process.argv.at(-1), dir = process.cwd() + '-' + t; execFileSync('git', ['worktree', 'remove', '--force', dir]); execFileSync('git', ['branch', '-D', t]); ${hold ? "mkdirSync(dir); mkdirSync(dir + '/open');" : ''}`);
  const open = () => { git('worktree', 'add', '-q', '-b', topic, dir); };
  const write = (answer: string, at?: Date) => { mkdirSync(join(project, 'docs/decisions'), { recursive: true }); writeFileSync(page, `# Q\n\n## What we learned\n${answer}\n\n## Decision\nBuild it.\n`); if (at) utimesSync(page, at, at); };
  return { project, git, topic, dir, page, program, open, write, drop: (was?: SpikePlace) => dropSpike(program, project, topic, was) };
}
const HOUR = 3_600_000;

describe('throwing a try-out away', () => {
  it('counts only a note that was written after its folder was made', async () => {
    const { project, topic, dir, open, write, drop } = throwing();
    write('Old.', new Date(Date.now() - HOUR));
    open();
    expect(await lookAtSpike(project, topic)).toMatchObject({ folder: true, place: { path: expect.stringContaining('spike-x') } });
    expect(await lookAtSpike(project, topic)).not.toHaveProperty('note');
    expect(await drop()).toMatch(/nothing was thrown away/);
    expect(existsSync(dir)).toBe(true);
    write('New.');
    expect((await lookAtSpike(project, topic)).note?.answer).toBe('New.');
    expect(await drop()).toBeNull();
    expect(existsSync(dir)).toBe(false);
  });

  it('isn’t fooled by an old note that git only put back', async () => {
    const { project, git, topic, dir, page, open, write, drop } = throwing();
    write('Old.');
    git('add', PAGE);
    const long = new Date(Date.now() - HOUR).toISOString();
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x', '--no-verify'], { cwd: project, env: { ...process.env, GIT_COMMITTER_DATE: long, GIT_AUTHOR_DATE: long } });
    open();
    rmSync(page);
    git('checkout', '--', PAGE);
    expect(await lookAtSpike(project, topic)).not.toHaveProperty('note');
    expect(await drop()).toMatch(/nothing was thrown away/);
    expect(existsSync(dir)).toBe(true);
  });

  it('leaves a later try-out with the same name alone', async () => {
    const { project, topic, dir, open, write, drop } = throwing();
    open(); write('One.');
    const { place } = await lookAtSpike(project, topic);
    expect(await drop(place)).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    open(); write('Two.');
    expect(await lookAtSpike(project, topic, place)).toEqual({ place, folder: false });
    expect(await drop(place)).toBeNull();
    expect(existsSync(dir)).toBe(true);
  });

  it('says so when the folder is still held open, and finishes once it isn’t', async () => {
    const { project, topic, dir, open, write, drop } = throwing(true);
    open(); write('One.');
    const { place } = await lookAtSpike(project, topic);
    expect(await drop(place)).toMatch(/stayed behind/);
    expect(await folderOf(project, topic)).toBeNull();
    expect(await lookAtSpike(project, topic, place)).toMatchObject({ folder: true, note: { answer: 'One.' } });
    rmSync(join(dir, 'open'), { recursive: true });
    expect(await drop(place)).toBeNull();
    expect(existsSync(dir)).toBe(false);
  });

  it('throws nothing away when git doesn’t answer', async () => {
    await expect(lookAtSpike(join(tmpdir(), 'no-such-project'), 'spike-x')).rejects.toThrow();
    expect(await dropSpike('x', join(tmpdir(), 'no-such-project'), 'spike-x')).toMatch(/Git didn’t answer/);
  });
});

/** A session on the practice project, with every measurement counted: a try-out asks for none of them. */
async function trying() {
  const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'spike-')), 'practice'));
  const sent: SDKUserMessage[] = [];
  const agent = practice(1);
  const measured = vi.fn(async () => null);
  const tools: Tools = {
    query: ({ prompt, options }) => agent({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
    history: async () => [], signIn: practiceSignIn, changed: () => undefined, look: readChanges, spike: lookAtSpike, notes: mkdtempSync(join(tmpdir(), 'notes-')),
    compare: async () => { await measured(); return []; }, weigh: measured,
  };
  const info: SessionInfo = { id: 's', project, title: 'Does it work?', state: 'quiet', stages: [], updated: 0, spike: { question: 'Does it work?' } };
  const s = new Session(info, tools);
  const rest = () => vi.waitFor(() => { if (s.info.state === 'working') throw Error('busy'); }, { timeout: 20_000 });
  s.say(trySomething('Does it work?'));
  await rest();
  return { s, project, sent, measured, rest, tools };
}

describe('a try-out from question to choice', () => {
  it('ends with what it taught, asks for the choice, and is never measured or offered for a yes', async () => {
    const { s, project, measured, rest } = await trying();
    expect(s.view().spike?.note).toBeUndefined();
    await s.answer(s.question!.id, ['yes']);
    await rest();
    await vi.waitFor(() => expect(s.info.spike?.folder).toBe(true));
    await s.answer(s.question!.id, ['1']);
    await rest();
    await vi.waitFor(() => expect(s.info.spike?.note).toMatchObject({ advice: 'build', size: 'medium' }));
    const v = s.view();
    expect(v.state).toBe('needs-you');
    expect(v.question).toBeNull(); // the card under the timeline asks it
    expect(v.verdict).toBeUndefined();
    expect(v.items.some((it) => it.kind === 'changes' || it.kind === 'effect' || it.kind === 'intent')).toBe(false);
    expect(measured).not.toHaveBeenCalled();
    expect((await spikesOf(project, [s.info]))[0]).toMatchObject({ session: 's', state: 'decide', question: 'Does it work?' });
    s.close();
  });

  it('is thrown away only once its note is there, and the agent hears it as the person’s words', async () => {
    const { s, project, sent, rest } = await trying();
    await s.answer(s.question!.id, ['yes']);
    await rest();
    const topic = s.topic!;
    expect(isSpike(topic)).toBe(true);
    expect(await practiceDrop(project, topic)).toMatch(/Write what/);
    await s.answer(s.question!.id, ['1']);
    await rest();
    await vi.waitFor(() => expect(s.info.spike?.note).toBeDefined());
    expect(await practiceDrop(project, topic)).toBeNull();
    expect(await folderOf(project, topic)).toBeNull();
    s.cleared();
    await vi.waitFor(() => expect(sent.at(-1)).toMatchObject({ message: { content: threwAway(topic) }, origin: { kind: 'human' } }));
    await rest();
    expect(s.info.spike).toMatchObject({ end: 'dropped', note: { page: `docs/decisions/${topic}.md` } });
    expect(s.info.spike).not.toHaveProperty('folder');
    expect(existsSync(join(project, `docs/decisions/${topic}.md`))).toBe(true);
    s.close();
  });

  it('claims no choice when the agent cleared it away after the person’s own words, and nothing at all when git fails', async () => {
    const { s, project, rest, tools } = await trying();
    await s.answer(s.question!.id, ['yes']);
    await rest();
    await s.answer(s.question!.id, ['1']);
    await rest();
    await vi.waitFor(() => expect(s.info.spike?.note?.advice).toBe('build'));
    const look = tools.spike!;
    const looked = vi.fn(async () => { throw Error('git'); });
    tools.spike = looked;
    s.say('Hm.');
    await rest();
    await vi.waitFor(() => expect(looked).toHaveBeenCalled());
    expect(s.info.spike).not.toHaveProperty('end');
    tools.spike = look;
    await practiceDrop(project, s.topic!);
    s.say('No, drop it.');
    await rest();
    await vi.waitFor(() => expect(s.info.spike?.end).toBe('gone'));
    expect((await spikesOf(project, [s.info]))[0]!.state).toBe('known');
    s.close();
  });

  it('starts over for a second question in the same chat', async () => {
    const { s, project, rest } = await trying();
    await s.answer(s.question!.id, ['yes']);
    await rest();
    await s.answer(s.question!.id, ['1']);
    await rest();
    await vi.waitFor(() => expect(s.info.spike?.note).toBeDefined());
    await practiceDrop(project, s.topic!);
    s.cleared();
    await rest();
    expect(s.info.spike).toMatchObject({ end: 'dropped', question: 'Does it work?' });
    await new Promise((r) => setTimeout(r, 20));
    s.say('/spike Is it quick?');
    await rest();
    await s.answer(s.question!.id, ['yes']);
    await rest();
    await vi.waitFor(() => expect(s.info.spike).toMatchObject({ question: 'Is it quick?', folder: true }));
    expect(s.info.spike).not.toHaveProperty('end');
    expect(s.info.spike).not.toHaveProperty('note'); // the first one's note is still in the project
    s.close();
  });

  it('that gets built keeps its code until the person clears it', async () => {
    const { s, project, sent, rest } = await trying();
    await s.answer(s.question!.id, ['yes']);
    await rest();
    await s.answer(s.question!.id, ['1']);
    await rest();
    await vi.waitFor(() => expect(s.info.spike?.note).toBeDefined());
    s.builds('next');
    expect(s.info).toMatchObject({ state: 'quiet', spike: { end: 'built', into: 'next', folder: true } });
    const next: SessionInfo = { id: 'next', project, title: 'Build', state: 'working', stages: ['plan'], updated: 1 };
    const state = async (stages: SessionInfo['stages']) => (await spikesOf(project, [s.info, { ...next, stages }]))[0]!.state;
    expect([await state(['plan']), await state(['plan', 'commit'])]).toEqual(['building', 'built']);
    const before = sent.length;
    s.cleared();
    expect(sent).toHaveLength(before);
    expect(s.info.spike).toMatchObject({ end: 'built' });
    s.close();
  });
});

it('finds ideas that were tried before the window was there', async () => {
  const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'spike-')), 'practice'));
  writeFileSync(join(project, 'docs/decisions/spike-plain.md'), '# A plain one\n');
  expect(await spikesOf(project, [])).toEqual(expect.arrayContaining([
    expect.objectContaining({ topic: 'spike-watch-routes', state: 'drop', page: 'docs/decisions/spike-watch-routes.md' }), expect.objectContaining({ question: 'A plain one', state: 'known' }),
  ]));
});
