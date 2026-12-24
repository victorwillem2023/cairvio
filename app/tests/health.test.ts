import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
import { askFrom, asksPlan } from '../src/engine/ask';
import { advise, askHealth, readDrift, readHeed, readSpots, worse, rebuildCard, rebuildOf } from '../src/engine/health';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { readChecks } from '../src/engine/report';
import { Session, type Tools } from '../src/engine/session';
import { around, effectOf, wholeOf } from '../src/engine/shape';
import { applyLine, empty } from '../src/engine/timeline';
import type { Changes, SessionInfo } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd, encoding: 'utf8' }).trim();

/** What Cairvio 6.2.6 printed on a real project. */
const HOTSPOTS = `folders over 25 files              5: Phone deck screens (src/web/deck) 47
what the code says to work on, best first:
1. The app's actions (src/web/controller.ts) changed in 98 commits in 90 days, 265 lines: split it along what changes together
   why: refactor where you work: a file you change often costs you on every change
2. Plain names list (workflow/names.json) came back in 4 repairs (#942+#281, #1005, #959, #811) right after a feature changed it, and changed in 13 of the last 50 ships
   why: reshape once instead of patching again: a part that keeps coming back had its shape chosen wrong
3. changed often with no test: Map start-up (src/web/main/map.ts) (8), The start screen (src/web/main/start.ts) (5): pin what each does with tests
   why: a test before the change: code you change often with no test is a guess every time
4. Polite web calls (src/providers/http.ts) changed in 9 commits in 90 days, 244 lines: split it along what changes together
   why: refactor where you work: a file you change often costs you on every change
5. 7 import circles, the first: src/core/read-square.ts <-> src/core/squares.ts
   why: parts that import each other cannot change alone: untangle the circle
6. 9 fixes in Route quality and bikes in 7 days (#1, #2): stop patching it and look at how its flow is built first
   why: step back: a run of fixes in one place means its shape is wrong, not its details`;
const PROPOSALS = '001 approved  Plug-in core\n002 approved  A module api\n';
const quiet = { health: '', fit: '4 modules; 1 change to the map approved in 90 days\n0 proposals waiting for the owner\nthe map still fits', proposals: PROPOSALS, drift: 'style drift: the change keeps to the style' };

describe('what Cairvio measures', () => {
  it('reads the places that stand out, and leaves lists alone: they have no design to outgrow', () => {
    expect(readSpots(HOTSPOTS).map((s) => [s.part, s.kind, s.weight])).toEqual([
      ['src/web/controller.ts', 'busy', 98], ['src/providers/http.ts', 'busy', 9], ['Route quality and bikes', 'again', 9],
    ]);
    expect(readSpots(HOTSPOTS)[0]!.facts).toEqual(['Changed 98 times in 90 days', '265 lines long']);
    expect(readSpots('nothing stands out: no file is both changed often and too big')).toEqual([]);
  });

  it('recommends a review for what is really busy or keeps breaking, and nothing when all is well', () => {
    expect(advise(quiet)).toEqual([]);
    expect(advise({ ...quiet, health: HOTSPOTS }).map((a) => a.id)).toEqual(['src/web/controller.ts', 'Route quality and bikes']);
  });

  it('says when the map is lost, waits for an answer, or keeps being bent', () => {
    const lost = advise({ ...quiet, fit: 'no module map yet: /arch design draws the first one with the owner', drift: 'style drift: no tokens file (src/web/styles.css) yet, so nothing to hold the change to' });
    expect(lost).toMatchObject([{ kind: 'lost', do: 'find-map', facts: ['You approved 2 changes to it', 'New code isn’t checked against it', 'It can’t find your style either'] }]);
    // a project that never had a map did not lose one
    expect(advise({ ...quiet, proposals: 'no proposals yet (docs/architecture/proposals)', fit: 'no module map yet: /arch design' })).toEqual([]);
    const bent = advise({ ...quiet, proposals: `${PROPOSALS}007 waiting   Sources may use the map\n`, fit: '18 modules; 5 changes to the map approved in 90 days (sources 3)\n1 proposal waiting for the owner: 7\n330 imports in the code still depart from the map (the baseline\'s modules), to go card by card\nthe map keeps being bent, most on sources: time for a re-architecture round (/arch design, starting from this map)' });
    expect(bent).toMatchObject([{ do: 'decide', proposal: 7 }, { do: 'review-map', facts: ['The map changed 5 times in 90 days', 'Most around sources', '330 links don’t follow it'] }]);
  });

  it('advises a shape once an app without one is big enough, and never beside one that was approved or waits', () => {
    const none = { ...quiet, proposals: 'no proposals yet', fit: 'no module map yet: /arch design' };
    expect(advise({ ...none, files: 29 })).toEqual([]);
    expect(advise({ ...none, files: 30 })).toMatchObject([{ do: 'first-map', kind: 'grown', weight: 30, facts: ['30 files of code', 'No agreed shape yet'] }]);
    expect(advise({ ...none, files: 90, proposals: '001 waiting   The first map\n' }).map((a) => a.do)).toEqual(['decide']);
    expect(advise({ ...none, files: 90, proposals: '001 approved  The first map\n' }).map((a) => a.do)).toEqual(['find-map']);
    expect(advise({ ...quiet, files: 90 })).toEqual([]);
  });

  it('says what leaving a part costs and what building it again takes, only for one that keeps breaking', () => {
    const a = { id: 'src/walls.ts', do: 'review-part' as const, kind: 'again' as const, weight: 5, facts: ['5 fixes in 90 days', 'One long function'] };
    const r = rebuildOf(a, 640, 1);
    expect(r).toEqual({ leave: 'If it goes on like this, about 5 more repairs in the next 90 days', takes: 'A large card: 640 lines, used by 1 other part' });
    expect(rebuildOf({ ...a, facts: ['Came back in 3 repairs'] }, 90, 0)!.leave).toContain('keeps coming back');
    expect([rebuildOf({ ...a, weight: 2 }, 640, 1), rebuildOf({ ...a, kind: 'busy' }, 640, 1), rebuildOf({ ...a, facts: ['Came back in 5 repairs'] }, 0, 1)]).toEqual([null, null, null]);
    // fixes are counted for an area, which has no size
    expect(rebuildOf(a, 0, 0)!.takes).toContain('Not measured yet');
    expect(rebuildOf({ ...a, facts: ['Got in the way of 3 earlier cards'] }, 90, 1)!.leave).toContain('in the way of new work');
    const card = rebuildCard('Wall finder', { ...a, rebuild: r! });
    expect(card.title).toBe('Rebuild Wall finder, and keep what it does the same');
    expect(card.body).toContain('Why: 5 fixes in 90 days. One long function.');
  });

  it('stays quiet about what was set aside until it is clearly worse', () => {
    const then = { kind: 'busy', weight: 40 };
    expect(worse({ kind: 'busy', weight: 55 }, then)).toBe(false);
    expect(worse({ kind: 'busy', weight: 60 }, then)).toBe(true);
    expect(worse({ kind: 'again', weight: 2 }, then)).toBe(true);
    expect(worse({ kind: 'again', weight: 2 }, { kind: 'again', weight: 1 })).toBe(false);
    expect(worse({ kind: 'busy', weight: 1 }, undefined)).toBe(true);
  });

  it('asks again about a waiting proposal after a day', () => {
    const waiting = { kind: 'waiting', weight: 1 }, hour = 60 * 60_000;
    expect(worse(waiting, { ...waiting, at: 0 }, 23 * hour)).toBe(false);
    expect(worse(waiting, { ...waiting, at: 0 }, 24 * hour)).toBe(true);
    expect(worse({ kind: 'busy', weight: 40 }, { kind: 'busy', weight: 40, at: 0 }, 24 * hour)).toBe(false);
  });

  it('says so when Cairvio gives no answer, instead of “nothing to review”', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    // a project without Cairvio has nothing to measure, and that is no fault
    expect(await askHealth(dir, join(tmpdir(), 'no-such-program.mjs'))).toEqual([]);
    writeFileSync(join(dir, 'cairvio.json'), '{}');
    await expect(askHealth(dir, join(tmpdir(), 'no-such-program.mjs'))).rejects.toThrow('couldn’t measure');
  });

  it('reads the warning on a card', () => {
    expect(readHeed('#862 Show the first route\ncode: #862 is likely to change src/web/controller.ts (the card names it), and it changed in 98 commits in 90 days, 265 lines: #564 is that work: do it first'))
      .toEqual({ part: 'src/web/controller.ts', kind: 'busy', weight: 98, facts: ['Changed 98 times in 90 days', '265 lines long'], first: false, card: 862 });
    expect(readHeed('#7 A fix\nstep back: 9 fixes in Route quality in 7 days (#1, #2). Inspect Route quality during planning and include any needed reshape before the fix.'))
      .toMatchObject({ part: 'Route quality', kind: 'again', first: true });
    expect(readHeed('#7 A fix\nstep back skipped by the owner on 2026-12-04: "I did the anatomy" (the fix goes on; the reshape stays due)')).toBeNull();
    // a list has no design to look at first
    expect(readHeed('#7 A fix\nstep back: workflow/names.json came back in 4 repairs (#1, #2) right after a feature changed it, and changed in 13 of the last 50 ships. Inspect workflow/names.json during planning and include any needed reshape before the fix.')).toBeNull();
  });

  it('keeps the warning of its own card, whichever card it read first', () => {
    const show = (n: number, path: string) => [
      { type: 'assistant' as const, parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: `${n}`, name: 'Bash', input: { command: `npm run board -- --show ${n}` } }] } },
      { type: 'user' as const, parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: `${n}`, content: `#${n} A card\ncode: #${n} is likely to change ${path} (the card names it), and it changed in 98 commits in 90 days, 265 lines: look` }] } },
    ];
    const [own, other] = [show(1, 'src/a.ts'), show(2, 'src/b.ts')];
    for (const lines of [[...own, ...other], [...other, ...own]]) { const running = new Map(); expect(lines.reduce((x, l) => applyLine(x, l, running), empty(1)).heed).toMatchObject({ card: 1, part: 'src/a.ts' }); }
  });

  it('reads values outside the style, one under the other or joined as advice', () => {
    const lines = ['  src/a.css:4  colour #3FA7FF: that is --water, use var(--water)', '  src/a.css:9  gap 11 px: use a token, or add it to the style first'];
    const found = [{ file: 'src/a.css', kind: 'colour', value: '#3FA7FF', same: '--water' }, { file: 'src/a.css', kind: 'gap', value: '11' }];
    expect(readDrift(`FAIL style drift (0.2s)\nstyle drift: the change adds 2 values outside the style:\n${lines.join('\n')}`)).toEqual(found);
    expect(readDrift(`advice: style drift (set to advise): style drift: the change adds 2 values outside the style: | ${lines.join(' | ')}`)).toEqual(found);
    expect(readChecks('ok   style drift (0.1s)\nok   tests (2.0s)').map((c) => c.label)).toEqual(['Keeps to your style', 'Tests']);
  });
});

/** A project with one commit, and a second one on top of it, as a change. */
function change(before: Record<string, string>, after: Record<string, string>) {
  const dir = temp();
  const put = (files: Record<string, string>) => {
    for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
    git(dir, 'add', '-A'); git(dir, 'commit', '-m', 'x');
    return git(dir, 'rev-parse', 'HEAD');
  };
  git(dir, 'init', '-b', 'main');
  const base = put({ '.cairvio/names.json': JSON.stringify({ src: { web: { name: 'The screens' }, core: { name: 'The rules' }, server: { name: 'The server' } } }), ...before });
  put(after);
  const files = Object.keys(after).map((path) => ({ path, name: path, kind: 'changed' as const, added: 1, removed: 0 }));
  const c: Changes = { topic: 't', base, tree: git(dir, 'rev-parse', 'HEAD^{tree}'), map: [], areas: [{ path: 'src', name: 'src', files }] };
  return { dir, c };
}

describe('the shape of the code', () => {
  const a = "import { b } from './b';\nexport const a = b;\n";
  it('says a change tied files in a circle, and who else uses what changed', async () => {
    const { dir, c } = change(
      { 'src/core/a.ts': a, 'src/core/b.ts': 'export const b = 1;\n', 'src/web/page.ts': "import { a } from '../core/a';\nimport { b } from '../core/b';\nexport const p = a + b;\n" },
      { 'src/core/b.ts': "import { a } from './a';\nexport const b = () => a;\n" },
    );
    expect(await effectOf(dir, c)).toMatchObject({
      result: 'tangled', moved: [{ what: 'Files tied in a circle', before: 0, after: 2, where: ['A', 'B'] }], links: [], parts: ['The rules'],
      usedBy: [{ name: 'The rules', files: ['A'] }, { name: 'The screens', files: ['Page'] }],
    });
    expect(await around(dir, 'src/core/a.ts')).toMatchObject({ name: 'A', usedBy: [{ name: 'The rules' }, { name: 'The screens' }], uses: [{ name: 'The rules' }] });
    expect(await around(dir, 'README.md')).toBeNull();
  });

  it('shows the whole app, and what is new in it since a month ago', async () => {
    const dir = temp();
    const put = (files: Record<string, string>, days: number) => {
      for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
      const date = new Date(Date.now() - days * 86_400_000).toISOString();
      execFileSync('git', ['add', '-A'], { cwd: dir });
      execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'x'], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
    };
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
    put({ 'src/core/a.ts': 'export const a = 1;\n', 'src/web/page.ts': "import { a } from '../core/a';\nexport const p = a;\n" }, 5);
    expect(await wholeOf(dir)).toEqual(expect.objectContaining({
      small: {
        parts: [{ name: 'Core', group: 'Core', files: [{ path: 'src/core/a.ts', name: 'A', users: 1 }], long: 0, tied: 0 }, { name: 'Web', group: 'Web', files: [{ path: 'src/web/page.ts', name: 'Page', users: 0 }], long: 0, tied: 0 }],
        links: [{ from: 'Web', to: 'Core', files: 1 }],
      },
    }));
    execFileSync('git', ['update-ref', '-d', 'HEAD'], { cwd: dir });
    put({ 'src/map/m.ts': "export const m = 'a file that only moves to another folder';\nexport const n = 'and stays the same';\n",
      'src/core/line.ts': "export const line = 'drawn on the map';\nexport const wide = 'and stays as wide as it was';\n", 'src/tiles/t.ts': 'export const t = 1;\n', 'src/web/draw.ts': "import { line } from '../core/line';\nexport const d = line;\n" }, 40);
    mkdirSync(join(dir, 'src/maps'));
    execFileSync('git', ['mv', 'src/map/m.ts', 'src/maps/m.ts'], { cwd: dir });
    execFileSync('git', ['mv', 'src/core/line.ts', 'src/tiles/line.ts'], { cwd: dir });
    put({ 'src/core/a.ts': "import { p } from '../web/page';\nimport { s } from '../server/s';\nexport const a = () => [p, s];\n", 'src/server/s.ts': 'export const s = 1;\n', 'src/web/draw.ts': "import { line } from '../tiles/line';\nexport const d = line;\n" }, 1);
    const w = await wholeOf(dir);
    // the server is new; the map only moved, and what the new part brought along isn't counted as a new link
    // the screen drew that line before too, when it stood in another part
    expect(w.big.parts.filter((p) => p.fresh).map((p) => p.name)).toEqual(['Server']);
    expect(w.big.links.filter((l) => l.fresh)).toEqual([{ from: 'Core', to: 'Web', files: 1, fresh: true }]);
    expect(w.since?.moved).toMatchObject([{ what: 'Files tied in a circle', before: 0, after: 2 }]);
    // the folder can stand on another branch; this page is about main
    git(dir, 'checkout', '-q', '-b', 'try-out');
    put({ 'src/other/o.ts': 'export const o = 1;\n' }, 0);
    expect((await wholeOf(dir)).big.parts.map((p) => p.name)).toEqual(w.big.parts.map((p) => p.name));
    // also when main is only known from GitHub, and when the names of the parts differ on this branch
    git(dir, 'update-ref', 'refs/remotes/origin/main', 'main');
    git(dir, 'branch', '-D', 'main');
    put({ '.cairvio/names.json': '{"src":{"core":{"name":"Try-out"}}}' }, 0);
    expect((await wholeOf(dir)).big.parts.map((p) => p.name)).toEqual(w.big.parts.map((p) => p.name));
  });

  it('counts a part of the app that is called build, and leaves out what a program built', async () => {
    const { dir, c } = change({ 'src/core/build/a.ts': a, 'src/core/build/b.ts': 'export const b = 1;\n', 'packages/x/dist/a.js': a }, { 'src/core/build/b.ts': "import { a } from './a';\nexport const b = () => a;\n" });
    expect(await effectOf(dir, c)).toMatchObject({ result: 'tangled', moved: [{ before: 0, after: 2 }] });
    expect(await around(dir, 'packages/x/dist/a.js')).toBeNull();
  });

  it('shows a link between two parts that did not know each other, and does not call that worse', async () => {
    const { dir, c } = change({ 'src/core/a.ts': 'export const a = 1;\n', 'src/server/s.ts': 'export const s = 1;\n' }, { 'src/server/s.ts': "import { a } from '../core/a';\nexport const s = a;\n" });
    expect(await effectOf(dir, c)).toMatchObject({ result: 'same', moved: [], links: [{ from: 'The server', to: 'The rules' }] });
  });

  it('has nothing to say about a change to tests and pages only', async () => {
    const { dir, c } = change({ 'src/core/a.ts': 'export const a = 1;\n' }, { 'docs/x.md': '# X\n', 'tests/a.test.ts': "import '../src/core/a';\n" });
    expect(await effectOf(dir, c)).toBeNull();
  });
});

describe('the questions in a session', () => {
  function session(info: Partial<SessionInfo> = {}) {
    const project = practiceProject(join(temp(), 'P'));
    const sent: SDKUserMessage[] = [];
    const aside: string[] = [];
    const real = practice(0);
    const tools: Tools = {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, weigh: effectOf, around,
      quiet: { has: (_p, s) => aside.includes(s.part), keep: (_p, s) => { aside.push(s.part); } },
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
    };
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0, ...info }, tools);
    const until = (kind: string) => vi.waitFor(() => { const q = s.view().question; if (q?.kind !== kind) throw Error(JSON.stringify(q)); return q; }, { timeout: 30_000, interval: 10 });
    return { s, sent, aside, until };
  }

  it('asks about a busy spot before the yes to the plan, and takes "build it as planned" as that yes', async () => {
    const { s, sent, aside, until } = session();
    s.say('/work 1');
    const q = await until('place');
    await vi.waitFor(() => { expect(s.view().question).toMatchObject({ title: 'This lands in a busy spot: The option picker', heed: { around: { usedBy: [{ name: 'Races' }, { name: 'The server' }] } } }); });
    await s.answer(q.id, ['go']);
    expect(aside).toEqual(['src/routes/options.ts']);
    // it builds at once, without a second question about the same plan
    await until('allow');
    expect(sent).toHaveLength(2);
    expect(sent[1]!.message.content).toMatch(/^yes/);
  });

  it('knows a yes to the plan from a question that asks more', () => {
    const is = (said: string) => asksPlan(askFrom(said, 'q'), said);
    expect(['a yes to this plan.', 'a yes to this plan', 'a yes to go on with the plan.', 'a yes to build it that way.', 'shall I build it?'].filter((t) => !is(`The plan.\n\nNeeded from you: ${t}`))).toEqual([]);
    expect(['a yes to this plan and its finish line.', 'a yes to this plan, and to throwing the old list away.', 'a yes to delete the old list.', 'a yes to this plan.\nWhich city comes first?', '\n1. A yes to this plan.\n2. Which city comes first?', 'say "done" when it works.', 'try the map first?'].filter((t) => is(`The plan.\n\nNeeded from you: ${t}`))).toEqual([]);
    expect([is('Shall I build it?'), is('May I use your city? Shall I build it?')]).toEqual([true, false]);
    // anything else that is asked or announced, wherever it stands
    const plan = 'A city gets five routes.\n\n- The best one stays on top.\n\n';
    expect([is(`${plan}Shall I build it?`), is(`${plan}Needed from you: a yes to this plan.`)]).toEqual([true, true]);
    expect([
      `Should the old bookings be deleted for good, or kept?\n\n${plan}Shall I build it?`, `${plan}I also push it when done. Shall I build it?`, `${plan}Shall I start it?`,
      `Needed from you: which city comes first.\n\n${plan}Needed from you: a yes to this plan.`, `${plan}The old bookings are deleted.\n\nNeeded from you: a yes to this plan.`,
      `Tell me which city comes first.\n\n${plan}Shall I build it?`, `${plan}It goes online after that. Shall I build it?`, `${plan}Unless you say otherwise, Bruges comes first.\n\nNeeded from you: a yes to this plan.`,
    ].filter(is)).toEqual([]);
    const said = `${plan}Shall I build it?`, q = askFrom(said, 'q');
    expect([asksPlan(q, said, ['I read the list of routes.']), asksPlan(q, said, ['Should the old bookings go?']), asksPlan(q, said, ['I will delete the old bookings.'])]).toEqual([true, false, false]);
  });

  it('makes room first when the person wants that, and does not ask it again for the new plan', async () => {
    const { s, sent, aside, until } = session();
    s.say('/work 1');
    await s.answer((await until('place')).id, ['room']);
    await until('reply');
    expect(sent[1]!.message.content).toMatch(/^Make room first/);
    expect(s.view().items.filter((it) => it.kind === 'plan').map((it) => it.kind === 'plan' && it.state)).toEqual(['older', 'open']);
    expect(aside).toEqual([]);
  });

  it('leaves the warning of another card alone', async () => {
    const { s, until } = session({ card: 2 });
    s.say('/work 1');
    await until('reply');
  });

  it('measures the change at the hand-over, and asks about the style before "done"', async () => {
    const { s, sent, until } = session();
    s.say('/work 1');
    await s.answer((await until('place')).id, ['go']);
    await s.answer((await until('allow')).id, ['yes']);
    const q = await until('style');
    expect(q).toMatchObject({ title: '2 things here aren’t in your style', values: [{ value: '#3fa7ff' }, { value: '11' }] });
    await vi.waitFor(() => { expect(s.view().items.find((it) => it.kind === 'effect')).toMatchObject({ effect: { result: 'simpler', links: [{ from: 'The screens', to: 'The route planner' }] } }); }, { timeout: 20_000 });
    await s.answer(q.id, ['mine']);
    await until('reply');
    expect(sent.at(-1)!.message.content).toMatch(/^Use my style here/);
    expect(s.view().question).toMatchObject({ choices: [{ key: 'done' }] });
    expect(s.view().items.filter((it) => it.kind === 'effect')).toHaveLength(1);
  });

  it('asks about each value outside the style once, also when others are left', async () => {
    const { s, until } = session({ heeded: ['src/routes/options.ts', 'style colour #3fa7ff'] });
    s.say('/work 1');
    await s.answer((await until('reply')).id, ['yes']);
    await s.answer((await until('allow')).id, ['yes']);
    expect(await until('style')).toMatchObject({ title: 'One thing here isn’t in your style', values: [{ value: '11' }] });
    s.close();
  });
});
