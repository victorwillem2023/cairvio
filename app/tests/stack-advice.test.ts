import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { unnamedDependencies } from '../../payload/workflow/tools/lib/deps.mjs';
import { findStaleRefs } from '../../payload/workflow/tools/lib/docrefs.mjs';
import { withStarterStack } from '../../src/starter-stack.mjs';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { firstRules } from '../src/engine/quick';
import { firstCardStackHint, newArgsOf, stackPage } from '../src/engine/stack-page';
import { maker, pagesOf, Starts } from '../src/engine/starting';
import { toTold } from '../src/engine/told';
import { cliLangOf, isPythonIdea, madeAsOf, madeForStack, recommendStack, stackOf } from '../src/shared/stack-advice';
import type { Start, StartTool } from '../src/shared/types';
import { madeFrom } from '../src/shared/ways';

vi.mock('electron', () => ({ session: {}, WebContentsView: class {}, nativeImage: {}, shell: {} }));
(globalThis as { window?: unknown }).window = { cairvio: { starting: { starts: async () => [] } } };
const { madeOf } = await import('../src/main/ways');
const { StackAdviceCard } = await import('../src/renderer/StackAdvice');
const { HowItStarts, madeNow } = await import('../src/renderer/Ways');

const dir = mkdtempSync(join(tmpdir(), 'stack-advisor-'));
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim();
const AGENT_ENV = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'AI_AGENT', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'CODEX_CI', 'OPENCODE', 'ANTIGRAVITY_AGENT', 'PI_SESSION_ID', 'CAIRVIO_AGENT'];
const kitEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !AGENT_ENV.includes(k))), CAIRVIO_HOME: join(dir, 'home'), GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const kit = (cwd: string, args: string[]) => execFileSync(process.execPath, [resolve('../bin/cairvio.mjs'), ...args], { cwd, encoding: 'utf8', stdio: 'pipe', env: kitEnv });

beforeAll(() => {
  for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) process.env[k] = v;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const start = (words: string, answers: Start['answers'] = {}, more: Partial<Start> = {}): Start => ({
  id: 's1', at: 1, words, name: 'Test App', wishes: [], answers, ...more,
});

const sampleAppPlugin: StartTool = {
  name: 'tauri-app', title: 'Tauri desktop', use: 'Native desktop window', does: 'Starts a small desktop app',
  by: 'Owner', kind: 'app', folder: 'src-tauri', shown: false, print: 'p1', words: ['tauri'], ours: false, needs: [], reach: [],
};
const sampleGamePlugin: StartTool = {
  name: 'love', title: 'LÖVE', use: '2D Lua games', does: 'Starts a 2D game in LÖVE',
  by: 'Cairvio', kind: 'game', folder: 'game', shown: true, print: 'p2', words: ['love2d'], ours: true, needs: [], reach: [],
};

test('recommends web app by default and produces valid StackFigure compatible with Told', () => {
  const s = start('An app to track my daily habits', { who: 'me', where: 'computer', offline: 'no', first: 'Log a habit' });
  const a = recommendStack(s);
  expect(a.id).toBe('web');
  expect(a.cliLang).toBe('typescript');
  expect(a.overridden).toBe(false);
  expect(a.checkNote).toBeUndefined();
  expect(a.phoneSwitch).toBeUndefined();
  expect(a.rows.every((r) => r.part && r.choice && r.why && r.whyNot && r.whenItChanges)).toBe(true);
  // Compatible with Cairvio's existing Told StackFigure validation
  const line = (v: unknown, most: number) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
  const told = toTold({ stack: a.figure }, line);
  expect(told).toEqual({ is: 'stack', stack: a.figure });
});

test('phone app recommends pinned web app by default with 1-line Expo switch, and honors Expo override', () => {
  const s = start('An app for grocery shopping', { who: 'me', where: 'phone', offline: 'yes', first: 'Check off items' });
  const web = recommendStack(s);
  expect(web.id).toBe('web');
  expect(web.title).toContain('pin to your phone');
  expect(web.why).toContain('without internet');
  expect(web.phoneSwitch).toMatchObject({ to: 'expo', label: expect.stringContaining('Expo') });
  expect(web.phoneSwitch!.why).toMatch(/App Store|Play Store/);

  const expo = recommendStack({ ...s, made: madeForStack('expo') });
  expect(expo.id).toBe('expo');
  expect(expo.overridden).toBe(true);
  expect(expo.cliLang).toBe('typescript');
  expect(expo.madeAs).toContain('Expo');
  expect(expo.phoneSwitch).toMatchObject({ to: 'web' });
  expect(expo.packages).toContain('expo');
});

test('public or multi-user app recommends web + server and names server packages', () => {
  const s = start('A community book club where anyone can sign up', { who: 'anyone', where: 'both', offline: 'no', first: 'Share reviews' });
  const a = recommendStack(s);
  expect(a.id).toBe('web');
  expect(a.title).toContain('server');
  expect(a.madeAs).toContain('Hono');
  expect(a.packages).toContain('hono');
  expect(a.rows.some((r) => r.part === 'Server and data' && r.choice.includes('SQLite'))).toBe(true);
});

test('Python/data/automation ideas recommend Python with honest check-depth note without false positives', () => {
  expect(isPythonIdea('A Python script that cleans our CSV invoices')).toBe(true);
  expect(isPythonIdea('A data pipeline for cleaning sales CSVs')).toBe(true);
  expect(isPythonIdea('A website that teaches Python to beginners')).toBe(false);
  expect(isPythonIdea('A web app for tracking our dinners')).toBe(false);

  const s = start('A Python script that cleans CSV invoices', { who: 'me', where: 'computer', offline: 'no', first: 'Clean a CSV' });
  const a = recommendStack(s);
  expect(a.id).toBe('python');
  expect(a.cliLang).toBe('python');
  expect(a.overridden).toBe(false);
  expect(a.checkNote).toContain('TypeScript');
  expect(a.checkNote).toContain('pytest');
  expect(newArgsOf(s)).toEqual(['--lang', 'python']);
});

test('games keep Code vs Godot vs plugin picker and dynamically include installed starter plugins', () => {
  const codeGame = recommendStack(start('A small platformer game about a fox'), [sampleAppPlugin, sampleGamePlugin]);
  expect(codeGame.id).toBe('game-code');
  expect(codeGame.cliLang).toBe('typescript');
  expect(codeGame.options.map((o) => o.label)).toContain('LÖVE');
  expect(codeGame.options.map((o) => o.label)).not.toContain('Tauri desktop');

  const godotGame = recommendStack(start('A 3D game in Godot about climbing'), [sampleGamePlugin]);
  expect(godotGame.id).toBe('godot');
  expect(godotGame.cliLang).toBe('godot');
  expect(godotGame.checkNote).toContain('Godot');

  const pluginGame = recommendStack(start('A game about bats', {}, { made: madeFrom(sampleGamePlugin) }), [sampleGamePlugin]);
  expect(pluginGame.id).toBe('plugin');
  expect(pluginGame.cliLang).toBeNull();
  expect(pluginGame.madeAs).toBe('a game in LÖVE');

  const appWithPlugin = recommendStack(start('A note taker'), [sampleAppPlugin, sampleGamePlugin]);
  expect(appWithPlugin.options.map((o) => o.label)).toContain('Tauri desktop');
  expect(appWithPlugin.options.map((o) => o.label)).not.toContain('LÖVE');
});

test('overriding the stack updates madeAs for weighing, cairvio new args, firstRules, and docs/STACK.md', async () => {
  const weighedAs: string[] = [];
  const sub = mkdtempSync(join(dir, 'override-'));
  const all = new Starts(join(sub, 'starts.json'), {
    think: { ...practiceThinker(0), weigh: async (_about, madeAs) => { weighedAs.push(madeAs); return { big: [], small: [], areas: [], gone: [] }; } },
    maker: practiceMaker(),
    first: {} as never,
    draw: { make: () => 'd1', others: () => undefined, change: async () => undefined, halt: async () => undefined, get: () => ({ id: 'd1', rounds: [], state: 'ready' }), html: async () => '', beside: async () => ({ bytes: Buffer.from(''), scene: null }) } as never,
    place: async () => undefined, made: () => undefined, changed: () => undefined,
  });

  const id = all.begin('A household budget tracker');
  for (const [q, a] of [['who', 'me'], ['where', 'phone'], ['offline', 'no'], ['first', 'Add an expense']] as const) all.answer(id, q, a);
  await vi.waitFor(() => expect(weighedAs).toHaveLength(1));
  expect(weighedAs[0]).toContain('phone-friendly web app');

  // Switch to Expo and verify re-weigh + madeAs + docs/STACK.md
  all.stack(id, madeForStack('expo'));
  await vi.waitFor(() => expect(weighedAs).toHaveLength(2));
  expect(weighedAs[1]).toContain('Expo');
  expect(firstCardStackHint(all.get(id))).toContain('Expo');

  // Switch to Python and verify CLI args + docs/STACK.md + firstRules
  all.stack(id, madeForStack('python'));
  await vi.waitFor(() => expect(weighedAs).toHaveLength(3));
  expect(weighedAs[2]).toContain('Python');
  expect(cliLangOf(all.get(id))).toBe('python');
  expect(newArgsOf(all.get(id))).toEqual(['--lang', 'python']);
  expect(firstRules({ folder: '/x', topic: 't', sees: false, others: [], made: 'code', stack: 'python' })).toContain('Python project managed with uv');
  expect(firstRules({ folder: '/x', topic: 't', sees: false, others: [], made: 'code', stack: 'expo' })).toContain('Expo (React Native)');

  // Resetting to null restores automatic pick
  all.stack(id, null);
  expect(stackOf(all.get(id))).toBe('web');

  // Creating project writes docs/STACK.md and locks further stack changes
  all.stack(id, madeForStack('python'));
  await all.make(id, 'Budget Tool', sub);
  const stackMd = readFileSync(join(all.get(id).path!, 'docs/STACK.md'), 'utf8');
  expect(stackMd).toContain('Python tool');
  expect(stackMd).toContain('the owner at the start');
  expect(() => all.stack(id, madeForStack('web'))).toThrow('made already');
});

test('maker passes --lang python when Python is chosen and commits docs/STACK.md', async () => {
  const sub = mkdtempSync(join(dir, 'maker-py-'));
  const asked: string[][] = [];
  const m = maker(async (cwd, args) => {
    asked.push(args);
    if (args[0] === 'new') {
      const p = join(cwd, args[1]!);
      mkdirSync(join(p, '.cairvio'), { recursive: true });
      writeFileSync(join(p, 'cairvio.json'), '{}');
      git(p, 'init', '-q', '-b', 'main');
    }
    return '';
  }, () => ['claude'], async () => undefined);
  const s = start('A CSV cleaner', { who: 'me', where: 'computer', offline: 'no', first: 'Clean CSV' }, { name: 'CSV Clean', made: madeForStack('python') });
  const projectPath = await m.make(s, sub);
  expect(asked.find((a) => a[0] === 'new')).toContain('--lang');
  expect(asked.find((a) => a[0] === 'new')).toContain('python');
  expect(existsSync(join(projectPath, 'docs/STACK.md'))).toBe(true);
});

test('generated docs/STACK.md satisfies gate dependency check, health price-date check, and stale-ref check', () => {
  for (const [s, expectedGood, expectedFlagged] of [
    [start('A dinner app', { who: 'me', where: 'computer', offline: 'no', first: 'Plan meals' }), ['vite', 'react', 'react-dom', 'vitest'], ['axios']],
    [start('A public club', { who: 'anyone', where: 'both', offline: 'no', first: 'Join' }), ['vite', 'react', 'hono'], ['lodash']],
    [start('A phone tracker', { who: 'me', where: 'phone', offline: 'yes', first: 'Track' }, { made: madeForStack('expo') }), ['expo', 'react', 'react-native'], ['moment']],
    [start('A Python script that cleans CSVs', { who: 'me', where: 'computer', offline: 'no', first: 'Clean' }), ['pytest', 'mypy', 'ruff'], ['requests']],
  ] as [Start, string[], string[]][]) {
    const md = stackPage(s, '2026-12-26');
    expect(unnamedDependencies(expectedGood, md)).toEqual([]);
    expect(unnamedDependencies(expectedFlagged, md)).toEqual(expectedFlagged);
    expect(/Prices checked:\s*(\d{4}-\d{2}-\d{2})/.exec(md)?.[1]).toBe('2026-12-26');
    expect(findStaleRefs(new Map([['docs/STACK.md', md]]), () => false, [], { tracked: ['docs/STACK.md'] })).toEqual([]);
    expect(pagesOf(s)['docs/STACK.md']).toBeTruthy();
  }
});

test('cairvio new CLI scaffolds docs/STACK.md for both TypeScript and Python projects', () => {
  const sub = mkdtempSync(join(dir, 'cli-new-'));
  kit(sub, ['new', 'ts-app', '--lang', 'typescript', '--agents', 'claude']);
  kit(sub, ['new', 'py-tool', '--lang', 'python', '--agents', 'claude']);
  const tsStack = readFileSync(join(sub, 'ts-app', 'docs', 'STACK.md'), 'utf8');
  const pyStack = readFileSync(join(sub, 'py-tool', 'docs', 'STACK.md'), 'utf8');
  expect(tsStack).toContain('TypeScript');
  expect(tsStack).toMatch(/Prices checked:\s*\d{4}-\d{2}-\d{2}/);
  expect(pyStack).toContain('Python');
  expect(pyStack).toContain('pytest');
  expect(pyStack).toContain('deepest automatic checks work best on TypeScript');
}, 60_000);

test('madeOf and madeNow validate stack picks safely and StackAdvice UI renders cleanly', () => {
  expect(madeOf({ with: 'code', add: [], stack: 'expo' })).toEqual({ with: 'code', add: [], stack: 'expo' });
  expect(madeOf({ with: 'code', add: [], stack: 'python' })).toEqual({ with: 'code', add: [], stack: 'python' });
  expect(madeOf({ with: 'code', add: [], stack: 'evil' })).toEqual({ with: 'code', add: [] });
  expect(madeNow('expo')).toEqual({ with: 'code', add: [], stack: 'expo' });
  expect(madeNow('python')).toEqual({ with: 'code', add: [], stack: 'python' });

  const phoneAdvice = recommendStack(start('An app on my phone for habits', { where: 'phone' }));
  const html = renderToStaticMarkup(createElement(StackAdviceCard, { advice: phoneAdvice, canChange: true, onChoose: () => undefined }));
  expect(html).toContain('Picked for you');
  expect(html).toContain('Switch to phone app (Expo)');
  expect(html).toContain('Why this instead of other options?');
  expect(html).toContain('Pick something else');

  const appHtml = renderToStaticMarkup(createElement(HowItStarts, { idea: { words: 'A Python script that cleans CSV files' }, starts: [sampleAppPlugin], pick: null, onPick: () => undefined }));
  expect(appHtml).toContain('Python tool');
  expect(appHtml).toContain('deepest automatic checks');
});

test('regression 1 & 2: games never become web apps and picking Only code on a Godot idea updates HowItStarts', () => {
  const godotIdea = start('A 3D game in Godot about climbing');
  const codeOverride = recommendStack({ ...godotIdea, made: { with: 'code', add: [] } }, [sampleGamePlugin]);
  expect(codeOverride.id).toBe('game-code');
  expect(codeOverride.overridden).toBe(true);
  expect(codeOverride.options.find((o) => o.label.startsWith('From code'))?.id).toBe('game-code');
  // Even a stale stack: 'web' on a game stays game-code, never a React web app
  expect(stackOf({ ...godotIdea, made: madeForStack('web') })).toBe('game-code');

  const htmlDefault = renderToStaticMarkup(createElement(HowItStarts, { idea: { words: 'A 3D game in Godot about climbing' }, starts: [], pick: null, onPick: () => undefined }));
  expect(htmlDefault).toContain('Godot game engine');
  const htmlCode = renderToStaticMarkup(createElement(HowItStarts, { idea: { words: 'A 3D game in Godot about climbing' }, starts: [], pick: 'code', onPick: () => undefined }));
  expect(htmlCode).toContain('Browser game from code');
  expect(htmlCode).toContain('Picked by you');
});

test('regression 3: bare notebook never triggers Python and phone focus beats domain-guessed Python', () => {
  expect(isPythonIdea('A personal notebook app for my daily thoughts')).toBe(false);
  expect(isPythonIdea('A notebook on my phone')).toBe(false);
  expect(isPythonIdea('A daily notebook for sketching ideas')).toBe(false);
  expect(isPythonIdea('A Jupyter notebook for sales numbers')).toBe(true);
  expect(isPythonIdea('A Python notebook for experiments')).toBe(true);

  const notebookApp = recommendStack(start('A personal notebook for daily thoughts', { who: 'me', where: 'phone', offline: 'yes' }));
  expect(notebookApp.id).toBe('web');
  expect(notebookApp.title).toContain('pin to your phone');

  // Domain-guessed Python respects where === 'phone', while explicit "in Python" still honors Python
  expect(recommendStack(start('A data analysis tool for workouts', { where: 'phone' })).id).toBe('web');
  expect(recommendStack(start('A data analysis tool in Python', { where: 'phone' })).id).toBe('python');
});

test('regression 4: withStarterStack preserves plugin-provided docs/STACK.md without duplicates', () => {
  const custom = [{ kind: 'write' as const, path: 'docs/STACK.md', owner: 'project' as const, content: '# Custom plugin stack\n' }];
  const kept = withStarterStack(custom, 'my-app', 'other', { title: 'Custom' }, '2026-12-26');
  expect(kept).toHaveLength(1);
  expect(kept[0]!.content).toBe('# Custom plugin stack\n');

  const added = withStarterStack([{ kind: 'write' as const, path: 'README.md', owner: 'project' as const, content: '# Hi\n' }], 'my-app', 'other', { title: 'Custom' }, '2026-12-26');
  expect(added.map((o) => o.path)).toEqual(['README.md', 'docs/STACK.md']);
});

test('regression 5: appOptions marks only the currently picked app starter plugin as picked', () => {
  const secondAppPlugin: StartTool = { ...sampleAppPlugin, name: 'electron-app', title: 'Electron desktop', print: 'p3' };
  const advice = recommendStack(start('A desktop note taker', {}, { made: madeFrom(sampleAppPlugin) }), [sampleAppPlugin, secondAppPlugin]);
  expect(advice.id).toBe('plugin');
  expect(advice.plugin).toBe('tauri-app');
  const pluginOpts = advice.options.filter((o) => o.id === 'plugin');
  expect(pluginOpts.map((o) => [o.tool?.name, o.picked])).toEqual([['tauri-app', true], ['electron-app', false]]);
});
