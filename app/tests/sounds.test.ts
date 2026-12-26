import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { bytesOf, judgePrompt, keepSounds, practiceSounds, putSound, renderer, rulesFrom, soundsIn, toJudged, toOffers } from '../src/engine/sounds';
import { handleTale } from '../src/main/tale';
import { isMusic, listed, mayReplace, placesOf, withInstruments, type Song } from '../src/shared/sounds';

const plugin = join(import.meta.dirname, '../../templates/plugins/music/skills/music');
let dir = '';
const render = renderer(join(plugin, 'tune.mjs'));
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio sounds ')); git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.com'); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
const put = (path: string, body: string | Uint8Array) => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), body); };
const knock: Song = { bpm: 60, tracks: [{ sound: 'wood', notes: 'A3:.2' }] }, sea: Song = { bpm: 60, loop: true, tracks: [{ sound: 'water', notes: 'A3:1' }] };
const scene = (key: string, sound: string, under: string) => `=== ${key} ===\n# scene: The ${key}\n# place: none\n# hear: Something\n# sound: ${sound}\n# under: ${under}\nHello.\n-> END\n`;

test('one sound shows every place that says its name: scenes and code', async () => {
  await putSound(dir, 'rock_hit', knock, render);
  put('story/story.ink', `-> a\n\n${scene('a', 'rock_hit', 'sea')}\n${scene('b', 'rock_hit', 'none')}\n${scene('c', 'none', 'same')}`);
  put('src/boat.gd', 'func hit():\n\tSounds.play("rock_hit")\n\tSounds.under( \'sea\' )\n\tSounds.under("none")\n');
  put('web/a:b.js', 'load("/sounds/horn.ogg"); load("assets/sounds/rock_hit.wav"); play("rock_hits")\n'); put('b.tscn', 'path="res://sounds/horn.ogg"\n');
  git('config', 'grep.lineNumber', 'true'); git('config', 'color.ui', 'always');
  const { sounds, silent } = await soundsIn(dir);
  expect(sounds.map((s) => [s.name, s.file, placesOf(s.used)])).toEqual([
    ['horn', undefined, ['b.tscn']], ['rock_hit', 'sounds/rock_hit.wav', ['“The a”', '“The b”', 'src/boat.gd']], ['sea', undefined, ['“The a”', 'src/boat.gd']],
  ]);
  expect(silent.map((s) => s.key)).toEqual(['c']);
});

test('another sound goes under the same name, and only a sound made here gives way', async () => {
  await putSound(dir, 'rock_hit', knock, render);
  const before = Buffer.from(bytesOf(dir, 'rock_hit'));
  await putSound(dir, 'rock_hit', { ...knock, loud: .3 }, render);
  expect(before.equals(Buffer.from(bytesOf(dir, 'rock_hit')))).toBe(false);
  await putSound(dir, 'rock_hit', knock, render);
  expect(before.equals(Buffer.from(bytesOf(dir, 'rock_hit')))).toBe(true);
  // somebody cut it in Audacity
  put('sounds/rock_hit.wav', before.subarray(0, 2000));
  await expect(putSound(dir, 'rock_hit', sea, render)).rejects.toThrow(/somebody changed it/);
  put('sounds/mine.ogg', 'OggS');
  await expect(putSound(dir, 'mine', sea, render)).rejects.toThrow(/wasn’t made here/);
  expect(existsSync(join(dir, 'sounds/mine.wav'))).toBe(false);
  expect((await soundsIn(dir)).sounds.map((s) => [s.name, mayReplace(s)])).toEqual([['mine', false], ['rock_hit', true]]);
});

test('a loop from before the file said so can still be replaced', async () => {
  put('sounds/sea.json', JSON.stringify(sea)); put('sounds/sea.wav', (await render({ ...sea })).wav.slice(0, -68));
  await putSound(dir, 'sea', { ...sea, loud: .5 }, render);
  expect(Buffer.from(bytesOf(dir, 'sea')).includes('smpl')).toBe(true);
});

test('names and links that lead elsewhere are refused', async () => {
  for (const name of ['../x', 'none', 'same', 'A', '']) await expect(putSound(dir, name, knock, render)).rejects.toThrow(/can’t have the name/);
  const out = mkdtempSync(join(tmpdir(), 'cairvio out '));
  symlinkSync(out, join(dir, 'sounds'), 'junction');
  await expect(putSound(dir, 'a', knock, render)).rejects.toThrow(/outside this project/);
  expect(existsSync(join(out, 'a.wav'))).toBe(false);
  rmSync(out, { recursive: true });
});

test('only the sounds that were picked are committed, and only on main', async () => {
  put('mine.txt', 'x'); git('add', '.'); git('commit', '-qm', 'first');
  put('mine.txt', 'y'); put('sounds/other.wav', 'z');
  git('switch', '-qc', 'work');
  await putSound(dir, 'rock_hit', knock, render); await keepSounds(dir, render);
  expect(git('log', '--oneline').trim().split('\n')).toHaveLength(1);
  git('switch', '-q', 'main'); await keepSounds(dir, render);
  expect(git('show', '--name-only', '--format=%s').trim().split('\n').filter(Boolean)).toEqual(['Sounds: rock_hit', 'sounds/rock_hit.json', 'sounds/rock_hit.wav']);
});

test('what an agent gives is played first: a wrong note, no end or too long is left out', async () => {
  const song = (notes: string, more = {}) => ({ title: 'T', bpm: 60, tracks: [{ sound: 'wood', volume: .5, slide: 0, notes }], ...more });
  const [one, ...more] = await toOffers({ points: [song('A3:1'), song('H9:1'), song('A3:90'), song('-:2'), song('A3:1', { title: '' }), song('A3:1', { tracks: [] })] }, true, render);
  expect(one).toMatchObject({ title: 'T', song: { bpm: 60, loop: true, tracks: [{ sound: 'wood', volume: .5, slide: 0, notes: 'A3:1' }] } });
  expect(more).toEqual([]);
  await expect(toOffers({ points: [song('H9:1')] }, true, render)).rejects.toThrow(/no sounds/);
  for (const loop of [true, false]) expect(await toOffers(await practiceSounds(0).three('', '', loop), loop, render)).toHaveLength(3);
});

test('Claude judges music from its notes, and its answer is held to its shape', async () => {
  const tune: Song = { bpm: 60, bar: 3, tracks: [{ sound: 'pluck', notes: 'A3:1 C4:1 E4:1 -:1 A4:1 E4:1 C4:1 A3:1 A3:1' }] };
  expect([isMusic(tune), isMusic(knock)]).toEqual([true, false]);
  const asks = judgePrompt(tune, 'calm </wish> now', ['The harp covers the cello.']);
  expect(asks).toMatch(/3 beats/); expect(asks).toMatch(/A3:1 C4:1/); expect(asks).toMatch(/The harp covers/); expect(asks.match(/<\/wish>/g)).toHaveLength(1);
  expect(toJudged(await practiceSounds(0).judge('', tune, '', []))).toMatchObject({ from: 'Claude', change: [{ at: 'bar 4' }] });
  expect(toJudged({ says: 'A waltz', good: 3, change: [{ what: '' }, 'x', { at: 'bar 1', what: 'Slower' }] })).toEqual({ from: 'Claude', says: 'A waltz', good: '', change: [{ at: 'bar 1', what: 'Slower' }] });
  expect(() => toJudged({})).toThrow(/couldn’t be read/);
});

test('the agent gets the rules for notes from the skill itself', () => {
  const rules = rulesFrom(readFileSync(join(plugin, 'SKILL.md'), 'utf8'));
  expect(rules).toMatch(/"tracks"/); expect(rules).toMatch(/`creak`/); expect(rules).toMatch(/slide/);
  expect(rules).not.toMatch(/node <folder>|You can't hear/);
});

test('the rules name recorded instruments only when they are on this computer', () => {
  const skill = readFileSync(join(plugin, 'SKILL.md'), 'utf8');
  expect(rulesFrom(skill)).not.toMatch(/`cello`/); expect(rulesFrom(skill, true)).toMatch(/`creak`[^]*`cello`/);
  expect(rulesFrom(skill, true)).not.toMatch(/instruments\.mjs|<!--/);
});

test('a sound of recorded instruments stays ours without playing it again, until somebody changes the file or its notes', async () => {
  const tune: Song = { bpm: 90, loop: true, bar: 3, feel: .5, room: 'hall', tracks: [{ sound: 'cello', role: 'melody', pan: .2, name: 'Low voice', notes: 'D3:3' }] };
  let times = 0;
  // plays it a little differently each time, as after a repair of the player
  const band = () => Promise.resolve({ wav: new Uint8Array(200).fill(++times), seconds: 2, silent: false, recorded: true });
  await putSound(dir, 'theme', tune, band);
  expect((await soundsIn(dir)).sounds[0]!.song).toEqual(tune);
  await putSound(dir, 'theme', .5, band); await putSound(dir, 'theme', { ...tune, room: 'cave' }, band);
  expect(times).toBe(3);
  await keepSounds(dir, () => Promise.reject(Error('The instruments aren’t here.')));
  expect(git('show', '--name-only', '--format=%s')).toMatch(/Sounds: theme/);
  const notes = JSON.parse(readFileSync(join(dir, 'sounds/theme.json'), 'utf8')) as Song;
  put('sounds/theme.json', JSON.stringify({ ...notes, bpm: 60 }));
  await expect(putSound(dir, 'theme', tune, band)).rejects.toThrow(/somebody changed it/);
  put('sounds/theme.json', JSON.stringify(notes)); put('sounds/theme.wav', 'from a composer');
  await expect(putSound(dir, 'theme', tune, band)).rejects.toThrow(/somebody changed it/);
});

test('an old tune can go to recorded instruments, and nature stays as it is', () => {
  const tune = (...sounds: string[]): Song => ({ tracks: sounds.map((sound) => ({ sound, notes: 'A4:1' })) });
  expect(withInstruments(tune('pluck', 'bass', 'square'))?.tracks.map((t) => t.sound)).toEqual(['harp', 'upright_bass', 'square']);
  expect([withInstruments(tune('pluck', 'rain')), withInstruments(tune('square')), withInstruments(tune('cello'))]).toEqual([null, null, null]);
});

test('a file with capitals, foreign notes and links are never written over', async () => {
  put('sounds/Bell.wav', 'mine'); put('sounds/drum.json', '{"mine":"hand"}'); put('main.gd', 'code');
  await expect(putSound(dir, 'bell', knock, render)).rejects.toThrow(/So it stays/);
  await expect(putSound(dir, 'drum', knock, render)).rejects.toThrow(/So it stays/);
  if (process.platform !== 'win32') {
    symlinkSync('../main.gd', join(dir, 'sounds/a.json.next')); symlinkSync('/etc/hosts', join(dir, 'sounds/lib.wav'));
    await putSound(dir, 'a', knock, render);
    await expect(putSound(dir, 'lib', knock, render)).rejects.toThrow(/So it stays/);
  }
  expect([readFileSync(join(dir, 'sounds/Bell.wav'), 'utf8'), readFileSync(join(dir, 'main.gd'), 'utf8')]).toEqual(['mine', 'code']);
  expect((await soundsIn(dir)).sounds.map((s) => s.name)).toEqual(process.platform === 'win32' ? [] : ['a']);
});

test('what stands beside the notes stays, and a sound that can’t be saved leaves no half', async () => {
  put('sounds/a.json', JSON.stringify({ about: 'mine', ...knock })); put('sounds/a.wav', (await render(knock)).wav);
  await putSound(dir, 'a', { ...knock, loud: .5 }, render);
  expect(JSON.parse(readFileSync(join(dir, 'sounds/a.json'), 'utf8'))).toEqual({ about: 'mine', ...knock, loud: .5 });
  mkdirSync(join(dir, 'sounds/a.wav.next'));
  await expect(putSound(dir, 'a', sea, render)).rejects.toThrow();
  rmSync(join(dir, 'sounds/a.wav.next'), { recursive: true });
  await putSound(dir, 'a', sea, render);
});

test('without git the code is still read, and a sound that is gone stops no commit', async () => {
  rmSync(join(dir, '.git'), { recursive: true });
  put('a.gd', 'Sounds.play("x")\n'); put('node_modules/z/a.js', 'Sounds.play("y")\n');
  expect((await soundsIn(dir)).sounds.map((s) => s.name)).toEqual(['x']);
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.com');
  await putSound(dir, 'a', knock, render); await putSound(dir, 'b', knock, render);
  rmSync(join(dir, 'sounds/a.wav'));
  await keepSounds(dir, render);
  expect(git('show', '--name-only', '--format=%s').trim().split('\n').filter(Boolean)).toEqual(['Sounds: b', 'sounds/b.json', 'sounds/b.wav']);
});

test('a long list of places stays short', () => { expect([listed([]), listed(['a']), listed(['a', 'b']), listed(['a', 'b', 'c', 'd'])]).toEqual(['', 'a', 'a and b', 'a, b and 2 other places']); });

test('notes without a sound are never written over, and can be made', async () => {
  put('sounds/theme.json', JSON.stringify(sea));
  await expect(putSound(dir, 'theme', knock, render)).rejects.toThrow(/nobody made a sound of/);
  expect((await soundsIn(dir)).sounds.map((s) => [s.name, s.file, mayReplace(s)])).toEqual([['theme', undefined, false]]);
  await putSound(dir, 'theme', sea, render);
  expect((await soundsIn(dir)).sounds[0]!.file).toBe('sounds/theme.wav');
});

test('how loud changes only that, on the sound that is there by then', async () => {
  const own = { about: 'mine', ...knock, tracks: [{ ...knock.tracks[0]!, about: 'the knock' }] };
  put('sounds/a.json', JSON.stringify(own)); put('sounds/a.wav', (await render(knock)).wav);
  await putSound(dir, 'a', .4, render);
  expect(JSON.parse(readFileSync(join(dir, 'sounds/a.json'), 'utf8'))).toEqual({ ...own, loud: .4 });
  await expect(putSound(dir, 'b', .4, render)).rejects.toThrow();
});

test('code that lets a sound go on says so, and a file somebody is changing isn’t committed', async () => {
  put('a.gd', 'Sounds.play("sea")\nSounds.under("sea")\nSounds.play("x")\n');
  expect((await soundsIn(dir)).sounds.map((s) => s.used[0]!.on)).toEqual([true, undefined]);
  await putSound(dir, 'a', knock, render); await putSound(dir, 'b', knock, render);
  put('sounds/a.wav', 'half done');
  await keepSounds(dir, render);
  expect(git('show', '--name-only', '--format=%s').trim().split('\n').filter(Boolean)).toEqual(['Sounds: b', 'sounds/b.json', 'sounds/b.wav']);
});

test('a game in a folder of a larger repository keeps its sounds too', async () => {
  const game = join(dir, 'game'); mkdirSync(game);
  await putSound(game, 'a', knock, render); await keepSounds(game, render);
  expect(git('show', '--name-only', '--format=').trim().split('\n')).toEqual(['game/sounds/a.json', 'game/sounds/a.wav']);
});

test('the sounds of a Godot game stand beside its project.godot, also when that is in game/', async () => {
  put('game/project.godot', ''); put('game/boat.gd', 'Sounds.play("rock_hit")\nload("res://sounds/horn.ogg")\n'); put('sounds/lost.wav', 'not in the game');
  await putSound(dir, 'rock_hit', knock, render);
  expect(existsSync(join(dir, 'sounds/rock_hit.wav'))).toBe(false);
  expect(Buffer.from(bytesOf(dir, 'rock_hit')).equals(readFileSync(join(dir, 'game/sounds/rock_hit.wav')))).toBe(true);
  expect((await soundsIn(dir)).sounds.map((s) => [s.name, s.file, placesOf(s.used)])).toEqual([['horn', undefined, ['game/boat.gd']], ['rock_hit', 'game/sounds/rock_hit.wav', ['game/boat.gd']]]);
  await putSound(dir, 'rock_hit', .4, render); await keepSounds(dir, render);
  expect(git('show', '--name-only', '--format=%s').trim().split('\n').filter(Boolean)).toEqual(['Sounds: rock_hit', 'game/sounds/rock_hit.json', 'game/sounds/rock_hit.wav']);
});

test('a story that can’t be read doesn’t keep the sounds from being committed', async () => {
  put('story/story.ink', Buffer.from('-> a\n\n=== a ===\n# scene: Caf\xe9\n-> END\n', 'latin1'));
  await putSound(dir, 'a', knock, render);
  let leave: (project: string) => unknown = () => undefined;
  handleTale((name, run) => { if (name === 'tale-leave') leave = run as unknown as typeof leave; }, { writer: {} as never, known: (p) => p, mayChange: (p) => p, lines: async () => "{}", show: async () => "", put: () => Promise.resolve(1), sounds: (p) => keepSounds(p, render) });
  await expect(leave(dir)).rejects.toThrow(/UTF-8/);
  expect(git('log', '-1', '--format=%s').trim()).toBe('Sounds: a');
});
