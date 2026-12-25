import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { alsoIn } from '../src/engine/also';
import { readChanges } from '../src/engine/changes';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import type { OneShot } from '../src/engine/reader';
import { Session } from '../src/engine/session';
import { typed } from '../src/engine/timeline';
import { CHANGED, ways } from '../src/engine/ways';
import { pointsOf } from '../src/shared/planpoints';

vi.setConfig({ testTimeout: 60_000 });
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd, encoding: 'utf8' });
function put(dir: string, files: Record<string, string>) {
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
}

describe('what moved around the code', () => {
  it('finds names, versions, decisions and pages, and says nothing about the rest', async () => {
    const dir = join(temp(), 'app');
    mkdirSync(dir);
    git(dir, 'init', '-q', '-b', 'main');
    const pack = (version: string, engine: string) => JSON.stringify({ name: 'app', version, dependencies: { 'loop-engine': `github:me/loop-engine#${engine}`, react: '19.0.0' } }, null, 2);
    put(dir, { 'package.json': pack('1.0.0', 'v0.2.0'), '.cairvio/names.json': '{"src":{"web":{"name":"The screens"}}}', 'docs/a.md': '# How it works\n\nYou always get three routes here.\n', 'src/web/a.ts': 'export const a = 1;\n' });
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x');
    git(dir, 'worktree', 'add', '-q', '-b', 'w', `${dir}-w`);
    put(`${dir}-w`, { 'package.json': pack('1.1.0', 'v0.3.0'), '.cairvio/names.json': '{"src":{"web":{"name":"Your screens","a.ts":"The list"}}}', 'docs/a.md': '# How it works\n\nIn a city you get five routes.\n',
      'docs/decisions/five.md': '# Five in a city\n\nA city has **enough** good loops.\n', 'src/web/a.ts': 'export const a = 2;\n' });
    const c = (await readChanges(dir, 'w', []))!;
    expect(await alsoIn(dir, c)).toEqual([
      { kind: 'words', words: [{ path: 'src/web', name: 'Your screens', was: 'The screens' }, { path: 'src/web/a.ts', name: 'The list' }] },
      { kind: 'version', name: 'app', before: '1.0.0', after: '1.1.0', past: [{ version: '1.0.0', on: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) }] },
      { kind: 'version', name: 'loop-engine', before: 'v0.2.0', after: 'v0.3.0', past: [] },
      { kind: 'decision', path: 'docs/decisions/five.md', title: 'Five in a city', text: 'A city has enough good loops.' },
      { kind: 'page', path: 'docs/a.md', title: 'How it works', fresh: false, before: 'You always get three routes here.', after: 'In a city you get five routes.' },
    ]);
  });
});

describe('changing a point of the plan', () => {
  it('reads the points out of a plan, with or without a list', () => {
    expect(pointsOf('## Plan\n\nText.\n\n1. **Five** routes in a city\n2. Three in a [village](x.md)\n   - deeper stays out')).toEqual(['Five routes in a city', 'Three in a village', 'deeper stays out'].slice(0, 2).concat('deeper stays out'));
    expect(pointsOf('# Plan\n\nWe show five routes. The rest stays the same.')).toEqual(['We show five routes.', 'The rest stays the same.']);
  });

  it('asks for other ways with the plan as something to read, and keeps only usable ones', async () => {
    let asked = '';
    const query: OneShot = async function* (p) {
      asked = p.prompt;
      yield { type: 'result', subtype: 'success', is_error: false, structured_output: { points: [{ what: 'Show four', good: 'Fits', bad: 'One less' }, { what: '', good: 'x', bad: 'y' }] } } as unknown as SDKMessage;
    };
    expect(await ways(query)('/f', 'THE PLAN', 'Show five')).toEqual([{ what: 'Show four', good: 'Fits', bad: 'One less' }]);
    expect(asked).toContain('THE PLAN');
  });

  it('tells the agent in a file, holds no yes, and counts in what was asked', async () => {
    const project = practiceProject(join(temp(), 'P'));
    const sent: SDKUserMessage[] = [];
    const asks: string[] = [];
    const real = practice(0);
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, notes: join(temp(), 'cairvio-pointed'),
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      compare: async (_p, _c, asked) => { asks.push(asked); return []; },
    });
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(JSON.stringify(s.view().question)); }, { timeout: 30_000, interval: 10 });
    s.say('/work 1');
    await until('reply');
    const point = pointsOf(s.plan)[0]!;
    // a drawing of an earlier plan is no yes to this one
    s.info.concepts = { drawing: 'd', plan: 'An earlier plan' };
    expect(() => s.drawn('v', [])).toThrow(/plan changed/);
    expect(sent).toHaveLength(1);
    delete s.info.concepts;
    s.instead('something that is not in the plan', 'x');
    expect(s.info.swaps).toBeUndefined();
    await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
    await vi.waitFor(() => { expect(asks.length).toBeGreaterThan(0); expect(s.view().question?.choices[0]?.key).toBe('done'); }, { timeout: 30_000 });
    s.info.said = 'older words';
    s.instead(point, 'Show four routes');
    expect(s.info.said).toBe('');
    await vi.waitFor(() => { expect(sent).toHaveLength(3); });
    const text = String(sent[2]!.message.content);
    expect(typed(text)).toBe(CHANGED);
    expect(text).not.toContain('Show four routes');
    expect(JSON.parse(readFileSync(/^- (.+)$/m.exec(text)![1]!, 'utf8'))).toEqual({ inThePlan: point, instead: 'Show four routes' });
    await vi.waitFor(() => { expect(asks.at(-1)).toContain(`Instead of “${point}”: Show four routes`); }, { timeout: 30_000 });
    s.close();
  });
});
