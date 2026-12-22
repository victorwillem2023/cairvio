import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Options, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Card } from '../shared/types';
import type { AgentQuery } from './session';

/**
 * A practice agent: it plays one card from plan to push without Claude, a repo or a network. The program shows it with --demo,
 * and the tests drive it. It sends the same messages the real agent does.
 */
export const PRACTICE_CARDS: Card[] = [
  { number: 1, title: 'Show five routes in a city', labels: ['feature'], summary: 'A city has more good loops than the three you see now.' },
  { number: 2, title: 'The map stays empty after a refresh', labels: ['bug'], summary: 'Refresh the page and the map is gone.' },
  { number: 3, title: 'Practise the plan limit', labels: ['practice'], summary: 'See what happens when your plan runs out halfway.' },
  { number: 4, title: 'Practise a stop halfway', labels: ['practice'], summary: 'See what happens when the agent closes by itself.' },
  { number: 5, title: 'Practise signing in again', labels: ['practice'], summary: 'See what happens when Claude no longer knows you.' },
];

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as const;
const said = new Map<string, number>();
const signedIn = new Set<string>();
export const practiceSignIn = async () => { for (const id of said.keys()) signedIn.add(id); return true; };

export function practice(pace = 350): AgentQuery {
  return ({ prompt, options }) => {
    const play = run(prompt, options ?? {}, pace);
    return Object.assign(play, { interrupt: async () => undefined });
  };
}

async function* run(prompt: AsyncIterable<SDKUserMessage>, options: Options, pace: number): AsyncGenerator<SDKMessage> {
  const id = options.resume ?? uuid();
  const base = { session_id: id, parent_tool_use_id: null };
  const rest = (k = 1) => new Promise((r) => setTimeout(r, pace * k));
  const msg = (content: unknown[], extra = {}) => ({ type: 'assistant', uuid: uuid(), ...base, message: { role: 'assistant', content }, ...extra }) as unknown as SDKMessage;
  const done = (extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, uuid: uuid(), session_id: id, ...extra }) as unknown as SDKMessage;
  async function* talk(text: string): AsyncGenerator<SDKMessage> {
    for (const part of text.match(/[\s\S]{1,18}/g) ?? []) {
      yield { type: 'stream_event', uuid: uuid(), ...base, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } } } as unknown as SDKMessage;
      await rest(0.12);
    }
    yield msg([{ type: 'text', text }]);
  }
  async function* use(name: string, input: Record<string, unknown>, out: string | unknown[] = '', bad = false): AsyncGenerator<SDKMessage> {
    const call = uuid();
    yield msg([{ type: 'tool_use', id: call, name, input }]);
    await rest();
    yield { type: 'user', uuid: uuid(), ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: out, is_error: bad }] } } as unknown as SDKMessage;
  }
  yield { type: 'system', subtype: 'init', uuid: uuid(), session_id: id, model: 'practice', apiKeySource: 'none' } as unknown as SDKMessage;

  for await (const m of prompt) {
    const text = String(m.message.content);
    const turn = (said.get(id) ?? 0) + 1;
    said.set(id, turn);
    const card = /\/work (\d)/.exec(text)?.[1];
    await rest();

    if (card === '3') {
      yield* use('Read', { file_path: 'src/routes/options.ts' });
      yield { type: 'rate_limit_event', uuid: uuid(), session_id: id, rate_limit_info: { status: 'rejected', resetsAt: Math.floor(Date.now() / 1000) + 5400 } } as unknown as SDKMessage;
      yield msg([{ type: 'text', text: 'limit' }], { error: 'rate_limit' });
      yield done({ is_error: true });
    } else if (card === '4') {
      yield* use('Read', { file_path: 'src/map/load.ts' });
      yield* use('Edit', { file_path: 'src/map/load.ts' });
      yield msg([{ type: 'tool_use', id: uuid(), name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }]);
      await rest(2);
      throw Error('The practice agent closed.');
    } else if (card === '5' && !signedIn.has(id)) {
      yield msg([{ type: 'text', text: 'sign in' }], { error: 'authentication_failed' });
      yield done({ is_error: true });
    } else if (card) {
      yield* use('Bash', { command: `npm run board -- --show ${card}`, description: 'Read the card' }, 'Show five routes in a city');
      yield* use('Grep', { pattern: 'maxOptions' }, 'src/routes/options.ts');
      yield* use('Read', { file_path: 'src/routes/options.ts' });
      yield* use('Read', { file_path: 'src/routes/score.ts' });
      yield* talk('**Five routes in a city.** Today you always get three. In Bruges there are five good loops, but two of them stay hidden. I’d show five in a city, and keep three everywhere else.\n\n- The best one stays on top.\n- On a phone you scroll to the last two.\n\nNeeded from you: a yes to this plan.');
      yield done();
    } else if (/^yes/i.test(text)) {
      yield* use('Bash', { command: 'npm run board -- --plan-save 1 --touches "src/routes,src/web/list.ts" --approved --text "Five routes in a city"', description: 'Save the plan on the card' });
      yield* use('Bash', { command: 'node workflow/scripts/session.mjs city-options --card 1 --approved', description: 'Open its own folder' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('FAIL tests (6.4s)\nExpected 5 routes in Bruges, got 3'), true);
      build(options.cwd ?? '');
      yield* use('Write', { file_path: 'tests/options.test.ts', content: FILES['tests/options.test.ts']![1]! });
      yield* use('Edit', { file_path: 'src/routes/options.ts', old_string: 'const MAX = 3;', new_string: 'const MAX = 3;\nconst MAX_IN_CITY = 5;' });
      const input = { command: 'npm install leftover', description: 'Install a package' };
      const call = uuid();
      yield msg([{ type: 'tool_use', id: call, name: 'Bash', input }]);
      const ok = await options.canUseTool?.('Bash', input, { signal: new AbortController().signal, toolUseID: call, suggestions: [], requestId: call } as never);
      yield { type: 'user', uuid: uuid(), ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: ok?.behavior === 'allow' ? 'added 1 package' : 'The person said no', is_error: ok?.behavior !== 'allow' }] } } as unknown as SDKMessage;
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.2s)'));
      yield* use('Read', { file_path: 'shots/before-bruges.png' }, [drawing(3)]);
      yield* use('Read', { file_path: 'shots/after-bruges.png' }, [drawing(5)]);
      yield* use('Bash', { command: 'node workflow/tools/review.mjs --run', description: 'A fresh model reads the change' }, REVIEW.repair, true);
      yield* use('Bash', { command: 'node workflow/tools/review.mjs --run', description: 'A fresh model reads it again' }, REVIEW.ready);
      yield* talk('A city now shows **five routes**, best one first. Outside a city nothing changed. All checks pass.\n\nNeeded from you: look at Bruges in the app, then say "done".');
      yield done();
    } else if (/^done/i.test(text)) {
      yield* use('Bash', { command: 'git commit -m "Show five routes in a city"', description: 'Commit the change' }, '1 file changed');
      yield* talk('It is committed.\n\nNeeded from you: say "push" when it may go to GitHub.');
      yield done();
    } else if (/^push/i.test(text)) {
      yield* use('Bash', { command: 'git push', description: 'Push to GitHub' });
      yield* talk('It is on GitHub, and the card is closed.');
      yield done();
    } else {
      yield* talk('This is a practice session, so I only know the steps of the card. I picked up where we were.\n\nNeeded from you: a yes to go on with the plan.');
      yield done();
    }
  }
}

const gateSays = (tests: string) => ['ok   layers (0.2s)', 'ok   size (0.1s)', 'ok   functions (0.1s)', 'ok   secrets (0.3s)', 'ok   circles (0.2s)', 'ok   copies (0.6s)',
  'adv  docs (0.1s) - would fail, in this change: docs/routes.md; advise in .cairvio/levels.json', 'ok   typecheck (4.1s)', tests, ...(tests.startsWith('ok') ? ['gate passed in 14.1s, 4 changed files'] : [])].join('\n');

const REVIEW = {
  repair: `Review repair. Repairs used: 1/2.\n${JSON.stringify({ findings: [{ kind: 'extra', action: 'block', location: 'src/web/list.ts:4', evidence: 'A town with few crossings also gets five routes. The plan says only a city does.' }] }, null, 2)}`,
  ready: `Review ready. Repairs used: 1/2.\n${JSON.stringify({ findings: [] }, null, 2)}`,
};

/** A made-up screen with some routes on it, where the real agent would show a screenshot. */
function drawing(routes: number) {
  const colours = ['#4fc28c', '#7ab0ff', '#e5ae52', '#c792ea', '#f27f76'];
  const loops = colours.slice(0, routes).map((c, i) => `<ellipse cx="${200 + i * 9}" cy="${118 - i * 6}" rx="${54 + i * 24}" ry="${34 + i * 13}" fill="none" stroke="${c}" stroke-width="3" transform="rotate(${i * 21} 200 118)"/>`).join('');
  const rows = colours.slice(0, routes).map((c, i) => `<rect x="410" y="${24 + i * 38}" width="140" height="28" rx="6" fill="#222226"/><circle cx="426" cy="${38 + i * 38}" r="5" fill="${c}"/><rect x="440" y="${34 + i * 38}" width="${86 - i * 9}" height="7" rx="3" fill="#8e8e98"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 570 236"><rect width="570" height="236" fill="#141416"/><rect x="14" y="14" width="380" height="208" rx="8" fill="#1d2420"/><path d="M14 150Q120 120 200 160T394 130" fill="none" stroke="#27415a" stroke-width="12"/>${loops}${rows}</svg>`;
  return { type: 'image', source: { type: 'base64', media_type: 'image/svg+xml', data: Buffer.from(svg).toString('base64') } };
}

/** The practice project before and after the change. */
const FILES: Record<string, [before: string | null, after?: string]> = {
  '.claude/settings.json': ['{ "note": "stop-points" }\n'],
  '.cairvio/names.json': [JSON.stringify({ src: { routes: { name: 'The route planner', 'options.ts': 'The option picker', 'score.ts': 'Route scores' }, web: { name: 'The screens', 'list.ts': 'The route list' }, server: { name: 'The server' }, races: { name: 'Races' }, core: { name: 'The app’s rules' } } }, null, 2)],
  'src/routes/options.ts': ['const MAX = 3;\n\nexport const pick = (routes: Route[]) =>\n  best(routes).slice(0, MAX);\n', 'const MAX = 3;\nconst MAX_IN_CITY = 5;\n\nexport const pick = (routes: Route[], place: Place) =>\n  best(routes).slice(0, place.city ? MAX_IN_CITY : MAX);\n'],
  'src/routes/score.ts': ['export const score = (r: Route) => r.quiet + r.green;\n'],
  'src/web/list.ts': ['export const rows = 3;\n', 'export const rows = (routes: Route[]) => routes.length;\n'],
  'src/server/app.ts': ['export const port = 5174;\n', 'export const port = 5174;\nexport const cacheSeconds = 60;\n'],
  'src/races/list.ts': ['export const races = [];\n'],
  'src/core/geo.ts': ['export const km = 1000;\n'],
  'tests/options.test.ts': [null, "test('Bruges shows five routes, best first', () => {\n  equal(pick(bruges, city).length, 5);\n});\n\ntest('a village still shows three', () => {\n  equal(pick(damme, village).length, 3);\n});\n"],
};

const write = (dir: string, which: 0 | 1) => {
  for (const [path, versions] of Object.entries(FILES)) {
    const text = versions[which];
    if (typeof text !== 'string') continue;
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
};
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', ...args], { cwd: dir, stdio: 'ignore', windowsHide: true });

/** The projects made here. The practice agent writes in no other, also when the person opens a real one. */
const made = new Set<string>();

/** Makes the change in a session folder of its own, the way Cairvio does, so the window reads it from a real git. */
function build(project: string) {
  const folder = `${project}-city-options`;
  if (!made.has(project) || !existsSync(join(project, '.git')) || existsSync(folder)) return;
  git(project, 'worktree', 'add', '-b', 'city-options', folder);
  write(folder, 1);
}

/** A small made-up project to practise in, so nothing real can be touched. It has the stop points on, like a real Cairvio project. */
export function practiceProject(path: string): string {
  mkdirSync(path, { recursive: true });
  made.add(path);
  write(path, 0);
  // Without git the practice still plays, only without the card that shows what changed.
  try { git(path, 'init', '-b', 'main'); git(path, 'add', '-A'); git(path, 'commit', '-m', 'Practice project'); } catch { /* no git here */ }
  return path;
}
