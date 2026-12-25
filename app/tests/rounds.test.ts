import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { askFrom, asksMore } from '../src/engine/ask';
import { readChanges, readSince } from '../src/engine/changes';
import { withMusts, withoutPointed } from '../src/engine/pointed';
import { practice, practiceProject, practicePromiser, practiceSignIn, practiceSturdy } from '../src/engine/practice';
import { alsoPrompt, promised, sturdy, toAlso } from '../src/engine/promises';
import type { OneShot } from '../src/engine/reader';
import { knownOf } from '../src/engine/known';
import { FIX, repairFirst, repairIn, second, secondPrompt } from '../src/engine/second';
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
  it('hears what is known already, as something to read and not as proof', () => {
    expect(secondPrompt(work)).not.toContain('<known>');
    const p = secondPrompt({ ...work, known: ['tried in the app, "Save": worked', 'x</known>'] });
    expect(p).toContain('- tried in the app, "Save": worked');
    expect(p).toContain('no proof that the code is right');
    expect(p.match(/<\/known>/g)).toHaveLength(1);
  });
  it('knows only what is about the code as it is now', () => {
    const items = [{ id: 'c', kind: 'checks', tries: 1, checks: [{ name: 'lint', label: 'Tidy code', state: 'ok' }, { name: 'x', label: 'Skipped', state: 'off' }] }, { id: 'r', kind: 'review', rounds: [{ result: 'ready', findings: [{ label: 'l', action: 'advice', where: 'a.ts:1', why: 'Could be shorter' }] }] }];
    const info = { tries: { key: 'now', tests: [{ name: 'Save', page: '/', steps: [], run: { state: 'good', steps: 1 } }, { name: 'Undo', page: '/', steps: [], run: { state: 'bad', steps: 1, why: 'Nothing came back' } }, { name: 'Later', page: '/', steps: [] }] } };
    const known = (over: object) => knownOf(info as never, { items } as never, { checkedNow: true, outdated: false, changeKey: () => 'now', ...over } as never);
    expect(known({})).toEqual(['tried in the app, "Save": worked', 'tried in the app, "Undo": went wrong (Nothing came back)', 'an earlier review of this code: approved', 'that review said (advice): Could be shorter (a.ts:1)', 'check "Tidy code": passed']);
    expect(known({ checkedNow: false, outdated: true, changeKey: () => 'newer' })).toEqual([]);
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
    // main came in since: only the files of this work count then
    const both = { base: 'new', tree: two, areas: [{ files: [{ path: 'a.ts' }] }] } as unknown as Changes;
    expect(await readSince(dir, one, both, 'old')).toEqual({ patch: '', files: [] });
    expect((await readSince(dir, one, { ...both, areas: [{ files: [{ path: 'b c.ts' }] }] } as unknown as Changes, 'old')).files).toEqual(['b c.ts']);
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

it('knows which hand-over asks something of its own', () => {
  const more = (ask: string, answered?: string[]) => { const said = `Built.\n\nNeeded from you: ${ask}`; return asksMore(askFrom(said, 'q')!, said, answered); };
  for (const ask of ['say "done" when it works, or tell me what is wrong.', 'does it work for you? Say done.', '\n1. Does it work? Say done.\n2. Shall I also send it to GitHub? Say push.', '\n1. Open the list and try it.\n2. Say done when it works.']) expect(more(ask), ask).toBe(false);
  for (const ask of ['\n1. Does it work? Say done.\n2. Shall I keep the short names?', '\n1. Does it work? Say done.\n2. Tell me which city you want first.', 'shall I keep the short names? Say done when it works.', '\n- Which city comes first?\n- Say done when it works.']) expect(more(ask), ask).toBe(true);
  expect(more('\n1. Does it work? Say done.\n2. Shall I keep the short names?', ['Shall I keep the short names?'])).toBe(false);
  for (const ask of ['\n1. Does it work?\n2. Say done.', 'Do you see the new button? Say done.', 'Are you happy with it? Say done.', '\n1. Tell me if anything looks off.\n2. Say done.', 'Does it work when you open the list? Say done.']) expect(more(ask), ask).toBe(false);
  for (const ask of ['Which one looks better? Say done when it works.', '\n1. Say done when it works.\n2. Should it look blue or red?', '\n1. Say done when it works.\n2. Should visitors see the prices?', '\n1. Say done when it works.\n2. Shall I put the menu on the right?']) expect(more(ask), ask).toBe(true);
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
    await vi.waitFor(() => { expect(s.info.promises?.list[0]?.also).toHaveLength(2); }, { timeout: 15_000 });
    await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
    const settled = () => vi.waitFor(() => { expect(s.info.state).toBe('needs-you'); expect(s.view().question?.kind).toBe('reply'); expect(s.view().question?.choices.some((c) => c.key === 'done')).toBe(true); }, { timeout: 30_000, interval: 10 });
    if (wait) await settled();
    return { s, sent, seen, settled };
  }
  /** Has the session judge the work once more, like after an answer that changed nothing. */
  const again = (s: Session) => (s as unknown as { handover: { judge(): Promise<void> } }).handover.judge();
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
    await vi.waitFor(() => { expect(words(sent.at(-1)!)).toContain('remarks-'); }, { timeout: 15_000 });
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
    await vi.waitFor(() => { expect(words(sent.at(-1)!)).toContain('musts-'); }, { timeout: 15_000 });
    s.close();
    const full = join(folder, 'full');
    const t = await planned(full);
    fill(full);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    t.say('yes');
    await vi.waitFor(() => { expect(words(sent.at(-1)!)).toBe('yes'); }, { timeout: 15_000 });
    // the lines are about another plan
    t.info.promises!.from = 'older';
    expect((t as unknown as { vows: { musts(): string | null } }).vows.musts()).toBeNull();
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
    await vi.waitFor(() => { expect(seen.some((x) => x.topic === 'other')).toBe(true); }, { timeout: 15_000 });
    expect(seen.find((x) => x.topic === 'other')!.since).toBeUndefined();
    expect(s.info.looked!.topics['other']).toBeUndefined();
    // looked at anew, both at once: what one found is kept though the other failed
    delete s.info.looked;
    delete s.info.second;
    round = 0;
    (s as unknown as { looks: { uncombed: string } }).looks.uncombed = '';
    void again(s);
    await vi.waitFor(() => { expect(s.info.second).toMatchObject({ remarks: [{ what: 'mine' }] }); }, { timeout: 15_000 });
    expect(Object.keys(s.info.looked!.topics)).not.toContain('other');
    s.close();
  });

  it('looks by itself at a change after the hand-over, also when the agent ends without a question', async () => {
    let edits = 0, finish: ((r: Remark[]) => void) | undefined;
    const seen: Beside[] = [];
    const { s } = await handedOver([], {
      // what it finds is the code as it was when it began to look: a look from before the change can still be busy on a slow computer
      look: async (...a) => { const now = edits, c = await readChanges(...a); return c && { ...c, code: `code-${now}`, tree: now ? `${c.tree}-${now}` : c.tree }; },
      second: { by: () => ({ agent: 'codex' }), look: (_p, _c, _a, _b, beside) => { seen.push(beside); return seen.length === 1 ? Promise.resolve([]) : new Promise((r) => { finish = r; }); } },
    });
    const own = s as unknown as { closing: unknown; look(): Promise<void>; info: SessionInfo };
    const review = () => s.view().verdict?.lines.find((l) => l.id === 'review');
    own.info.proven = { ...own.info.proven, review: 'code-0' };
    edits = 1;
    own.closing = null;
    await own.look();
    await vi.waitFor(() => { expect(seen).toHaveLength(2); }, { timeout: 15_000 });
    expect(seen[1]!.since).toBeDefined();
    expect(review()?.tone).toBe('busy');
    finish!([]);
    await vi.waitFor(() => { expect(review()).toMatchObject({ tone: 'good', say: 'What changed after the review is reviewed too' }); }, { timeout: 15_000 });
    s.close();
  });

  type Inside = { info: SessionInfo; closing: unknown; lastSaid: string; look(): Promise<void>; handover: { judge(): Promise<void> }; rest(): void; ended(m: unknown): void; t: { items: SessionInfo[] } };
  const inside = (s: Session) => s as unknown as Inside;
  /** Code and tests that change when the test says so. */
  const by = (at: { code: number; tests: number }): Partial<Tools> => ({ look: async (...a) => { const c = await readChanges(...a); return c && { ...c, code: `code-${at.code}`, tree: at.code || at.tests ? `${c.tree}-${at.code}-${at.tests}` : c.tree }; } });
  const second = (s: Session) => s.view().verdict?.lines.find((l) => l.id === 'second');
  // long enough for a look that should not come
  const pause = () => new Promise((r) => setTimeout(r, 1500));

  it('starts nothing by itself after Stop, also when the agent ends that turn as if all went well', async () => {
    const at = { code: 0, tests: 0 };
    const { s, sent, seen } = await handedOver([[], [bad('late')]], by(at));
    const before = sent.length;
    // like Codex: it stops, and says nothing of an error
    (s as unknown as { run: { query: { interrupt(): Promise<void> } } }).run.query.interrupt = async () => {};
    await s.stop();
    at.code = 1;
    inside(s).ended({ type: 'result', subtype: 'success', is_error: false });
    await inside(s).look();
    await vi.waitFor(() => { expect(s.info.changes![0]!.code).toBe('code-1'); }, { timeout: 15_000 });
    await pause();
    expect(seen).toHaveLength(1);
    expect(sent).toHaveLength(before);
    expect(s.info.halted).toBe(true);
    s.say('Go on with it');
    expect(s.info.halted).toBeUndefined();
    s.close();
  });

  it('lets a question of the agent and a plan that waits go first', async () => {
    const at = { code: 0, tests: 0 };
    const { s, seen } = await handedOver([[], []], by(at));
    const own = inside(s);
    const { closing, lastSaid } = own;
    at.code = 1;
    own.lastSaid = 'I changed the list.\n\nWhich colour do you want?';
    own.closing = { kind: 'reply', id: 'q', title: 'Which colour do you want?', choices: [] };
    await own.look();
    await vi.waitFor(() => { expect(s.info.changes![0]!.code).toBe('code-1'); }, { timeout: 15_000 });
    await pause();
    expect(seen).toHaveLength(1);
    own.closing = null;
    await own.handover.judge(); await pause();
    expect(seen).toHaveLength(1);
    const three = own.lastSaid = 'Built.\n\nNeeded from you:\n1. Does it work for you? Say **done**, or tell me what is wrong.\n2. Shall I keep the short names?\n3. Which city do you want to see first?';
    own.closing = askFrom(own.lastSaid, 'three') as never;
    await own.handover.judge(); await pause();
    expect(seen).toHaveLength(1);
    expect(s.view().question).toMatchObject({ id: 'three', each: [{}, {}, {}] });
    own.closing = closing; own.lastSaid = lastSaid;
    const { items } = own.t;
    own.t = { ...own.t, items: [...items, { id: 'p', kind: 'plan', state: 'open', text: 'More' }] as never };
    await own.handover.judge(); await pause();
    expect(seen).toHaveLength(1);
    own.t = { ...own.t, items };
    await own.handover.judge();
    await vi.waitFor(() => { expect(seen).toHaveLength(2); }, { timeout: 15_000 });
    // answered, and the agent changed nothing: the hand-over stands again, and now it is looked at
    at.code = 2;
    own.lastSaid = three; own.closing = askFrom(three, 'three') as never;
    await own.look(); await pause();
    expect(seen).toHaveLength(2);
    const say = vi.spyOn(s, 'say').mockImplementation(() => {});
    await s.answer('three', ['1:yes', '2=Bruges']);
    expect(say).toHaveBeenCalledOnce();
    say.mockRestore();
    await own.handover.judge();
    await vi.waitFor(() => { expect(seen).toHaveLength(3); }, { timeout: 15_000 });
    // one of them pressed: the other still waits. Typed words answer them all, also after a restart
    at.code = 3;
    own.closing = askFrom(three, 'three') as never;
    const state = s as unknown as { answered: string[] };
    state.answered = ['Shall I keep the short names?'];
    s.info.stands = { said: three, key: 'x' };
    await own.look(); await pause();
    expect(seen).toHaveLength(3);
    state.answered = [];
    await own.handover.judge();
    await vi.waitFor(() => { expect(seen).toHaveLength(4); }, { timeout: 15_000 });
    s.close();
  });

  it('looks at a repair that is only in the tests, and says so when nobody could', async () => {
    for (const fails of [false, true]) {
      const at = { code: 0, tests: 0 };
      let looks = 0;
      const { s } = await handedOver([], { ...by(at), second: { by: () => ({ agent: 'codex' }), look: async () => { if (++looks > 1 && fails) throw Error('no'); return looks === 1 ? [bad('a')] : [bad('weaker test')]; } } }, false);
      await vi.waitFor(() => { expect(s.info.second?.sent).toEqual([0]); }, { timeout: 30_000 });
      at.tests = 1;
      await vi.waitFor(() => { expect(looks).toBeGreaterThan(1); }, { timeout: 30_000 });
      if (fails) await vi.waitFor(() => { expect(second(s)).toMatchObject({ tone: 'look', say: 'Codex found 1 mistake, and nobody looked at the repair yet' }); }, { timeout: 30_000 });
      else await vi.waitFor(() => { expect(s.info.second!.remarks[0]!.what).toBe('weaker test'); }, { timeout: 15_000 });
      s.close();
    }
  });

  it('gives the person the mistakes back when their repair was broken off', async () => {
    // the practice agent repairs within milliseconds, also while Stop is on its way, so here its change is never seen
    const nothing: Partial<Tools> = { look: async (...a) => { const c = await readChanges(...a); return c && { ...c, code: 'same', tree: 'same' }; } };
    let stopped: Promise<void> | undefined;
    const { s } = await handedOver([[bad('a')]], { ...nothing, changed: () => { if (last?.info.second?.sent && !stopped) stopped = Promise.resolve().then(() => { expect(last!.info.second!.repair).toBe('busy'); return last!.stop(); }); } }, false);
    await vi.waitFor(() => { expect(stopped).toBeDefined(); }, { timeout: 30_000 });
    await stopped;
    await vi.waitFor(() => { expect(s.info.state).not.toBe('working'); }, { timeout: 30_000 });
    await inside(s).handover.judge();
    expect(s.info.second!.sent).toBeUndefined();
    expect(s.info.second!.repair).toBeUndefined();
    expect((s.view().items.findLast((it) => it.kind === 'second') as { sent?: number[] }).sent).toBeUndefined();
    s.close();
  });

  it('says that nobody looked at a repair that did change something before Stop', async () => {
    let stopped: Promise<void> | undefined;
    const { s } = await handedOver([[bad('a')]], { ...by({ code: 0, tests: 0 }), changed: () => { if (last?.info.second?.sent && !stopped) stopped = Promise.resolve().then(() => last!.stop()); } }, false);
    await vi.waitFor(() => { expect(second(s)).toMatchObject({ tone: 'look', say: 'Codex found 1 mistake, and nobody looked at the repair yet' }); }, { timeout: 30_000 });
    expect(s.info.second!.sent).toEqual([0]);
    s.close();
  });

  it('counts work as seen only when each piece of it was', async () => {
    const { s } = await handedOver([[]]);
    const own = inside(s);
    own.info.changes!.push({ ...s.info.changes![0]!, topic: 'other', tree: 'x', code: 'x' });
    (s as unknown as { tools: Tools }).tools.second!.look = async (_p, c) => { if (c.topic === 'other') throw Error('no'); return [small('mine')]; };
    delete own.info.looked;
    await own.handover.judge();
    await vi.waitFor(() => { expect(s.info.looked?.code).toBe(''); }, { timeout: 15_000 });
    s.close();
  });

  it('keeps the small things on the list when they could not be written down', async () => {
    const notes = join(temp(), 'n');
    const { s } = await handedOver([[small('a')]], { notes });
    fill(notes);
    expect(() => s.fixLater([0])).toThrow();
    expect(s.info.later).toHaveLength(1);
    s.close();
  });

  it('puts the repair back once after opening, with the words the person said behind it', async () => {
    const text = `${repairFirst(1, '/x/r.json')}\n\nMake it blue`;
    const line = (words: string) => ({ type: 'user', message: { role: 'user', content: words }, parent_tool_use_id: null, uuid: words.slice(0, 5), session_id: 'a' }) as unknown as SDKMessage;
    const kinds = async (history: SDKMessage[]) => {
      const s = new Session({ id: 's', project: temp(), title: 'T', agentId: 'a', state: 'quiet', stages: [], updated: 0, unheard: { text, why: { kind: 'stopped' } } } as unknown as SessionInfo, { history: async () => history as never, signIn: practiceSignIn, changed: () => {}, query: practice(0) });
      await s.load();
      const out = s.view().items.map((it) => (it.kind === 'you' ? it.text : it.kind));
      s.close();
      return out;
    };
    expect(await kinds([line('Hello')])).toEqual(['Hello', 'back', 'Make it blue', 'trouble']);
    expect(await kinds([line('Hello'), line(repairFirst(1, '/x/r.json'))])).toEqual(['Hello', 'back', 'Make it blue', 'trouble']);
    expect(await kinds([line('Hello'), line(repairFirst(1, '/x/r.json')), line('Make it blue')])).toEqual(['Hello', 'back', 'Make it blue', 'trouble']);
  });

  it('starts no reading, test or engine after Stop, until something new is said', async () => {
    const at = { code: 0, tests: 0 }, ran: string[] = [];
    const did = (name: string) => async () => { ran.push(name); return [] as never; };
    const { s, sent } = await handedOver([[], []], { ...by(at), compare: did('compare'), facts: did('facts'), tries: did('tries'), examples: did('examples'), guard: did('guard') } as unknown as Partial<Tools>);
    (s as unknown as { run: { query: { interrupt(): Promise<void> } } }).run.query.interrupt = async () => {};
    await s.stop();
    ran.length = 0;
    const before = sent.length;
    at.code = 1;
    s.info.legs = [{ session: 'engine', name: 'Engine', state: 'busy' }] as never;
    inside(s).ended({ type: 'result', subtype: 'success', is_error: false });
    s.legCame('engine', 'v2');
    await inside(s).look();
    await vi.waitFor(() => { expect(s.info.changes![0]!.code).toBe('code-1'); }, { timeout: 15_000 });
    await pause();
    expect(ran).toEqual([]);
    expect(sent).toHaveLength(before);
    expect(s.info).toMatchObject({ halted: true, legs: [{ state: 'ready' }] });
    expect(s.info.reading).toBeUndefined();
    // the same work without the Stop is read, so the test would notice
    delete s.info.halted;
    await inside(s).handover.judge();
    await vi.waitFor(() => { expect(ran).toContain('compare'); }, { timeout: 15_000 });
    s.close();
  });

  it('stays stopped after the answer to words from before the Stop', async () => {
    const { s, sent } = await handedOver([[]]);
    const own = s as unknown as { afterStop: { items: string[]; words: string[]; text: string; calm: boolean }[] | null; run: { query: { interrupt(): Promise<void> } } };
    own.run.query.interrupt = async () => {};
    await s.stop();
    const before = sent.length;
    own.afterStop = [{ items: [], words: ['Make it blue'], text: 'Make it blue', calm: false }];
    inside(s).ended({ type: 'result', subtype: 'success', is_error: false });
    await vi.waitFor(() => { expect(sent).toHaveLength(before + 1); }, { timeout: 15_000 });
    expect(words(sent.at(-1)!)).toContain('Make it blue');
    expect(s.info.halted).toBe(true);
    // a picture of the app would start the agent again
    const after = vi.fn(async () => null);
    Object.assign(s as unknown as object, { stirred: true });
    (s as unknown as { tools: { see?: unknown } }).tools.see = { after, before: () => {} };
    inside(s).ended({ type: 'result', subtype: 'success', is_error: false });
    await pause();
    expect(after).not.toHaveBeenCalled();
    expect(s.info.halted).toBe(true);
    // a no changes nothing about it, and an answer lets it go on
    const { finish } = s as unknown as { finish: (p: unknown, r: { behavior: string }) => void }, answer = (behavior: string) => finish.call(s, { settle: () => {} }, { behavior });
    answer('deny');
    expect(s.info.halted).toBe(true);
    answer('allow');
    expect(s.info.halted).toBeUndefined();
    s.close();
  });

  it('never calls work reviewed when a piece of it was not, and looks at the rest when asked', async () => {
    const { s } = await handedOver([[]]);
    const own = inside(s);
    let works = false;
    const looked: string[] = [];
    own.info.changes!.push({ ...s.info.changes![0]!, topic: 'other', tree: 'x', code: 'x' });
    own.info.proven = { ...own.info.proven, review: 'older' };
    (s as unknown as { tools: Tools }).tools.second!.look = async (_p, c) => { looked.push(c.topic); if (c.topic === 'other' && !works) throw Error('no'); return [small(c.topic)]; };
    delete own.info.looked;
    delete own.info.second;
    await own.handover.judge();
    const line = (id: string) => s.view().verdict?.lines.find((l) => l.id === id);
    await vi.waitFor(() => { expect(line('second')).toMatchObject({ tone: 'look', say: 'Codex couldn’t look at all of it' }); }, { timeout: 15_000 });
    expect(line('review')).toMatchObject({ tone: 'look', say: 'It changed after the review' });
    expect(s.view().other).toEqual({ agent: 'codex' });
    await s.secondLook();
    expect(line('second')?.tone).toBe('look');
    works = true;
    looked.length = 0;
    await s.secondLook();
    expect(looked).toEqual(['other']);
    expect(s.info.second!.remarks).toHaveLength(2);
    expect([line('second')?.tone, line('review')?.tone]).toEqual(['good', 'good']);
    expect(s.view().other).toBeUndefined();
    s.close();
  });

  it.each([['Go on', FIX, 'busy'], ['other words', 'Make it blue', 'cut']])('after a limit, %s leaves the repair the person asked for as it should be', async (_name, text, repair) => {
    const { s } = await handedOver([[bad('a')], [bad('a')], [bad('a')]]);
    const own = s as unknown as { send(text: string, person: boolean): void; info: SessionInfo };
    own.info.second = { ...own.info.second!, sent: [0], repair: 'busy' };
    own.send(text, true);
    expect(own.info.second.repair).toBe(repair);
    s.close();
  });
});
