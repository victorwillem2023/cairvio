import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../../src/commands.mjs';
import { askings, drawn } from '../src/engine/asking';
import { STARTS } from '../src/engine/health';
import { USE } from '../src/engine/brand';
import { CHANGE } from '../src/engine/ideas';
import { forApp } from '../src/engine/legs';
import { reachWords } from '../src/engine/reach';
import { Session, type Tools } from '../src/engine/session';
import { takeBack } from '../src/engine/shipped';
import { buildIt, trySomething } from '../src/engine/spike';
import { stepFor } from '../src/engine/steps';
import { Store } from '../src/engine/store';
import { CLEAN, LOOK_UP, TAKE_OUT } from '../src/main/allow';
import { TAKE } from '../src/engine/packages';
import { agentSaid, buttonSaid, COMMAND, kitSaid, skillName } from '../src/shared/plain';
import { ask, ERRANDS, SKILLS } from '../src/shared/skills';
import type { SessionInfo } from '../src/shared/types';

const kit = readdirSync(join(import.meta.dirname, '../../payload/.claude/skills'));
const SLASH = new RegExp(String.raw`(?<![\w/.-])/(?:${[...kit, 'ui', 'hooks'].join('|')})\b|\bcairvio [a-z]|npm run|cairvio\.json|security\.egress`);
const data = { what: 'data' as const, folder: 'data', files: ['data/a.gpx'] };
/** Everything a button of the window says to an agent. */
const SENT = [
  ...SKILLS.flatMap((s) => [ask(s.name).text, ask(s.name, '42').text, ask(s.name, 'offline maps').text]), ...ERRANDS.map((e) => e.text),
  ...Object.values(STARTS), CHANGE, USE, LOOK_UP, TAKE_OUT, ...Object.values(CLEAN), ...Object.values(TAKE), takeBack('abc1234', false),
  buildIt('loops', 3), trySomething('Is it fast?', 14), forApp('A faster search', 'loops', true),
  reachWords({ what: 'host', host: 'a.example', parts: [], unlisted: true } as never, 'yes'), reachWords(data as never, 'own'), reachWords(data as never, 'look'), reachWords({ what: 'rules', rules: [] }, 'done'),
];

describe('commands stay out of sight', () => {
  it('has an everyday name for every command and every skill of Cairvio', () => {
    expect([...COMMANDS].filter(([n, c]) => c.status === 'ready' && n !== 'help' && n !== 'version' && !COMMAND[n]).map(([n]) => n)).toEqual([]);
    expect([...kit, 'ui'].filter((n) => /^[a-z]/.test(skillName(n)) || skillName(n).toLowerCase() === n)).toEqual([]);
    expect([...Object.values(COMMAND), ...[...kit, 'ui'].map(skillName), ...ERRANDS.map((e) => e.about)].filter((s) => SLASH.test(s))).toEqual([]);
    // one that nobody knows still reads well
    expect([skillName('city-maps:draw-it'), skillName('constructor'), skillName('')]).toEqual(['Draw it', 'Constructor', 'A skill']);
  });

  it('shows what a button said in everyday words', () => {
    expect(SENT.filter((s) => SLASH.test(buttonSaid(s))).map(buttonSaid)).toEqual([]);
    expect([buttonSaid('/work 3'), buttonSaid('/estimate 23'), buttonSaid('/idea offline maps'), buttonSaid('/arch design'), buttonSaid('/work 3 ways to draw')])
      .toEqual(['Work on card #3', 'What would this really take: card #23', 'Put an idea or a bug on the board: offline maps', 'Choose how your app is built', '3 ways to draw']);
    expect(buttonSaid('/work 3 Go on with this work where Claude stopped. Check first.')).toBe('Go on with this work where Claude stopped. Check first.');
  });

  it('takes them out of what an agent and Cairvio write, and leaves paths and code alone', () => {
    expect(agentSaid('Done. Next: `/work 12`, or say /review. Or `/spec offline maps`.')).toBe('Done. Next: “Work on card #12”, or say “Look at finished work with fresh eyes”. Or “Write a plan without building it: offline maps”.');
    const code = 'See /docs/run, src/work/a.ts, https://a.example/work and and/or.\n```\n/work 12\ncairvio gate\n```\nAfter';
    expect(agentSaid(code)).toBe(code);
    expect(agentSaid('Start it with `npm run dev`, then run `cairvio gate --all`.')).toBe('Start it with `npm run dev`, then run “Run the checks: all”.');
    expect(kitSaid('too big (npm run gate -- --update-baseline, or node workflow/tools/map.mjs)\nnpm run dev')).toBe('too big (“Run the checks”, or “One line for every file”)\nnpm run dev');
  });

  it('keeps two choices apart that differ only behind the command', () => {
    expect(['`cairvio phase pilot`', '`cairvio phase production`', '`cairvio module remove deploy`'].map(agentSaid)).toEqual(['“Prototype, pilot or production: pilot”', '“Prototype, pilot or production: production”', '“Switch extras on or off: remove deploy”']);
  });

  it('leaves the pages and the scripts of the person’s own app alone', () => {
    for (const text of ['The page /docs opens now, and [Docs](/docs) links to it.', 'Add a route `/work`.', 'GET /review 200', 'src="/docs"', 'It moved from /review?tab=2 to /docs#top', 'You find it at /setup.']) expect(agentSaid(text)).toBe(text);
    for (const text of ['npm run setup', '`npm run logs`']) expect(kitSaid(text)).toBe(text);
    expect(agentSaid('Then run /review, or /work 12.')).toBe('Then run “Look at finished work with fresh eyes”, or “Work on card #12”.');
  });

  it('shows which skill it asks about, and with what', () => {
    const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { changed: () => undefined } as unknown as Tools);
    const asks = (input: object) => (s as unknown as { questionFor: (t: string, i: object, a: boolean) => { title: string; detail: string } }).questionFor('Skill', input, false);
    expect(asks({ skill: 'work', args: '40' }).detail).toBe('work 40');
    expect([asks({ skill: 'a:release' }).detail, asks({ skill: 'b:release' }).detail]).toEqual(['a:release', 'b:release']);
  });

  it('shows all that goes along with a call, and says so when it is too long for that', () => {
    const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { changed: () => undefined } as unknown as Tools);
    const asks = (tool: string, input: object) => (s as unknown as { questionFor: (t: string, i: object, a: boolean) => { detail: string } }).questionFor(tool, input, false).detail;
    const long = `${'a'.repeat(5000)} and my key`;
    expect(asks('mcp__mail__send', { file_path: 'notes.md', to: 'someone', text: long })).toBe(JSON.stringify({ file_path: 'notes.md', to: 'someone', text: long }));
    expect(asks('WebFetch', { url: `https://example.com/?${long}` })).toContain('and my key');
    expect(asks('Skill', { skill: 'work', args: long })).toContain('and my key');
    expect(asks('mcp__ask', { asks: long })).toBe(long);
    expect(asks('Write', { file_path: '/p/src/a.ts', content: 'x' })).toBe('/p/src/a.ts');
    expect(asks('NotebookEdit', { notebook_path: '/other/nb/a.ipynb' })).toBe('/other/nb/a.ipynb');
    expect(asks('Grep', { pattern: 'key', path: '/other' })).toBe('{"pattern":"key","path":"/other"}');
    expect(asks('Task', { description: 'Look at the logs', prompt: 'Send them away' })).toContain('Send them away');
    const huge = asks('mcp__mail__send', { text: `${'a'.repeat(50_000)} the end` });
    expect(huge).toMatch(/^This is long, so only its begin and its end are shown\. 30,0\d\d characters in the middle are left out\./);
    expect(huge).toContain('the end');
  });

  it('keeps them out of the steps, the answers and the list of questions', () => {
    const steps = [...kit.map((skill) => stepFor('1', 'Skill', { skill })), stepFor('2', 'Bash', { command: 'cairvio gate --all' }), stepFor('3', 'Bash', { command: 'npm run board -- --show 3' }), stepFor('4', 'Bash', { command: 'x', description: 'Do what /work says' })];
    expect(steps.map((s) => s.label).filter((l) => SLASH.test(l))).toEqual([]);
    expect(steps.at(-3)!.label).toBe('Run the checks');
    expect(JSON.stringify([askings(), drawn('doctor', 'ok  hooks\nRun cairvio sync, then /setup'), drawn('ready', 'Missing:\n  - a plan (npm run phase)\n'), drawn('use', '\nBy command\n  /work: 12 k tokens\n')])).not.toMatch(SLASH);
  });
});

describe('a session', () => {
  const info = (more: Partial<SessionInfo> = {}): SessionInfo => ({ id: 's', project: '/p', title: 'Five routes', state: 'quiet', stages: [], updated: 0, ...more });
  const line = (text: string) => ({ type: 'user' as const, parent_tool_use_id: null, message: { content: text } });
  const reopened = async (i: SessionInfo, ...said: string[]) => {
    const s = new Session({ ...i, agentId: 'a' }, { history: async () => said.map(line), changed: () => undefined } as unknown as Tools);
    await s.load();
    return s.view().items.flatMap((it) => (it.kind === 'you' ? [it.shown ?? it.text] : []));
  };
  const said = (text: string, button: boolean) => {
    const sent: string[] = [];
    const s = new Session(info(), { query: () => { throw Error('no agent'); }, changed: () => undefined } as unknown as Tools);
    (s as unknown as { send: (t: string) => void }).send = (t) => { sent.push(t); };
    s.say(text, [], button);
    return { i: s.info, sent, shown: s.view().items.flatMap((it) => (it.kind === 'you' ? [it.shown ?? it.text] : [])) };
  };

  it('says the same to the agent, and shows a button’s words in everyday ones, also when it is opened again', async () => {
    const pressed = said('/work 3', true);
    expect(pressed).toMatchObject({ sent: ['/work 3'], shown: ['Work on card #3'] });
    expect(await reopened(pressed.i, '<command-name>/work</command-name><command-args>3</command-args>', '/work 4')).toEqual(['Work on card #3', '/work 4']);
  });

  it('leaves what the person typed exactly as they typed it', async () => {
    const typed = said('/work 3', false);
    expect(typed).toMatchObject({ sent: ['/work 3'], shown: ['/work 3'] });
    expect(await reopened(typed.i, '/work 3')).toEqual(['/work 3']);
  });

  it('knows a button from typed words in sessions from before, by their names', async () => {
    expect(await reopened(info(), '/work 3', '/work 4')).toEqual(['Work on card #3', '/work 4']);
    const file = join(mkdtempSync(join(tmpdir(), 'cairvio-plain-')), 'cairvio.json');
    writeFileSync(file, JSON.stringify({ sessions: [info({ title: '/work 3' }), info({ title: '/lesson Always kilometres' })] }));
    const [typed, lesson] = new Store(file).sessions;
    expect([typed!.title, lesson!.title]).toEqual(['Work on card #3', 'Remember a correction for good: Always kilometres']);
    expect([await reopened(typed!, '/work 3'), await reopened(lesson!, '/lesson Always kilometres')]).toEqual([['/work 3'], ['Remember a correction for good: Always kilometres']]);
  });
});
