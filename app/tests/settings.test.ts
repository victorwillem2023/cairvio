import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, test, vi } from 'vitest';
import { askings, drawn, extrasIn, readWho, stillMissing } from '../src/engine/asking';
import { lookAtExtra, switchExtra } from '../src/engine/extras';
import { advise, listInUse, presetsFor } from '../src/engine/presets';
import type { Job } from '../src/shared/types';
import { giveSteps, hasOwnList, keepList, markReady, ownSetups, pickable, useSetup } from '../src/engine/roles';
import { modelName as model } from '../src/shared/agents';
import { readSettings, saidIn, saveRules } from '../src/engine/settings';
import { ownPackages } from '../src/engine/starting';
import { lookAtSwitch, switchOn } from '../src/engine/switchon';
import { ALWAYS, CHECKS } from '../src/shared/checks';

// Starting git and npm takes up to a second per call on Windows, and longer when other tests run beside it.
vi.setConfig({ testTimeout: 60_000 });

const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
function project(levels: string | null = '{\n  "phase": "prototype",\n  "checks": {\n    "size": "fail"\n  },\n  "process": {},\n  "reach": "direct"\n}\n') {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-settings-'));
  mkdirSync(join(dir, '.cairvio'));
  writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, checks: [{ name: 'spelling', command: 'x' }] }));
  writeFileSync(join(dir, '.cairvio/baseline.json'), JSON.stringify({ sizes: { a: 1, b: 2 }, cycles: ['x'] }));
  if (levels !== null) writeFileSync(join(dir, '.cairvio/levels.json'), levels);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'T'); git(dir, 'config', 'user.email', 't@example.invalid'); git(dir, 'config', 'core.autocrlf', 'false'); git(dir, 'config', 'core.hooksPath', '.git/hooks');
  git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'start');
  return dir;
}
const file = (dir: string) => readFileSync(join(dir, '.cairvio/levels.json'), 'utf8');

test('every check has everyday words', async () => {
  const s = (await readSettings(project()))!;
  expect(s.checks.filter((c) => !CHECKS[c])).toEqual(['spelling']); // the project's own one keeps its name
  expect(s.always.filter((a) => !ALWAYS[a])).toEqual([]);
  expect(s.known).toEqual({ size: 2, circles: 1 });
});

test('saving commits only the rules, and only what differs from the phase', async () => {
  const dir = project();
  writeFileSync(join(dir, 'other.txt'), 'mine'); git(dir, 'add', 'other.txt');
  const s = (await readSettings(dir))!;
  await saveRules(dir, { ...s.rules, phase: 'pilot', checks: { size: 'fail', untested: 'off' }, process: {} }, s.stamp);
  expect(JSON.parse(file(dir))).toEqual({ phase: 'pilot', checks: { size: 'fail', untested: 'off' }, reach: 'direct' });
  expect(git(dir, 'log', '-1', '--format=%s')).toBe('Settings: pilot phase, untested off');
  expect(git(dir, 'show', '--name-only', '--format=', 'HEAD')).toBe('.cairvio/levels.json');
  expect(git(dir, 'status', '--short')).toBe('A  other.txt');
});

test('a damaged file of Cairvio is told in plain words', async () => {
  const dir = project(null);
  writeFileSync(join(dir, 'cairvio.json'), '{ nope'); git(dir, 'commit', '-qam', 'broken');
  const cairvio = async () => { throw Error('Cairvio is already initialized here (cairvio.json exists).'); };
  expect((await lookAtSwitch(cairvio, dir, ['claude'])).why).toMatch(/cairvio\.json” is damaged/);
});

test('a first file is added, and nothing is committed when nothing changed', async () => {
  const dir = project(null);
  const s = (await readSettings(dir))!;
  expect(s.rules).toEqual({});
  await saveRules(dir, {}, s.stamp);
  expect(git(dir, 'rev-list', '--count', 'HEAD')).toBe('1');
  await saveRules(dir, { phase: 'prototype' }, s.stamp);
  expect(git(dir, 'show', '--name-only', '--format=%s', 'HEAD')).toBe('Settings: prototype phase\n\n.cairvio/levels.json');
});

test('it never writes over someone else, off main, or what Cairvio refuses', async () => {
  const dir = project();
  const s = (await readSettings(dir))!;
  await expect(saveRules(dir, { checks: { secrets: 'off' } }, s.stamp)).rejects.toThrow(/safety stop/);
  await expect(saveRules(dir, { checks: { size: 'maybe' as 'off' } }, s.stamp)).rejects.toThrow(/choice/);
  writeFileSync(join(dir, '.cairvio/levels.json'), '{ "phase": "production" }\n');
  await expect(saveRules(dir, { phase: 'pilot' }, s.stamp)).rejects.toThrow(/meanwhile/);
  expect(file(dir)).toBe('{ "phase": "production" }\n');
  git(dir, 'checkout', '-q', '-b', 'try-out');
  const now = (await readSettings(dir))!;
  expect(now.why).toMatch(/main branch/);
  await expect(saveRules(dir, { phase: 'pilot' }, now.stamp)).rejects.toThrow(/main branch/);
  // where GitHub says another branch is the main one, a branch called main isn't
  git(dir, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/try-out');
  expect((await readSettings(dir))!.why).toBeUndefined();
  git(dir, 'checkout', '-q', 'main');
  expect((await readSettings(dir))!.why).toMatch(/main branch/);
});

test('when git refuses, the file is as it was', async () => {
  for (const levels of [undefined, null]) {
    const dir = project(levels);
    const s = (await readSettings(dir))!;
    writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\necho "no thanks" >&2\nexit 1\n', { mode: 0o755 });
    await expect(saveRules(dir, { phase: 'pilot' }, s.stamp)).rejects.toThrow(/no thanks/);
    expect(git(dir, 'status', '--short')).toBe('');
  }
  // there, but not in git yet: git's own list goes back too
  const dir = project(null);
  writeFileSync(join(dir, '.cairvio/levels.json'), '{ "phase": "prototype" }\n');
  writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  await expect(saveRules(dir, { phase: 'pilot' }, (await readSettings(dir))!.stamp)).rejects.toThrow(/nothing changed/);
  expect(git(dir, 'status', '--short')).toBe('?? .cairvio/levels.json');
  expect(file(dir)).toBe('{ "phase": "prototype" }\n');
});

test('a project without Cairvio has no gate, and an old file still counts', async () => {
  expect(await readSettings(mkdtempSync(join(tmpdir(), 'cairvio-bare-')))).toBeNull();
  expect((await readSettings(project('{ "preset": "pilot" }')))!.rules).toEqual({ phase: 'pilot' });
  expect((await readSettings(project('{ "checks": { "nonsense": "off" } }')))!.why).toMatch(/doesn’t understand/);
  const odd = (await readSettings(project('{ "phase": "beta", "checks": { "size": "maybe", "docs": "off" } }')))!;
  expect(odd.rules).toEqual({ checks: { docs: 'off' } });
  expect(odd.why).toMatch(/doesn’t understand/);
  expect(saidIn({ checks: { size: 'fail' } }, { checks: {}, replies: 'technical' })).toBe('Settings: size as the phase says, how we work');
});

test('answers become a picture, from the real lines', () => {
  const weeks = drawn('weeks', 'Shipped per week (features on main, oldest first): W45 44, W46 77, W52 8\nStreak: 8 weeks in a row with something shipped\nHealth since');
  expect(weeks.blocks).toEqual([
    { kind: 'bars', title: 'Finished per week', rows: [{ label: 'Week 45', value: 44, says: '44' }, { label: 'Week 46', value: 77, says: '77' }, { label: 'Week 52', value: 8, says: '8' }] },
    { kind: 'list', rows: [{ text: '8 weeks in a row with something finished', tone: 'good' }] },
  ]);
  const cards = drawn('cards', '  small (82): typically 108 lines changed in 7 files, 0 days, 0 rounds with you, 100 k tokens new\n  large (20): typically 1284 lines changed in 28 files, 0 days, 1 round with you, 1768 k tokens new\n  bigger than they looked: #1098 (medium: 3590 lines); #1030 (small: 3737 lines, 0 rounds)');
  expect(cards.blocks[0]).toMatchObject({ rows: [{ label: 'Small', value: 108 }, { label: 'Large', value: 1284, says: '1284 lines in 28 files, from 20 cards' }] });
  expect(cards.blocks[1]).toMatchObject({ rows: [{ text: '#1098 looked medium', note: '3590 lines' }, { text: '#1030 looked small', note: '3737 lines' }] });
  const use = drawn('use', 'AI use in the last 7 days: 1.2 M tokens over 40 answers, 96% cached.\nBy model:\n  claude-opus-5-6: 1.1 M tokens (20 k written, 900 k read again from the cache), 30 answers\n  claude-haiku-5-5: 864 k tokens (1 k written, 0 read again from the cache), 10 answers\nBy command (the skill that answered):\n  work: 1 M tokens, 20 answers\nBy day:\n  2026-12-21: 12,345 tokens, 3 answers\n  2026-12-22: 1.2 M tokens, 37 answers');
  expect(use.blocks).toMatchObject([
    { title: 'Tokens by day', rows: [{ label: 'Monday', value: 12345, says: '12 thousand' }, { label: 'Tuesday', value: 1.2e6, says: '1.2 million' }] },
    { title: 'Tokens by model', rows: [{ label: 'Claude Opus 5.6', value: 1.1e6 }, { label: 'Claude Haiku 5.5', value: 864e3 }] },
    { title: 'Tokens by kind of work', rows: [{ label: 'Work on a card, from plan to push', value: 1e6 }] },
  ]);
  expect(drawn('ready', 'For the pilot phase, still missing:\n  - errors you get to see: the logger and docs/PRODUCTION.md\n  - something new').blocks).toEqual([{ kind: 'list', rows: [{ text: 'Hearing about it when something fails', tone: 'warn' }, { text: 'something new', tone: 'warn' }] }]);
  const lic = drawn('licences', '- Mapterhorn height tiles: allowed, per source (x): CC BY, CC0, credit "Mapterhorn"\n- Nominatim place search (public server): NOT allowed, ODbL 1.0; usage policy: at most 1\n- Waymarked Trails routes: not checked yet\n- www.google.com: takes no data (only links)\n  ! "Nominatim');
  expect(lic.blocks.map((b) => b.kind === 'list' && [b.title, b.rows.map((r) => r.text)])).toEqual([['You may not use this in an app for others', ['Nominatim place search (public server)']], ['Nobody read the rules of this yet', ['Waymarked Trails routes']], ['You may use this', ['Mapterhorn height tiles']]]);
  expect(drawn('health', 'files over 240 lines of work       9\nfunctions of 60 lines or more      73 (17 of 100 or more)\nfunctions copied word for word     7: src/a\nfolders over 25 files              5: x\ncode files                         1071, 91765 lines\ntest files                         300, 5 lines').blocks[0]).toMatchObject({ rows: [{ note: '9' }, { note: '73' }, { note: '7' }, { note: '5' }, { note: '1071', tone: 'plain' }, { note: '300' }] });
  expect(drawn('main', 'this computer: the guard is in place\nGitHub: not set. gh is not installed').blocks[0]).toMatchObject({ rows: [{ tone: 'good' }, { tone: 'warn' }] });
  const github = (says: string) => drawn('main', `this computer: no guard (run: x)\nGitHub: ${says}`).blocks[0];
  expect(github('main is not protected (run: cairvio protect)')).toMatchObject({ rows: [{ tone: 'warn' }, { tone: 'warn' }] });
  expect(github('main is protected already')).toMatchObject({ rows: [{ tone: 'warn' }, { tone: 'good' }] });
  expect(stillMissing(true, 'Nothing missing for the pilot phase.')).toEqual([]);
  expect(() => stillMissing(false, 'Error: no such file')).toThrow(/couldn’t say/);
  expect(() => stillMissing(true, 'Something new')).toThrow(/couldn’t say/);
  expect(extrasIn('[{"name":"ui","enabled":true,"what":"screens"},{"name":"brand-new","enabled":false,"what":"something new"}]')).toMatchObject([{ id: 'ui', name: 'Screens', on: true }, { id: 'brand-new', name: 'brand-new', about: 'something new', on: false }]);
  expect(() => extrasIn('Cairvio: No cairvio.json in this worktree.')).toThrow();
  expect(askings().map((a) => drawn(a.id, 'Something entirely new').blocks)).toEqual(askings().map(() => []));
});

test('who does what comes from the person’s own models', () => {
  const routes = [{ task: 'work', stage: null, model: 'claude-opus-5-6', agent: 'claude', effort: 'high' }, { task: 'build', stage: 'complexBuild', model: 'x' }, { task: 'build', stage: null, model: 'openai/gpt-5.5', agent: 'codex', effort: 'providerDefault' }];
  expect(readWho(JSON.stringify({ version: 1, profiles: [{ name: 'a', default: false, routes: [] }, { name: 'b', default: true, routes }] }))).toEqual([{ step: 'plan', model: 'Claude Opus 5.6', id: 'claude-opus-5-6', agent: 'claude', effort: 'high' }, { step: 'build', model: 'GPT 5.5', id: 'gpt-5.5', agent: 'codex' }, { step: 'hard', model: 'X', id: 'x' }]);
  expect(readWho(JSON.stringify({ profiles: [{ default: true, routes: [{ task: 'build', stage: null, model: 'm', effort: 'high' }, { task: 'build', stage: 'repair', model: 'm', effort: 'low' }] }] }))[0]!.also).toEqual(['M on another effort']);
  // a model that can't be used is not the same as none picked
  expect(readWho(JSON.stringify({ profiles: [{ default: true, routes: [{ task: 'ui', stage: null, error: 'No available model for own (profile legacy)' }, { task: 'build', stage: null, model: 'm' }] }] })).map((w) => [w.step, w.off])).toEqual([['design', true], ['build', undefined]]);
  expect(readWho('Cairvio: No models configured')).toEqual([]);
  expect(model('claude-haiku-5-5-20261001')).toBe('Claude Haiku 5.5');
});

describe('switching Cairvio on', () => {
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd, encoding: 'utf8' });
  /** A stand-in for the command: it says what it would add, and adds that. */
  const cairvio = async (cwd: string, args: string[]) => {
    // this one works in the person's own folder, and that is the real one here
    if (args[0] === 'computer') return '';
    if (cwd === homedir()) throw Error('a test never writes in the real home folder');
    if (args.includes('--found')) throw Error('Unsupported init option: --found'); // as one from before that question says
    if (args.includes('--dry-run')) return JSON.stringify({ corePaths: ['cairvio.json'], optInPaths: ['AGENTS.md'] });
    writeFileSync(join(cwd, 'cairvio.json'), '{}\n');
    writeFileSync(join(cwd, 'AGENTS.md'), 'mine\nCairvio\n');
    return '';
  };
  const folder = () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
    git(dir, 'init', '-q', '-b', 'main'); git(dir, 'config', 'user.name', 'T'); git(dir, 'config', 'user.email', 't@example.invalid');
    writeFileSync(join(dir, 'AGENTS.md'), 'mine\n');
    return dir;
  };

  it('commits only what it added, and leaves other work alone', async () => {
    const dir = folder();
    expect((await lookAtSwitch(cairvio, dir, ['claude'])).why).toMatch(/no first commit yet/);
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x');
    writeFileSync(join(dir, 'busy.ts'), 'half');
    expect(await lookAtSwitch(cairvio, dir, ['claude'])).toEqual({ files: [{ path: 'cairvio.json', there: false }, { path: 'AGENTS.md', there: true }, { path: '.cairvio/levels.json', there: false }] });
    const misses = async (cwd: string, args: string[]) => (args.includes('--dry-run') ? JSON.stringify({ corePaths: ['cairvio.json'], missing: ['tests', 'something new'], off: ['typecheck'] }) : cairvio(cwd, args));
    expect((await lookAtSwitch(misses, dir, ['claude'])).missing).toEqual(['There are no tests yet that Cairvio can run.']);
    await switchOn(cairvio, dir, ['claude'], 'pilot');
    expect(git(dir, 'show', '--format=%s', '--name-only', 'HEAD').trim().split('\n').filter(Boolean)).toEqual(['Switch Cairvio on', '.cairvio/levels.json', 'AGENTS.md', 'cairvio.json']);
    expect(git(dir, 'status', '--porcelain').trim()).toBe('?? busy.ts');
    expect(JSON.parse(readFileSync(join(dir, '.cairvio/levels.json'), 'utf8'))).toEqual({ phase: 'pilot' });
  });

  it('passes on what the person uses today, and only answers that were offered', async () => {
    const dir = folder();
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x');
    const q = (suggested: unknown, ...values: string[]) => ({ suggested, choices: values.map((value) => ({ value, name: value })) });
    const uses = { code: { value: 'github', name: 'GitHub' }, cards: q('cairvio', 'cairvio', 'github'), agents: q(['claude'], 'claude', 'codex', 'opencode'), checks: q('here', 'here', 'github') };
    const asked: string[] = [];
    const knows = async (cwd: string, args: string[]) => { if (args.includes('--found')) return JSON.stringify(uses); asked.push(args.join(' ')); return cairvio(cwd, args); };
    expect((await lookAtSwitch(knows, dir, ['claude', 'codex'])).uses).toEqual({ ...uses, own: ['claude', 'codex'], agents: { ...uses.agents, suggested: ['claude', 'codex'] } });
    await switchOn(knows, dir, ['claude'], 'pilot', { cards: 'github', agents: ['opencode', 'x --ci', 'codex'], checks: '& calc' });
    expect([asked[0], asked.at(-1)]).toEqual(['init --agents claude,codex --cards cairvio --checks here --agent-files computer --dry-run --json', 'init --agents claude,codex,opencode --cards github --checks here --agent-files computer']);
  });

  it('never drops the answers when it can’t look at the project again', async () => {
    const dir = folder();
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x');
    await expect(switchOn(cairvio, dir, ['claude'], 'pilot', { cards: 'github', agents: [], checks: 'here' })).rejects.toThrow(/answers can’t be used/);
    expect(existsSync(join(dir, 'cairvio.json'))).toBe(false);
  });

  it('keeps the questions open when one answer can’t be used, so it can be changed', async () => {
    const dir = folder();
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x');
    writeFileSync(join(dir, '.git/info/exclude'), 'cairvio.json\n');
    const q = { suggested: 'a', choices: [{ value: 'a', name: 'a' }] };
    const knows = async (cwd: string, args: string[]) => (args.includes('--found') ? JSON.stringify({ code: { value: 'here', name: 'x' }, cards: q, agents: { ...q, suggested: [] }, checks: q }) : cairvio(cwd, args));
    const look = await lookAtSwitch(knows, dir, ['claude']);
    expect([look.why, look.uses?.cards.suggested]).toEqual([expect.stringContaining('leave these files out'), 'a']);
  });

  it('changes nothing when a file it needs has open changes', async () => {
    const dir = folder();
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x');
    writeFileSync(join(dir, 'AGENTS.md'), 'half');
    await expect(switchOn(cairvio, dir, ['claude'], 'pilot')).rejects.toThrow(/aren’t committed: AGENTS\.md/);
    expect(readFileSync(join(dir, 'AGENTS.md'), 'utf8')).toBe('half');
  });

  it('stays away from another branch, a folder inside a project, and files git leaves out', async () => {
    const dir = folder();
    mkdirSync(join(dir, 'app'));
    writeFileSync(join(dir, 'app/a.ts'), '1');
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x');
    expect((await lookAtSwitch(cairvio, join(dir, 'app'), ['claude'])).why).toMatch(/folder inside a project/);
    git(dir, 'switch', '-qc', 'try-out');
    await expect(switchOn(cairvio, dir, ['claude'], 'pilot')).rejects.toThrow(/stand on “main”/);
    git(dir, 'switch', '-q', 'main');
    writeFileSync(join(dir, '.git/info/exclude'), 'cairvio.json\n');
    writeFileSync(join(dir, 'cairvio.json'), 'my own');
    await expect(switchOn(cairvio, dir, ['claude'], 'pilot')).rejects.toThrow(/leave these files out: cairvio\.json/);
    expect(readFileSync(join(dir, 'cairvio.json'), 'utf8')).toBe('my own');
  });

  it.runIf(process.platform === 'win32')('never runs a program of the project itself with that name', async () => {
    const dir = folder();
    writeFileSync(join(dir, 'npm.cmd'), '@echo ran> ran.txt\r\n');
    vi.stubEnv('NoDefaultCurrentDirectoryInExePath', undefined);
    try { await ownPackages(dir).catch(() => undefined); } finally { vi.unstubAllEnvs(); }
    expect(existsSync(join(dir, 'ran.txt'))).toBe(false);
  });
});

describe('who does what', () => {
  const giveStep = (f: string, step: Job, to: Parameters<typeof giveSteps>[1][Job], now: Parameters<typeof giveSteps>[2]) => giveSteps(f, { [step]: to }, now);
  const own = (doc: object | null) => { const f = join(mkdtempSync(join(tmpdir(), 'cairvio-roles-')), 'config.json'); if (doc) writeFileSync(f, JSON.stringify(doc)); return f; };
  const doc = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
  const opus = { agent: 'claude' as const, id: 'claude-opus-5-6' }, sonnet = { agent: 'claude' as const, id: 'claude-sonnet-5-6' }, gpt = { agent: 'codex' as const, id: 'gpt-5.5' };
  const base = () => ({
    schemaVersion: 1, reviewAgent: 'codex', models: { opus: { model: 'claude-opus-5-6', effort: 'high', agent: 'claude' }, fable: { model: 'claude-fable-5-2', effort: 'high', agent: 'claude' }, neon: { model: 'gemini-4-neon', effort: 'medium', agent: 'antigravity' } },
    assignments: { spec: 'opus', work: 'opus', build: 'opus', debug: 'opus', review: 'neon' }, overrides: { complexBuild: 'fable', repair: 'opus', independentReview: 'neon' },
  });

  test('a step gets its model, with what went along with it, and the rest stays', () => {
    const f = own(base());
    giveStep(f, 'build', sonnet, null);
    expect(doc(f)).toEqual({ ...base(), models: { ...base().models, 'claude-sonnet-5-6': { model: 'claude-sonnet-5-6', agent: 'claude', effort: 'providerDefault' } },
      assignments: { ...base().assignments, build: 'claude-sonnet-5-6', debug: 'claude-sonnet-5-6' }, overrides: { complexBuild: base().overrides.complexBuild, repair: 'claude-sonnet-5-6', independentReview: 'neon' } });
    // harder work is a choice of its own, and nobody does it when it is taken away
    giveStep(f, 'hard', opus, null);
    expect(doc(f).overrides).toMatchObject({ complexBuild: 'opus', repair: 'claude-sonnet-5-6' });
    giveStep(f, 'hard', null, null);
    expect(doc(f).overrides).not.toHaveProperty('complexBuild');
    giveStep(f, 'review', gpt, null);
    expect(doc(f)).toMatchObject({ assignments: { review: 'gpt-5-5' }, overrides: { independentReview: 'gpt-5-5' }, models: { 'gpt-5-5': { agent: 'codex' } } });
    giveStep(f, 'plan', null, null);
    expect(doc(f).assignments).toEqual({ build: 'claude-sonnet-5-6', debug: 'claude-sonnet-5-6', review: 'gpt-5-5' });
  });

  test('the first choice on a new computer also says who builds', () => {
    const f = own(null);
    giveStep(f, 'review', gpt, opus);
    expect(doc(f)).toMatchObject({ schemaVersion: 1, assignments: { build: 'claude-opus-5-6', review: 'gpt-5-5' } });
    giveStep(f, 'plan', { agent: 'pi', id: 'basalt/qwen4', local: true }, opus);
    expect(doc(f).models.qwen4).toEqual({ model: 'qwen4', agent: 'pi', pi: 'basalt/qwen4', effort: 'providerDefault', local: true });
  });

  test('a reviewer that was picked is the one that reviews, also when it builds', () => {
    const f = own(base());
    giveStep(f, 'review', opus, null);
    expect(doc(f)).toMatchObject({ assignments: { build: 'opus', review: 'opus' }, overrides: { independentReview: 'opus' } });
  });

  test('a file that can’t be read is left alone, and someone always builds', () => {
    const f = own(base()), was = readFileSync(f, 'utf8');
    expect(() => giveStep(f, 'build', null, null)).toThrow(/who builds/);
    expect(readFileSync(f, 'utf8')).toBe(was);
    writeFileSync(f, '{ broken');
    expect(() => giveStep(f, 'plan', opus, null)).toThrow(/can’t be read/);
    expect(readFileSync(f, 'utf8')).toBe('{ broken');
  });

  test('several setups become one list, and the others can still be picked', () => {
    const f = own({ ...base(), defaultProfile: 'a', profiles: { a: { assignments: { spec: 'fable' } }, b: { assignments: { spec: 'neon' }, retry: { maxRetries: 1, maxMinutes: 5 } } } });
    const was = readFileSync(f, 'utf8');
    expect(ownSetups(f).map((p) => [p.name, p.steps.find((s) => s.step === 'plan')?.id])).toEqual([['b', 'gemini-4-neon']]);
    expect(readFileSync(f, 'utf8')).toBe(was);
    giveStep(f, 'design', sonnet, null);
    expect(doc(f)).toMatchObject({ assignments: { spec: 'fable', work: 'opus', ui: 'claude-sonnet-5-6' } });
    expect([doc(f).profiles, doc(f).defaultProfile]).toEqual([undefined, undefined]);
    expect(ownSetups(f).map((p) => p.name)).toEqual(['a', 'b']);
    useSetup(f, 'own b');
    expect(doc(f)).toMatchObject({ assignments: { spec: 'neon', build: 'opus' }, retry: { maxRetries: 1 } });
    expect(doc(f).profiles).toBeUndefined();
    useSetup(f, 'own a');
    expect(doc(f).assignments).toEqual({ ...base().assignments, spec: 'fable' });
    // a model that was changed since comes back as it was
    writeFileSync(f, JSON.stringify({ ...doc(f), models: { ...doc(f).models, neon: { ...base().models.neon, model: 'gemini-4-carbon' } } }));
    useSetup(f, 'own b');
    expect(doc(f).models.neon.model).toBe('gemini-4-neon');
    useSetup(f, 'own a');
    expect(doc(f).retry).toBeUndefined();
    expect(() => useSetup(f, 'own c')).toThrow(/isn’t there/);
  });

  test('what an agent takes itself can be picked too', () => {
    expect(pickable(own(null), ['claude'], () => [{ value: 'default', name: 'Default', about: '', full: 'claude-opus-5-6[1m]' }, { value: 'sonnet', name: 'Sonnet', about: '', full: 'claude-sonnet-5-6' }]).map((m) => m.name)).toEqual(['Claude Opus 5.6', 'Claude Sonnet 5.6']);
  });

  test('a list someone made is kept before a ready one takes its place, once', () => {
    const f = own(base());
    keepList(f, '24 December'); keepList(f, '24 December');
    expect(ownSetups(f).map((p) => p.name)).toEqual(['Yours of 24 December']);
    giveSteps(f, { plan: sonnet, build: sonnet, review: opus, small: sonnet }, null);
    keepList(f, '24 December');
    expect(ownSetups(f).map((p) => p.name)).toEqual(['Yours of 24 December', 'Yours of 24 December, 2']);
    useSetup(f, 'own Yours of 24 December');
    expect(doc(f)).toMatchObject({ assignments: base().assignments, overrides: base().overrides });
    keepList(f, '25 December');
    expect(ownSetups(f)).toHaveLength(2);
  });

  test('limits for models on this computer don’t stop an older list from coming back', () => {
    const f = own({ ...base(), defaultProfile: 'cloud', profiles: { cloud: {}, local: { localCoding: { maxEffort: 'high', maxOutputTokens: 4096 } } } });
    giveStep(f, 'small', { agent: 'pi', id: 'basalt/qwen4', local: true }, null);
    useSetup(f, 'own local');
    expect(doc(f).localCoding).toEqual({ maxEffort: 'high', maxOutputTokens: 4096 });
  });

  test('old lists stay when their file can’t be read, and nothing is written over it', () => {
    const f = own({ ...base(), defaultProfile: 'a', profiles: { a: {}, b: {} } }), beside = join(f, '../config.setups.json'), was = readFileSync(f, 'utf8');
    writeFileSync(beside, '{ "profiles": {}, }');
    expect(() => giveStep(f, 'plan', sonnet, null)).toThrow(/config\.setups\.json/);
    expect([readFileSync(beside, 'utf8'), readFileSync(f, 'utf8')]).toEqual(['{ "profiles": {}, }', was]);
  });

  test('only what was changed after a ready list is kept, also when just the effort was', () => {
    const f = own(null);
    giveSteps(f, { plan: opus, build: sonnet, review: opus }, null); markReady(f);
    keepList(f, '24 December');
    expect(ownSetups(f)).toEqual([]);
    const d = doc(f); d.models['claude-opus-5-6'].effort = 'low'; writeFileSync(f, JSON.stringify(d));
    keepList(f, '24 December');
    expect(ownSetups(f)).toHaveLength(1);
  });

  test('a step keeps its own way of using a model, and a role that hardly thinks isn’t taken for another', () => {
    const f = own({ ...base(), models: { ...base().models, quick: { model: 'claude-opus-5-6', effort: 'low', agent: 'claude' } }, assignments: { ...base().assignments, docs: 'quick' } });
    giveSteps(f, { review: opus, small: opus }, null);
    expect(doc(f).assignments).toMatchObject({ review: 'opus', next: 'quick' });
    giveStep(f, 'small', opus, null);
    expect(doc(f).assignments.next).toBe('quick');
    giveSteps(f, { small: opus }, null, true);
    expect(doc(f).assignments.next).toBe('opus');
    const g = own({ models: { quick: { model: 'claude-opus-5-6', effort: 'low', agent: 'claude' } }, assignments: { build: 'quick' } });
    giveStep(g, 'plan', opus, null);
    expect(doc(g).assignments).toMatchObject({ spec: 'claude-opus-5-6', build: 'quick' });
  });

  test('Claude and empty setups work from the start', () => {
    expect(pickable(own(null), ['claude'], () => []).map((m) => m.name)).toEqual(['Claude Opus 5.6', 'Claude Sonnet 5.6', 'Claude Haiku 5.5']);
    const f = own({ profiles: {} });
    giveStep(f, 'build', opus, null);
    expect(doc(f).assignments.build).toBe('claude-opus-5-6');
  });

  test('a setup that isn’t right stops nothing', () => {
    expect(ownSetups(own({ ...base(), profiles: { x: {}, y: null } }))).toBeInstanceOf(Array);
  });

  test('a new computer has no list of its own yet', () => {
    expect(hasOwnList(own(base()))).toBe(true);
    const f = own(null);
    expect(hasOwnList(f)).toBe(false);
    giveStep(f, 'plan', gpt, opus);
    expect(hasOwnList(f)).toBe(true);
  });

  test('the ready lists fit what someone pays for, and the advice fits the project', () => {
    const m = (agent: 'claude' | 'codex' | 'pi', id: string) => ({ agent, id, name: id });
    const can = [m('claude', 'claude-opus-5-6'), m('claude', 'claude-sonnet-5-6'), m('claude', 'claude-haiku-5-5'), m('codex', 'gpt-5.5'), m('codex', 'gpt-5.5-mini'), m('pi', 'basalt/qwen4')];
    const local = (x: { agent: string }) => x.agent === 'pi';
    const of = (l: ReturnType<typeof presetsFor>, id: string) => Object.fromEntries(l.find((p) => p.id === id)!.steps.map((s) => [s.step, s.id]));
    const both = presetsFor({ claude: 'normal', codex: 'normal' }, can, local);
    expect(both.map((p) => p.id)).toEqual(['best', 'balanced', 'saving']);
    expect(of(both, 'balanced')).toEqual({ plan: 'claude-opus-5-6', design: 'claude-opus-5-6', hard: 'claude-opus-5-6', build: 'claude-sonnet-5-6', review: 'gpt-5.5', small: 'claude-haiku-5-5' });
    expect(of(presetsFor({ claude: 'normal', codex: 'large' }, can, local), 'best').plan).toBe('gpt-5.5');
    expect(of(presetsFor({ claude: 'normal', local: 'normal' }, can, local), 'local')).toMatchObject({ plan: 'claude-opus-5-6', build: 'basalt/qwen4' });
    // creative work stays with the strongest, also where the code goes to a lighter one
    for (const p of presetsFor({ claude: 'normal', local: 'normal' }, can, local)) expect(of([p], p.id).design).toBe('claude-opus-5-6');
    expect(of(presetsFor({ claude: 'normal' }, can, local), 'saving')).toMatchObject({ plan: 'claude-sonnet-5-6', build: 'claude-sonnet-5-6' });
    // whatever is paid for, the strongest reviews
    for (const p of presetsFor({ claude: 'normal' }, can, local)) expect(of([p], p.id).review).toBe('claude-opus-5-6');
    expect(presetsFor({}, can, local)).toEqual([]);
    expect([advise(both, { claude: 'normal' }, 'prototype', 20)?.id, advise(both, { claude: 'normal' }, 'prototype', 4000)?.id, advise(both, { claude: 'large' }, 'production', 20)?.id, advise(both, { claude: 'normal' }, 'production', 20)?.id, advise([], {}, 'pilot', 1)]).toEqual(['saving', 'balanced', 'best', 'balanced', null]);
    // the list that was filled in is recognised afterwards
    const f = own(null);
    giveSteps(f, Object.fromEntries(both[1]!.steps.map((s) => [s.step, s])), null);
    expect(doc(f).assignments).toMatchObject({ next: 'claude-haiku-5-5', arch: 'claude-opus-5-6', debug: 'claude-sonnet-5-6' });
    expect(listInUse(both, both[1]!.steps.map((s) => ({ step: s.step, model: s.name, id: s.id, agent: s.agent })))).toBe('balanced');
  });

  test('the choice holds what each agent offers and what the settings name, once', () => {
    const all = pickable(own(base()), ['claude', 'antigravity'], (a) => (a === 'claude' ? [{ value: 'default', name: 'Default', about: '' }, { value: 'opus', name: 'Opus', about: '', full: 'claude-opus-5-6[1m]' }] : []));
    expect(all.map((m) => m.id)).toEqual(['claude-opus-5-6', 'claude-fable-5-2', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-4-helium', 'gemini-4-hydrogen']);
    expect(all[0]!.name).toBe('Claude Opus 5.6');
  });
});

describe('switching an extra', () => {
  const kit = async (cwd: string, args: string[]) => execFileSync(process.execPath, [join(import.meta.dirname, '../../bin/cairvio.mjs'), ...args], { cwd, encoding: 'utf8' });
  const ready = () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-extra-'));
    git(dir, 'init', '-q', '-b', 'main'); git(dir, 'config', 'user.name', 'T'); git(dir, 'config', 'user.email', 't@example.invalid'); git(dir, 'config', 'core.autocrlf', 'false');
    writeFileSync(join(dir, 'package.json'), '{\n  "name": "x"\n}\n');
    execFileSync(process.execPath, [join(import.meta.dirname, '../../bin/cairvio.mjs'), 'init', '--agents', 'claude'], { cwd: dir });
    git(dir, 'config', 'core.hooksPath', '.git/hooks');
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'start');
    return dir;
  };
  test('makes one commit with only its own files, and shows them first', async () => {
    const dir = ready(), before = git(dir, 'rev-parse', 'HEAD');
    writeFileSync(join(dir, 'mine.txt'), 'x');
    const on = !JSON.parse(readFileSync(join(dir, 'cairvio.json'), 'utf8')).modules.includes('map');
    const { files, why } = await lookAtExtra(kit, dir, 'map', on);
    expect(why).toBeUndefined();
    expect(files).toContain('cairvio.json');
    expect(git(dir, 'rev-parse', 'HEAD')).toBe(before);
    await switchExtra(kit, dir, 'map', 'App map', on);
    expect(git(dir, 'show', '--name-only', '--format=%s', 'HEAD')).toContain(`Switch “App map” ${on ? 'on' : 'off'}`);
    expect(git(dir, 'status', '--short')).toBe('?? mine.txt');
  });
  test('leaves what stands ready alone when git keeps none of its files, and an older Cairvio gets a plain answer', async () => {
    const dir = ready(), before = git(dir, 'rev-parse', 'HEAD');
    writeFileSync(join(dir, 'mine.txt'), 'x'); git(dir, 'add', 'mine.txt');
    const answers = async (_: string, args: string[]) => (args.includes('--dry-run') ? '{"files":["left.txt"]}' : '');
    writeFileSync(join(dir, '.git/info/exclude'), 'left.txt\n');
    await switchExtra(answers, dir, 'map', 'App map', true);
    expect(git(dir, 'rev-parse', 'HEAD')).toBe(before);
    expect((await lookAtExtra(async () => '{"changed":2}', dir, 'map', true)).why).toMatch(/older Cairvio/);
  });
  test('puts everything back when git says no, and never mixes in what isn’t committed', async () => {
    const dir = ready(), was = readFileSync(join(dir, 'cairvio.json'), 'utf8');
    const on = !JSON.parse(was).modules.includes('map');
    writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    await expect(switchExtra(kit, dir, 'map', 'App map', on)).rejects.toThrow(/Nothing was changed/);
    expect(git(dir, 'status', '--short')).toBe('');
    // git knows nothing of a file it was told to leave out, and that one comes back too
    git(dir, 'rm', '-q', '--cached', 'package.json'); writeFileSync(join(dir, '.git/info/exclude'), 'package.json\n'); git(dir, 'commit', '-qnm', 'left out');
    const pack = readFileSync(join(dir, 'package.json'), 'utf8');
    await expect(switchExtra(kit, dir, 'ui', 'Screens', !JSON.parse(was).modules.includes('ui'))).rejects.toThrow(/Nothing was changed/);
    expect([readFileSync(join(dir, 'cairvio.json'), 'utf8'), readFileSync(join(dir, 'package.json'), 'utf8')]).toEqual([was, pack]);
    writeFileSync(join(dir, 'cairvio.json'), `${was}\n`);
    expect((await lookAtExtra(kit, dir, 'map', on)).why).toMatch(/aren’t committed/);
  });
});
