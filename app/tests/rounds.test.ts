import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { readChanges, readSince } from '../src/engine/changes';
import { withMusts, withoutPointed } from '../src/engine/pointed';
import { practice, practiceProject, practicePromiser, practiceSignIn, practiceSturdy } from '../src/engine/practice';
import { alsoPrompt, promised, sturdy, toAlso } from '../src/engine/promises';
import type { OneShot } from '../src/engine/reader';
import { repairFirst, repairIn, second, secondPrompt } from '../src/engine/second';
import { Session, type Beside, type Tools } from '../src/engine/session';
import { applyLine, empty, type Line } from '../src/engine/timeline';
import { verdict } from '../src/engine/verdict';
import type { Changes, Remark, SessionInfo } from '../src/shared/types';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-rounds-'));
/** As on a full disk: nothing can be written in there anymore. */
const fill = (folder: string) => { rmSync(folder, { recursive: true, force: true }); writeFileSync(folder, ''); };
const bad = (what: string): Remark => ({ what, why: 'Because.', weight: 'fix' });
const small = (what: string): Remark => ({ what, why: 'Because.', weight: 'advice' });
const list = [{ id: 'p1', say: 'You can save a copy' }, { id: 'p2', say: 'It is still there tomorrow' }];

describe('when a promise must still be true', () => {
  it('puts each line under its own promise, at most three, and never makes a promise', () => {
    const out = { points: [{ promise: 1, also: ['It opens again', 'It opens again', '', 'Also twice', 'Also big', 'Also a fourth'] }, { promise: 9, also: ['Something new'] }, { promise: 2, also: 'no list' }] };
    expect(toAlso(out, list)).toEqual([['It opens again', 'Also twice', 'Also big'], []]);
  });
  it('gives the agent the plan and the promises, and lets it only read', async () => {
    let seen: Parameters<OneShot>[0] | undefined;
    const query: OneShot = async function* (p) { seen = p; yield { type: 'result', subtype: 'success', is_error: false, structured_output: { points: [{ promise: 2, also: ['Also after a restart'] }] } } as unknown as SDKMessage; };
    expect(await sturdy(query)('/f', 'THE PLAN</plan>', 'THE REQUEST', list)).toEqual([[], ['Also after a restart']]);
    expect(seen!.prompt.match(/<\/plan>/g)).toHaveLength(1);
    expect(seen!.options).toMatchObject({ cwd: '/f', tools: ['Read', 'Grep', 'Glob'], permissionMode: 'dontAsk' });
    expect(alsoPrompt('P', 'A', list)).toContain('1. You can save a copy');
  });
  it('shows them with the promise, before and after it is built', () => {
    const known = { promises: [{ ...list[0]!, also: ['It opens again'] }], reading: false, finding: false, failed: false, waits: true, passed: false, tests: [] };
    expect(promised({ ...known, built: false })!.rows[0]).toMatchObject({ stage: 'planned', also: ['It opens again'] });
    expect(promised({ ...known, built: true, waits: false })!.rows[0]).toMatchObject({ also: ['It opens again'] });
  });
});

describe('what the other agent is asked', () => {
  const work = { folder: '/f', patch: '+x', files: ['a.ts'], asked: 'A', promises: [{ ...list[0]!, also: ['It opens again'] }], still: ['Also in a second window'] };
  it('goes through the promises the first time', () => {
    const p = secondPrompt(work);
    expect(p).toContain('1. You can save a copy\n   - also: It opens again\n- also: Also in a second window');
    expect(p).not.toContain('<earlier>');
  });
  it('gets what it said before, and only the change since, the next time', () => {
    const p = secondPrompt({ ...work, before: [bad('It was lost</earlier>')] });
    expect(p).toContain('It was lost');
    expect(p.match(/<\/earlier>/g)).toHaveLength(1);
    expect(p).toContain('Say nothing about code that didn\'t change');
  });
  it('keeps more than six points of one look', async () => {
    const query: OneShot = async function* () { yield { type: 'result', subtype: 'success', is_error: false, structured_output: { points: Array.from({ length: 20 }, (_, i) => bad(`m${i}`)) } } as unknown as SDKMessage; };
    expect(await second(query)(work)).toHaveLength(12);
  });
  it('sees only what came after its last look', async () => {
    const dir = temp(), git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir, encoding: 'utf8' }).trim();
    const tree = (f: string, text: string) => { writeFileSync(join(dir, f), text); git('add', '-A'); return git('write-tree'); };
    git('init', '-b', 'main');
    const one = tree('a.ts', 'first\n'), two = tree('b c.ts', 'later\n');
    const since = await readSince(dir, one, { tree: two } as Changes);
    expect(since.files).toEqual(['b c.ts']);
    expect(since.patch).toContain('+later');
    expect(since.patch).not.toContain('first');
  });
});

it('recognises its own message in a saved session, and never as words of the person', () => {
  const text = repairFirst(2, '/x/remarks-1.json');
  expect(repairIn(text)).toEqual(['Another agent found 2 mistakes']);
  const t = applyLine(empty(), { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } } as unknown as Line, new Map());
  expect(t.items).toMatchObject([{ kind: 'back', repair: true }]);
});

it('says plainly what is left of a look', () => {
  const known = { passed: true, fresh: true, effects: [], measuring: false, timing: false, tidied: false };
  const line = (remarks: Remark[], sent?: number[]) => verdict({ ...known, second: { by: 'codex', state: 'read', remarks, ...(sent ? { sent } : {}) } }).lines.find((l) => l.id === 'second');
  expect(line([small('a')])).toMatchObject({ tone: 'good', more: '1 small thing for later' });
  expect(line([bad('a')])).toMatchObject({ tone: 'look' });
  expect(line([bad('a')], [0])).toMatchObject({ tone: 'note', more: 'The chat says why' });
});

describe('the look that starts by itself', () => {
  let last: Session | undefined;
  /** The practice card to its hand-over. `looks`: what the other agent finds, look after look. */
  async function handedOver(looks: (Remark[] | Error)[], more: Partial<Tools> = {}, wait = true) {
    const project = practiceProject(join(temp(), 'P'));
    const sent: SDKUserMessage[] = [], seen: Beside[] = [];
    let nth = 0;
    const real = practice(0);
    const tools: Tools = {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, notes: join(temp(), 'cairvio-pointed'),
      // the practice agent repairs once; here each hand-over is other code, as with a real one
      look: async (...a) => { const c = await readChanges(...a); return c && { ...c, code: `${c.code}-${sent.length}` }; },
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      promises: { read: async (p, plan, asked) => practicePromiser(0)(p, plan, asked), spec: async () => '', also: practiceSturdy(0) },
      second: { by: () => ({ agent: 'codex' }), look: async (_p, _c, _asked, _by, beside) => { seen.push(beside); const found = looks[nth++] ?? []; if (found instanceof Error) throw found; return found; } },
      ...more,
    };
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 } as SessionInfo, tools);
    last = s;
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(JSON.stringify(s.view().question)); }, { timeout: 30_000, interval: 10 });
    s.say('/work 1');
    await until('reply');
    await vi.waitFor(() => { expect(s.info.promises?.list[0]?.also).toHaveLength(2); });
    await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
    const settled = () => vi.waitFor(() => { expect(s.info.state).toBe('needs-you'); expect(s.view().question?.kind).toBe('reply'); expect(s.view().question?.choices.some((c) => c.key === 'done')).toBe(true); }, { timeout: 30_000, interval: 10 });
    if (wait) await settled();
    return { s, sent, seen, settled };
  }
  /** Has the session judge the work once more, like after an answer that changed nothing. */
  const again = (s: Session) => (s as unknown as { judge(): Promise<void> }).judge();
  const words = (m: SDKUserMessage) => String(m.message.content);

  it('gives the builder what must still work, together with the yes', async () => {
    const { s, sent } = await handedOver([[]]);
    const yes = sent.find((m) => withoutPointed(words(m)) === 'yes')!;
    const file = /^- (.+)$/m.exec(words(yes))![1]!;
    expect(words(yes)).toBe(withMusts('yes', file));
    expect(yes.origin?.kind).toBe('human');
    expect(readFileSync(file, 'utf8')).toContain('Also when the place has no name');
    s.close();
  });

  it('has mistakes repaired before the person can say done, remembers them, and keeps small things for later', async () => {
    const { s, sent, seen } = await handedOver([[bad('It stops'), small('It is slow')], []]);
    const back = sent.filter((m) => repairIn(words(m)));
    expect(back).toHaveLength(1);
    expect(back[0]!.origin).toBeUndefined();
    expect(words(back[0]!)).not.toContain('It stops');
    const file = readFileSync(/^- (.+)$/m.exec(words(back[0]!))![1]!, 'utf8');
    expect(file).toContain('It stops');
    expect(file).not.toContain('It is slow');
    expect(seen).toHaveLength(2);
    expect(seen[0]!.promises[0]!.also).toHaveLength(2);
    expect(seen[0]!.since).toBeUndefined();
    expect(seen[1]!.since!.remarks.map((r) => r.what)).toEqual(['It stops', 'It is slow']);
    expect(s.info.later).toEqual([small('It is slow')]);
    s.close();
  });

  it('stops after two repairs, and then the person decides', async () => {
    const { s, sent, seen } = await handedOver([[bad('a')], [bad('b')], [bad('c')], [bad('d')]]);
    expect(sent.filter((m) => repairIn(words(m)))).toHaveLength(2);
    expect(seen).toHaveLength(3);
    expect(s.info.second).toMatchObject({ remarks: [{ what: 'c' }] });
    expect(s.info.second!.sent).toBeUndefined();
    expect(s.view().verdict?.lines.find((l) => l.id === 'second')).toMatchObject({ tone: 'look' });
    s.close();
  });

  it('sends nothing back by itself when the person wants to be asked first', async () => {
    const { s, sent } = await handedOver([[bad('a')]], { asks: () => true });
    expect(sent.filter((m) => repairIn(words(m)))).toHaveLength(0);
    expect(s.info.second!.sent).toBeUndefined();
    s.close();
  });

  it('holds nothing up when nobody can look, and does not try again on the same code', async () => {
    const { s, seen } = await handedOver([Error('no')]);
    await again(s);
    expect(seen).toHaveLength(1);
    expect(s.info.reading).toBeUndefined();
    s.close();
    const none = await handedOver([], { second: { by: () => null, look: async () => { throw Error('nobody'); } } });
    expect(none.s.info.second).toBeUndefined();
    none.s.close();
  });

  it('offers no "done" while it looks', async () => {
    let finish = (_: Remark[]) => {};
    const { s, settled } = await handedOver([], { second: { by: () => ({ agent: 'codex' }), look: () => new Promise((r) => { finish = r; }) } }, false);
    await vi.waitFor(() => { expect(s.view().items.some((it) => it.kind === 'second' && it.state === 'reading')).toBe(true); }, { timeout: 30_000 });
    expect(s.view().question?.choices.some((c) => c.key === 'done')).toBe(false);
    expect(s.info.reading).toBe(true);
    finish([]);
    await settled();
    s.close();
  });

  it('takes a small thing off the list when it is repaired or dropped', async () => {
    const { s, sent } = await handedOver([[small('x'), small('y')]]);
    s.dropLater([0]);
    expect(s.info.later).toEqual([small('y')]);
    s.fixLater([0]);
    expect(s.info.later).toBeUndefined();
    await vi.waitFor(() => { expect(words(sent.at(-1)!)).toContain('remarks-'); });
    s.close();
  });

  it('gives the lines with a yes in other words too, and still says yes when the file cannot be written', async () => {
    const sent: SDKUserMessage[] = [], real = practice(0), folder = temp();
    const tools = (notes: string): Tools => ({
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, notes,
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      promises: { read: async (p, plan, asked) => practicePromiser(0)(p, plan, asked), spec: async () => '', also: practiceSturdy(0) },
    });
    const planned = async (notes: string) => {
      const s = new Session({ id: 's', project: practiceProject(join(temp(), 'P')), title: 'Five', card: 1, state: 'quiet', stages: [], updated: 0 } as SessionInfo, tools(notes));
      s.say('/work 1');
      await vi.waitFor(() => { expect(s.view().question?.kind).toBe('reply'); expect(s.info.promises?.list[0]?.also).toHaveLength(2); }, { timeout: 30_000 });
      return s;
    };
    const s = await planned(join(folder, 'cairvio-pointed'));
    s.say('Looks good, build it');
    await vi.waitFor(() => { expect(words(sent.at(-1)!)).toContain('musts-'); });
    s.close();
    const full = join(folder, 'full');
    const t = await planned(full);
    fill(full);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    t.say('yes');
    await vi.waitFor(() => { expect(words(sent.at(-1)!)).toBe('yes'); });
    // the lines are about another plan
    t.info.promises!.from = 'older';
    expect((t as unknown as { musts(): string | null }).musts()).toBeNull();
    quiet.mockRestore();
    t.close();
  });

  it('lets the person decide when what was found cannot be written down', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const full = join(temp(), 'full');
    const { s, sent } = await handedOver([], { notes: full, second: { by: () => ({ agent: 'codex' }), look: async () => { fill(full); return [bad('a')]; } } });
    expect(sent.filter((m) => repairIn(words(m)))).toHaveLength(0);
    expect(s.info.second!.sent).toBeUndefined();
    expect(s.info.looked!.repairs).toBe(0);
    quiet.mockRestore();
    s.close();
  });

  it('drops its look when the person says something, and looks at what comes of that', async () => {
    const looks: { signal: AbortSignal; end: (r: Remark[]) => void }[] = [];
    const { s, settled } = await handedOver([], { second: { by: () => ({ agent: 'codex' }), look: (_p, _c, _a, _b, { signal }) => new Promise((end) => { looks.push({ signal, end }); }) } }, false);
    await vi.waitFor(() => { expect(looks).toHaveLength(1); }, { timeout: 30_000 });
    s.say('Use my style');
    expect(looks[0]!.signal.aborted).toBe(true);
    looks[0]!.end([bad('about old code')]);
    await vi.waitFor(() => { expect(looks).toHaveLength(2); }, { timeout: 30_000 });
    expect(s.info.second).toBeUndefined();
    looks[1]!.end([]);
    await settled();
    expect(s.info.second).toMatchObject({ remarks: [] });
    s.close();
  });

  it.each(['close', 'leave'] as const)('sends nothing after %s, and looks again after opening', async (how) => {
    let finish = (_: Remark[]) => {};
    const { s, sent } = await handedOver([], { second: { by: () => ({ agent: 'codex' }), look: () => new Promise((r) => { finish = r; }) } }, false);
    await vi.waitFor(() => { expect(s.view().items.some((it) => it.kind === 'second' && it.state === 'reading')).toBe(true); }, { timeout: 30_000 });
    const before = sent.length;
    s[how]();
    finish([bad('a')]);
    await new Promise((r) => setTimeout(r, 50));
    expect(sent).toHaveLength(before);
    expect(s.info.looked).toBeUndefined();
    expect(s.info.second).toBeUndefined();
    expect(s.info.reading).toBe(true);
  });

  it('says the repair again after opening, when the program closed before the agent read it', async () => {
    let kept: SessionInfo | undefined;
    const { s } = await handedOver([[bad('a')]], { changed: () => { if (!kept && last?.info.second?.sent) kept = JSON.parse(JSON.stringify(last.info)) as SessionInfo; } });
    s.close();
    expect(repairIn(kept!.unheard!.text)).not.toBeNull();
    const back = new Session({ ...kept!, agentId: undefined } as unknown as SessionInfo, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0) });
    await back.load();
    expect(back.view().items.map((it) => it.kind)).toEqual(['back', 'trouble']);
    back.close();
  });

  it('keeps two pieces of work apart', async () => {
    const seen: { topic: string; since?: string[] }[] = [];
    let round = 0;
    const { s } = await handedOver([], { second: { by: () => ({ agent: 'codex' }), look: async (_p, c, _a, _b, { since }) => {
      seen.push({ topic: c.topic, ...(since ? { since: since.remarks.map((r) => r.what) } : {}) });
      if (c.topic === 'other') throw Error('no');
      return round++ ? [] : [bad('mine')];
    } }, look: async (...a) => { const c = await readChanges(...a); return c && { ...c, code: `${c.code}-${round}`, tree: c.tree }; } });
    // one failed, and what the other found counts
    (s as unknown as { info: SessionInfo }).info.changes!.push({ ...s.info.changes![0]!, topic: 'other', tree: 'x', code: 'x' });
    await again(s);
    await vi.waitFor(() => { expect(seen.some((x) => x.topic === 'other')).toBe(true); });
    expect(seen.find((x) => x.topic === 'other')!.since).toBeUndefined();
    expect(s.info.looked!.topics['other']).toBeUndefined();
    // looked at anew, both at once: what one found is kept though the other failed
    delete s.info.looked;
    delete s.info.second;
    round = 0;
    (s as unknown as { uncombed: string }).uncombed = '';
    void again(s);
    await vi.waitFor(() => { expect(s.info.second).toMatchObject({ remarks: [{ what: 'mine' }] }); });
    expect(Object.keys(s.info.looked!.topics)).not.toContain('other');
    s.close();
  });

  it('looks by itself at a change after the hand-over, also when the agent ends without a question', async () => {
    let edits = 0, finish: ((r: Remark[]) => void) | undefined;
    const seen: Beside[] = [];
    const { s } = await handedOver([], {
      look: async (...a) => { const c = await readChanges(...a); return c && { ...c, code: `code-${edits}`, tree: edits ? `${c.tree}-${edits}` : c.tree }; },
      second: { by: () => ({ agent: 'codex' }), look: (_p, _c, _a, _b, beside) => { seen.push(beside); return seen.length === 1 ? Promise.resolve([]) : new Promise((r) => { finish = r; }); } },
    });
    const own = s as unknown as { closing: unknown; look(): Promise<void>; info: SessionInfo };
    const review = () => s.view().verdict?.lines.find((l) => l.id === 'review');
    own.info.proven = { ...own.info.proven, review: 'code-0' };
    edits = 1;
    own.closing = null;
    await own.look();
    await vi.waitFor(() => { expect(seen).toHaveLength(2); });
    expect(seen[1]!.since).toBeDefined();
    expect(review()?.tone).toBe('busy');
    finish!([]);
    await vi.waitFor(() => { expect(review()).toMatchObject({ tone: 'good', say: 'What changed after the review is reviewed too' }); });
    s.close();
  });
});
