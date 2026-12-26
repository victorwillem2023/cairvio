import { understand, type Scene } from '../src/shared/spoken';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mapPrompt } from '../src/engine/mapink';
import { makePart } from '../src/engine/partpages';
import { readPieces } from '../src/engine/rounds';
import { canGoBack, changeTeam, readTeam, soundsIn } from '../src/engine/team';
import { handleTeam } from '../src/main/team';
import { kindsOf } from '../src/shared/partmap';
import { askedFirst, calledIn, FIRST_TEAM, helperIn, helperName, here, rolesNow } from '../src/shared/roles';
import { laterKey, missing, TEAM_FILE } from '../src/shared/team';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio team ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const own = (name: string, does = 'Walks through it', after?: string[]) => changeTeam(dir, { own: { name, does, ...(after ? { after } : {}) } }).at(-1)!;
const put = (text: string) => { mkdirSync(join(dir, '.cairvio'), { recursive: true }); writeFileSync(join(dir, TEAM_FILE), text); };

describe('the team in the project', () => {
  it('is everybody until something changes, and then stands in the project', () => {
    expect(readTeam(dir)).toEqual(FIRST_TEAM);
    const m = own('Level tester', 'Walks every level', ['town']);
    expect(m).toEqual({ id: 'own-level-tester', name: 'Level tester', does: 'Walks every level', after: ['town'] });
    expect(JSON.parse(readFileSync(join(dir, TEAM_FILE), 'utf8')).agents).toHaveLength(6);
    expect(here(readTeam(dir)).map((x) => x.id)).toContain('own-level-tester');
  });
  it('keeps the maker, one agent for each part, and no name twice', () => {
    expect(() => changeTeam(dir, { out: 'maker' })).toThrow(/maker stays/);
    own('Tester', 'x', ['town']);
    for (const part of ['town', 'sea']) changeTeam(dir, { part, by: 'doubter', on: true });
    expect(readTeam(dir).filter((m) => m.after.length).map((m) => m.id)).toEqual(['doubter']);
    for (const name of ['tester', 'Doubter', 'Player', 'Critic', 'engineer', ' ']) expect(() => own(name)).toThrow();
    expect(() => own('Somebody', '')).toThrow(/what it does/);
  });
  it('takes the last change back, but not over a change from somewhere else', () => {
    changeTeam(dir, { part: 'town', by: 'seller', on: true });
    changeTeam(dir, { out: 'seller' });
    expect(here(readTeam(dir)).some((m) => m.id === 'seller')).toBe(false);
    const nth = canGoBack(dir)!;
    expect(() => changeTeam(dir, { back: nth - 1 })).toThrow(/after that/);
    changeTeam(dir, { back: nth });
    expect(readTeam(dir).find((m) => m.id === 'seller')).toEqual({ id: 'seller', after: ['town'] });
    changeTeam(dir, { out: 'seller' });
    const last = canGoBack(dir)!;
    put('{ "agents": [] }');
    expect(() => changeTeam(dir, { back: last })).toThrow(/after that/);
  });
  it('keeps the name of who left, and gives it to nobody else', () => {
    const { id } = own('Tester');
    changeTeam(dir, { out: id });
    expect(helperName(id, true, readTeam(dir))).toBe('Tester');
    expect(own('Tester').id).toBe('own-tester-2');
    changeTeam(dir, { back: canGoBack(dir)! });
    expect(readTeam(dir).find((m) => m.id === 'own-tester-2')).toMatchObject({ name: 'Tester', gone: true });
    changeTeam(dir, { out: 'user' });
    expect(changeTeam(dir, { add: 'user' }).at(-1)).toEqual({ id: 'user', after: [] });
  });
  it('drops what has no right shape, and is never written over when it can’t be read', () => {
    put('{ "agents": [{ "id": "own-x" }, { "id": "boss" }, { "id": "own-y", "name": "Y", "does": "z", "after": [1, "a", "a"], "how": "x" }, { "id": "own-y", "name": "Again" }] }');
    expect(readTeam(dir)).toEqual([{ id: 'maker', after: [] }, { id: 'own-y', name: 'Y', does: 'z', after: ['a'] }]);
    changeTeam(dir, { set: 'maker', how: 'quick' });
    expect(readFileSync(join(dir, TEAM_FILE), 'utf8')).toMatch(/boss[^]*Again/);
    put('{ oops');
    expect(() => readTeam(dir)).toThrow(/can’t read your team/);
    expect(() => own('Tester')).toThrow(/can’t read your team/);
    expect(readFileSync(join(dir, TEAM_FILE), 'utf8')).toBe('{ oops');
  });
  it('is not written where nothing may be written', async () => {
    const run = new Map<string, (...a: never[]) => unknown>();
    handleTeam((name, f) => { run.set(name, f as never); }, { known: (p) => p, mayChange: () => { throw Error('Not here.'); } });
    expect(() => run.get('team-change')!(dir as never, { out: 'seller' } as never)).toThrow('Not here.');
    expect(await run.get('team-get')!(dir as never)).toMatchObject({ team: FIRST_TEAM, sounds: 0 });
  });
});

describe('calling somebody of the team', () => {
  it('hears a role the person made up, also with odd letters, and nobody who left', () => {
    own('Tester (night)');
    const team = changeTeam(dir, { out: 'seller' });
    expect(calledIn('tester (night), is it dark?', team)).toEqual({ role: 'own-tester-night', words: 'is it dark?' });
    expect(calledIn('Salesman, a pitch', team)).toBeNull();
    expect(rolesNow(true, team).map((r) => r.name)).toEqual(['Maker', 'Dreamer', 'Player', 'Doubter', 'Tester (night)']);
  });
  it('goes to who looks after the part, or else to the maker', () => {
    const { id } = own('Theo', 'x', ['town']), team = readTeam(dir);
    expect(askedFirst(['sea', 'town'], team)).toBe(id);
    expect(askedFirst(['sea'], team)).toBe('maker');
    expect([helperIn(id, true, team), helperIn('maker', true, team)]).toEqual(['Theo', 'the maker']);
  });
  it('tells the agent what the person wrote about it, and which parts are its own', () => {
    makePart(dir, { kind: 'place', name: 'Town' });
    const { id } = own('Tester', 'Walks every level', ['town', 'gone']), { pieces } = readPieces(dir);
    const prompt = mapPrompt({ project: dir, team: readTeam(dir), by: id, pieces, kinds: kindsOf(true), game: true, others: [], mark: { id: 'm', on: ['town'], layer: '', at: [0, 0], near: [], said: [], no: [] } }, '');
    expect(prompt).toContain('Here you are Tester. The person made up this role. What you do: Walks every level. You look after these parts: Town.');
  });
});

describe('calling them out loud', () => {
  const scene: Scene = { things: [{ id: 'town', name: 'Town' }], places: [], picked: [], last: [], roles: rolesNow(true, [...FIRST_TEAM, ...['Level designer', 'Sound designer', 'Night shift tester'].map((name) => ({ id: `own-${name.toLowerCase().replaceAll(' ', '-')}` as const, name, does: 'x', after: [] }))]) };
  const who = (t: string) => { const h = understand(t, scene); return h.is === 'do' && h.all[0]!.do === 'call' ? [h.all[0]!.role, h.all[0]!.text] : h.is; };
  it('takes the whole name, however long, and not one word of it', () => {
    expect(who('Level designer, look at the town')[0]).toBe('own-level-designer');
    expect(who('ask the night shift tester to look at the town')).toEqual(['own-night-shift-tester', 'Look at the town']);
    expect(who('Night shift tester, look at the town')[0]).toBe('own-night-shift-tester');
    for (const t of ['Level is too hard', 'Sound is missing in the town', 'Designer, look at the town']) expect(typeof who(t)).toBe('string');
    expect(who('Salesman, please help me with a pitch')[0]).toBe('seller');
  });
});

describe('who a project could use', () => {
  const pieces = (n: number, kind: string) => { for (let i = 0; i < n; i++) makePart(dir, { kind, name: `${kind} ${i}` }); return readPieces(dir).pieces; };
  it('comes from what is in it, and goes when somebody looks after that', () => {
    expect(missing({ pieces: pieces(3, 'place'), sounds: 5, game: true, team: FIRST_TEAM })).toEqual([]);
    const all = pieces(4, 'place');
    expect(missing({ pieces: all, sounds: 14, game: true, team: FIRST_TEAM }).map((m) => [m.role, m.after.length])).toEqual([['sound', 0], ['levels', 7]]);
    let team = FIRST_TEAM;
    for (const p of all) team = changeTeam(dir, { part: p.key, by: 'doubter', on: true });
    expect(missing({ pieces: all, sounds: 0, game: true, team })).toEqual([]);
  });
  it('doesn’t come back for one more, and does for many more', () => {
    const asks = (sounds: number, then: number) => missing({ pieces: [], sounds, game: true, team: FIRST_TEAM, later: { [laterKey('sound')]: String(then) } }).length;
    expect([asks(8, 7), asks(7, 8), asks(16, 15), asks(16, 8)]).toEqual([0, 0, 0, 1]);
    own('Audio person');
    expect(missing({ pieces: [], sounds: 20, game: true, team: readTeam(dir) })).toEqual([]);
  });
  it('counts the sounds git knows, and those that are new', async () => {
    expect(await soundsIn(dir)).toBe(0);
    execFileSync('git', ['init', '-q'], { cwd: dir });
    for (const f of ['a.ogg', 'b.WAV', 'c.txt', 'old.mp3', '.gitignore']) writeFileSync(join(dir, f), f === '.gitignore' ? 'old.mp3' : '');
    expect(await soundsIn(dir)).toBe(2);
  });
});
