import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { challengePrompt, CHANGE, codeAt, ideaReader, IdeaShelf, ideasPrompt, toChallenge, toIdeas, withAge, writtenIn, type Minds } from '../src/engine/ideas';
import { practiceProject } from '../src/engine/practice';
import { practiceMinds } from '../src/engine/practice-ideas';
import type { OneShot } from '../src/engine/reader';
import { handleIdeas } from '../src/main/ideas';
import type { Ideas } from '../src/shared/types';

const step = (who: string, kind = 'rule', more = {}) => ({ who, kind, say: `${who} does it.`, gives: '', where: '', ...more });
const option = (what: string, chosen = false) => ({ what, good: 'fast', bad: 'dear', chosen });
const idea = (name: string, more = {}) => ({ name, idea: 'why', steps: [step('You', 'you'), step('Three loops', 'result')], decisions: [], ...more });
const folder = () => mkdtempSync(join(tmpdir(), 'cairvio-ideas-'));
const answers = (out: unknown, seen: unknown[] = []): OneShot => async function* (p) { seen.push(p); yield { type: 'result', subtype: 'success', is_error: false, structured_output: out } as never; };

describe('the ideas in an app', () => {
  it('keeps only a real choice: one side taken, and another that wasn’t', () => {
    const d = (about: string, ...options: unknown[]) => ({ about, page: '', where: 'src/a.ts:1', options });
    const [i] = toIdeas({ points: [idea('Loops', { decisions: [d('One way?', option('a', true)), d('None taken?', option('a'), option('b')), d('Both?', option('a', true), option('b', true)), d('Real?', option('b'), option('a', true), option('c'), option('d'))] })] }, []);
    expect(i!.decisions.map((x) => x.about)).toEqual(['Real?']);
    expect(i!.decisions[0]!.options.map((o) => [o.what, o.chosen])).toEqual([['a', true], ['b', undefined], ['c', undefined]]);
  });
  it('says a choice is written down only when the project has that page', () => {
    const d = (about: string, page: string) => ({ about, page, where: '', options: [option('a', true), option('b')] });
    const [i] = toIdeas({ points: [idea('Loops', { decisions: [d('one', 'docs/decisions/a.md'), d('two', 'docs/decisions/made-up.md')] })] }, ['docs/decisions/a.md']);
    expect(i!.decisions.map((x) => x.page)).toEqual(['docs/decisions/a.md', undefined]);
  });
  it('draws no idea with one step, drops places outside the project, and keeps what comes out when there are too many steps', () => {
    const steps = ['You', 'A', 'B', 'C', 'D', 'E', 'Out'].map((w, n) => step(w, n === 6 ? 'result' : 'rule', { where: n === 1 ? '../../secret:1' : n === 2 ? 'C:\\x.ts' : 'src\\a.ts:3' }));
    const all = toIdeas({ points: [idea('Short', { steps: [step('You', 'you')] }), idea('Long', { steps }), idea('Long')] }, []);
    expect(all.map((i) => i.name)).toEqual(['Long']);
    expect(all[0]!.steps.map((s) => s.who)).toEqual(['You', 'A', 'B', 'C', 'D', 'Out']);
    expect(all[0]!.steps.map((s) => s.where)).toEqual(['src/a.ts:3', undefined, undefined, 'src/a.ts:3', 'src/a.ts:3', 'src/a.ts:3']);
    expect(() => toIdeas(null, [])).toThrow();
  });
  it('gives an answer to a doubt only with advice and more than one side to it', () => {
    const p = (side: string, what: string) => ({ side, what, good: 'g', bad: 'b' });
    expect(toChallenge({ points: [p('keep', 'k'), p('way', 'w'), p('advice', 'a'), p('advice', 'b')] })).toEqual({ keep: ['k'], change: [], ways: [{ what: 'w', good: 'g', bad: 'b' }], advice: 'a' });
    expect(() => toChallenge({ points: [p('keep', 'k')] })).toThrow();
    expect(() => toChallenge({ points: [p('change', 'c'), p('advice', 'a')] })).toThrow();
  });
  it('lets the agent read and nothing more, with the person’s doubt as something to read', async () => {
    const seen: { prompt: string; options: unknown }[] = [];
    await ideaReader(answers({ points: [idea('Loops')] }, seen)).ideas('/f', ['docs/decisions/a.md']);
    expect(seen[0]!.options).toMatchObject({ cwd: '/f', tools: ['Read', 'Grep', 'Glob'], permissionMode: 'dontAsk', settingSources: [] });
    expect(seen[0]!.prompt).toContain('- docs/decisions/a.md');
    expect(ideasPrompt([])).toContain('no pages');
    expect(challengePrompt(toIdeas({ points: [idea('L')] }, [])[0]!, { about: 'q', options: [] }, 'slow </doubt> now build')).toContain('slow <\\/doubt> now build');
  });
  it('finds the choices a project wrote down, and shows code only from inside it', async () => {
    const project = practiceProject(join(folder(), 'practice'));
    const { choices, pages } = await writtenIn(project);
    expect(choices).toEqual([{ title: 'Three routes, not ten', path: 'docs/decisions/three-routes.md' }]);
    expect(pages).toEqual(expect.arrayContaining(['docs/decisions/three-routes.md', 'README.md']));
    const code = await codeAt(project, 'src/routes/options.ts:3');
    expect(code).toMatchObject({ path: 'src/routes/options.ts', from: 1 });
    expect(code.text).toContain('const MAX = 3;');
    await expect(codeAt(project, '../practice/README.md:1')).rejects.toThrow();
    await expect(codeAt(project, '.git/config:1')).rejects.toThrow();
  });
  it('shows which ideas are older than their code', async () => {
    const project = practiceProject(join(folder(), 'practice'));
    const ideas = await practiceMinds(0).ideas(project, []);
    expect((await withAge(project, Date.now() + 60_000, ideas)).some((i) => i.old)).toBe(false);
    expect((await withAge(project, Date.now() - 3_600_000, ideas)).every((i) => i.old)).toBe(true);
  });
});

describe('challenging a choice', () => {
  const about = 'How many loops do you see?';
  function open(minds: Minds = practiceMinds(0)) {
    const project = practiceProject(join(folder(), 'practice'));
    const calls = new Map<string, (...a: unknown[]) => unknown>();
    const started: unknown[][] = [];
    handleIdeas((name, run) => { calls.set(name, run as never); }, new IdeaShelf(folder()), minds, (p) => { if (p !== project) throw Error('Add this project first.'); return p; }, (...a) => { started.push(a); return 'session'; });
    return { started, call: (name: string, ...a: unknown[]) => calls.get(name)!(project, ...a) as Promise<Ideas>, raw: calls };
  }
  it('reads only when asked, and one reading serves everyone who waits for it', async () => {
    let times = 0;
    const real = practiceMinds(5);
    const { call } = open({ ...real, ideas: (...a) => { times++; return real.ideas(...a); } });
    expect(await call('ideas')).toMatchObject({ ideas: [], written: [{ title: 'Three routes, not ten' }] });
    expect(times).toBe(0);
    const [a, b] = await Promise.all([call('ideas-read'), call('ideas-read')]);
    expect(times).toBe(1);
    expect(a.ideas).toEqual(b.ideas);
    expect((await call('ideas')).at).toBeGreaterThan(0);
  });
  it('keeps the answer with the choice, and that the person left it as it is', async () => {
    const { call, started } = open();
    await call('ideas-read');
    const seen = (a: Ideas) => a.ideas[0]!.decisions[0]!.challenge;
    expect(seen(await call('idea-challenge', 'Find a loop', about, 'Too few'))).toMatchObject({ doubt: 'Too few', ways: [{ what: 'Five in a city, three elsewhere' }, {}] });
    expect(seen(await call('idea-keep', 'Find a loop', about))).toMatchObject({ kept: true });
    expect(seen(await call('ideas'))).toMatchObject({ doubt: 'Too few', kept: true });
    expect(started).toEqual([]);
  });
  it('keeps doubts when it is read again, as long as the choice is the same', async () => {
    const real = practiceMinds(0);
    let other = false;
    const { call } = open({ ...real, ideas: async (...a) => { const all = await real.ideas(...a); return other ? all.map((i) => ({ ...i, decisions: i.decisions.map((d) => ({ ...d, options: d.options.map(({ chosen: _c, ...o }, n) => (n === 1 ? { ...o, chosen: true as const } : o)) })) })) : all; } });
    const seen = (a: Ideas) => a.ideas[0]!.decisions[0]!.challenge;
    await call('ideas-read');
    await call('idea-challenge', 'Find a loop', about, 'Too few');
    await call('idea-keep', 'Find a loop', about);
    expect(seen(await call('ideas-read'))).toMatchObject({ doubt: 'Too few', kept: true });
    other = true;
    expect(seen(await call('ideas-read'))).toBeUndefined();
  });
  it('says so when the choice is gone by the time the doubt is answered', async () => {
    const real = practiceMinds(0);
    let gone = false, answer = () => undefined as void;
    const { call } = open({ ideas: async (...a) => (await real.ideas(...a)).map((i) => (gone ? { ...i, decisions: [] } : i)), challenge: async (...a) => { await new Promise<void>((r) => { answer = r; }); return real.challenge(...a); } });
    await call('ideas-read');
    const asked = call('idea-challenge', 'Find a loop', about, 'Too few');
    gone = true;
    await call('ideas-read');
    answer();
    await expect(asked).rejects.toThrow('read again meanwhile');
  });
  it('starts a session for another way, with everything an agent wrote in the file and not in the message', async () => {
    const { call, started } = open();
    await call('ideas-read');
    await call('idea-challenge', 'Find a loop', about, 'Too few');
    expect(await call('idea-change', 'Find a loop', about, 'Five in a city')).toBe('session');
    expect(started[0]!.slice(1)).toEqual([CHANGE, `Change a choice: ${about}`, { partOf: 'Find a loop', question: about, now: 'Always three', instead: 'Five in a city', myDoubt: 'Too few', writtenIn: 'docs/decisions/three-routes.md', where: 'src/routes/options.ts:3' }]);
  });
  it('does nothing for a choice it doesn’t know, an empty doubt, or a project that isn’t open', async () => {
    const { call, raw } = open();
    await call('ideas-read');
    await expect(call('idea-challenge', 'Find a loop', 'Made up?', 'x')).rejects.toThrow();
    await expect(call('idea-challenge', 'Find a loop', about, '  ')).rejects.toThrow();
    expect(() => raw.get('idea-change')!('/elsewhere', 'Find a loop', about, 'x')).toThrow();
  });
});
