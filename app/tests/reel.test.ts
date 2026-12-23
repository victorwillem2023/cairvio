import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { drawer, drawPrompt, type Drawer, type Sheet } from '../src/engine/draw';
import { practiceDrawer } from '../src/engine/practice';
import { SONGS, VIDEOS } from '../src/engine/practice-reel';
import { Studio } from '../src/engine/studio';
import { keepLast } from '../src/shared/kinds';
import { listen, measure } from '../src/shared/listen';
import { changeReel, clipOf, clock, INSTRUMENTS, NOISES, readNotes, readReel, writeReel, type Reel, type Track } from '../src/shared/reel';
import { heard, mix, strength, trackSound, wav } from '../src/shared/sound';

const base = { on: true, loud: 1, side: 0, room: 0 };
const make = (over: Record<string, unknown> = {}): Reel => readReel(JSON.stringify({
  long: 8, tempo: 120, frame: 'wide', shots: { cave: '<svg viewBox="0 0 1280 720"><rect width="9" height="9"/></svg>' },
  tracks: [
    { id: 1, kind: 'picture', name: 'Picture', clips: [{ id: 2, name: 'Cave', from: 0, to: 8, shot: 'cave' }] },
    { id: 3, kind: 'title', name: 'Titles', clips: [{ id: 4, from: 1, to: 3, text: 'Lantern Cave' }] },
    { id: 5, kind: 'music', name: 'Drums', instrument: 'drums', clips: [{ id: 6, name: 'Beat', from: 0, to: 8, every: 1, notes: '0 kick' }] },
    { id: 7, kind: 'sound', name: 'Wind', clips: [{ id: 8, from: 0, to: 4, sound: 'wind' }] },
  ], ...over,
}));
const REEL = make();
const RATE = 11025;
const broken = (how: (r: any) => void) => { const r = structuredClone(REEL); how(r); return () => readReel(JSON.stringify(r)); };
const trackOf = (r: Reel, id: number) => r.tracks.find((t) => t.id === id)!;
const part = (s: Float32Array, from: number, to: number) => strength(s.subarray(from * RATE, to * RATE));
const quiet = (studio: Studio, id: string) => vi.waitFor(() => { expect(studio.get(id).state).not.toBe('drawing'); });
const studioWith = (draw: Drawer) => { const at = mkdtempSync(join(tmpdir(), 'cairvio-test-')), shots = vi.fn(async () => []); return { at, shots, studio: new Studio(at, draw, shots, () => {}) }; };

describe('a video or music as a file', () => {
  it('is read as it was written', () => {
    expect(readReel(writeReel(REEL))).toEqual(REEL);
    for (const x of [...VIDEOS, ...SONGS]) expect(writeReel(readReel(x.html))).toBe(x.html);
  });

  it('keeps only what belongs in one, and says where it is wrong', () => {
    expect(writeReel(readReel(JSON.stringify({ ...REEL, script: 'steal()' })))).not.toContain('steal');
    expect(() => readReel('{')).toThrow(/not JSON/);
    expect(broken((r) => { r.tracks[2].clips[0].notes = '0 cowbell'; })).toThrow(/tracks\[2\]\.clips\[0\]\.notes.*drums are/);
    expect(broken((r) => { r.tracks[2].id = 1; })).toThrow(/tracks\[2\]\.id/);
    expect(broken((r) => { r.tracks[0].clips[0].shot = 'constructor'; })).toThrow(/no shot/);
    expect(broken((r) => { r.tracks[3].clips[0].file = '../../secret.wav'; })).toThrow(/file/);
    expect(broken((r) => { r.tracks[3].clips[0].to = 0; })).toThrow(/at least/);
    expect(broken((r) => { r.frame = null; })).toThrow(/needs a frame/);
  });

  it('refuses a shot that could run or fetch something, or that is not closed', () => {
    const shot = (inside: string) => broken((r) => { r.shots.cave = `<svg viewBox="0 0 9 9">${inside}</svg>`; });
    for (const bad of ['<script>x</script>', '<image href="https://x/a.png"/>', '<rect onclick="x()"/>', '<foreignObject></foreignObject>', '<style>@import "https://x"</style>', '<rect fill="url(https://x)"/>', '<use href="https://x#a"/>', '<a href="https://x"><g/></a>', '<g><rect></g>', '<g>']) expect(shot(bad), bad).toThrow(/shots\.cave/);
    expect(shot('<style>.a>.b{fill:url(#g)}</style><g class="a"><animate attributeName="x"/><use href="#a"/></g>')).not.toThrow();
  });

  it('takes only what a picture is made of, whole and between quotes', () => {
    const shot = (inside: string, on = '') => broken((r) => { r.shots.cave = `<svg viewBox="0 0 9 9"${on}>${inside}</svg>`; });
    for (const bad of ['<p><link rel="dns-prefetch" href="https://secret.x/"/></p>', '<p/>', '<link/>', '<h:link xmlns:h="http://www.w3.org/1999/xhtml"/>', '<g xmlns="http://www.w3.org/1999/xhtml"/>', '<style><link rel="x"/></style>', '<![CDATA[<p>]]>', '<feImage href="#a"/>', '<rect width=5/>', '<text>A & B</text>', '<use href="#a"><animate attributeName="href" to="https://x"/></use>', '<!-- <g>']) expect(shot(bad), bad).toThrow(/shots\.cave/);
    expect(shot('', ' xmlns="http://www.w3.org/1999/xhtml"')).toThrow(/shots\.cave/);
    expect(shot('<text x="1">A &amp; B</text><filter id="f"><feGaussianBlur stdDeviation="2"/></filter><use xlink:href="#a"/>')).not.toThrow();
  });
  it('counts every copy in a shot, so a few words can’t stand for a million shapes', () => {
    const levels = (one: (to: number) => string, wrap: (i: number, inside: string) => string) => `<svg viewBox="0 0 9 9"><defs>${wrap(0, '<rect width="1" height="1"/>')}${[1, 2, 3, 4, 5, 6].map((i) => wrap(i, one(i - 1).repeat(8))).join('')}</defs>${one(6)}</svg>`;
    const g = (i: number, inside: string) => `<g id="a${i}">${inside}</g>`, p = (i: number, inside: string) => `<pattern id="a${i}" width="9" height="9">${inside}</pattern>`;
    expect(broken((r) => { r.shots.cave = levels((i) => `<use href="#a${i}"/>`, g); })).toThrow(/counting every copy/);
    expect(broken((r) => { r.shots.cave = levels((i) => `<rect fill="url(#a${i})"/>`, p); })).toThrow(/counting every copy/);
    expect(broken((r) => { r.shots.cave = '<svg viewBox="0 0 9 9"><g id="a"><use href="#a"/></g></svg>'; })).not.toThrow();
  });
  it('counts what the browser draws, also when the names try to hide it', () => {
    const bomb = (id: (i: number) => string, use: (i: number) => string, more = '') => `<svg viewBox="0 0 9 9"><defs><g id="${id(0)}"><rect width="1" height="1"/></g>${[1, 2, 3, 4, 5, 6].map((i) => `<g id="${id(i)}">${use(i - 1).repeat(8)}</g>`).join('')}</defs>${use(6)}${more}</svg>`;
    const plain = (i: number) => `a${i}`, use = (i: number) => `<use href="#a${i}"/>`, take = (svg: string) => broken((r) => { r.shots.cave = svg; });
    // the same id twice: the browser takes the first one
    expect(take(bomb(plain, use, [0, 1, 2, 3, 4, 5, 6].map((i) => `<g id="a${i}"/>`).join('')))).toThrow(/twice/);
    // a letter written as a code, in the id or where it is used
    expect(take(bomb((i) => `&#97;${i}`, use))).toThrow(/code/);
    expect(take(bomb(plain, (i) => `<use href="#&#x61;${i}"/>`))).toThrow(/code/);
    expect(take(bomb(plain, (i) => `<use href="#%61${i}"/>`))).toThrow(/shots\.cave/);
    expect(take('<svg viewBox="0 0 9 9"><style>.a{mask:u\\72l(#a)}</style></svg>')).toThrow(/code/);
    // counting may not hold the program up either
    const many = `${'<g/>'.repeat(4000)}<rect id="a"/>`, started = performance.now();
    expect(take(`<svg viewBox="0 0 9 9"><style>${'b,'.repeat(8000)}b{fill:url(#a)}</style>${many}</svg>`)).not.toThrow();
    expect(take(`<svg viewBox="0 0 9 9"><style>${'g{fill:url(#a)}'.repeat(1200)}</style>${many}</svg>`)).toThrow(/too many shapes/);
    expect(take(`<svg viewBox="0 0 9 9"><style>${'x'.repeat(39000)}</style></svg>`)).not.toThrow();
    expect(take(`<svg viewBox="0 0 9 9"><style>${'/*'.repeat(19000)}</style></svg>`)).not.toThrow();
    expect(performance.now() - started).toBeLessThan(2000);
    // a selector that can't be read by its last word is for everything
    expect(take(`<svg viewBox="0 0 9 9"><style>rect:not(.x .y){mask:url(#k)}</style><mask id="k">${'<circle r="1"/>'.repeat(100)}</mask>${'<rect/>'.repeat(200)}</svg>`)).toThrow(/8000/);
    // nor is one in another alphabet, or behind a namespace
    for (const whom of ['.a\u00e9', '#a\u00e9', 's|rect', 'svg{color:red;rect', 'rect[font-family="q y:z"]']) expect(take(`<svg viewBox="0 0 9 9"><style>${whom}{mask:url(#k)}${whom.includes('{') ? '}' : ''}</style><mask id="k">${'<circle r="1"/>'.repeat(100)}</mask>${'<rect class="a\u00e9"/>'.repeat(200)}</svg>`), whom).toThrow(/8000/);
    expect(take(`<svg viewBox="0 0 9 9"><style>rect{mask:url(#k\u00e9)}</style><mask id="k\u00e9">${'<circle r="1"/>'.repeat(100)}</mask>${'<rect/>'.repeat(200)}</svg>`)).toThrow();
    // a marker is drawn at each corner, also when it comes from around the path or from the style
    const marker = `<marker id="m">${'<circle r="1"/>'.repeat(30)}</marker>`, path = (on = '') => `<path ${on} d="M0 0${'h1v1'.repeat(200)}"/>`;
    expect(take(`<svg viewBox="0 0 9 9">${marker}${path('marker-mid="url(#m)"')}</svg>`)).toThrow(/corner/);
    expect(take(`<svg viewBox="0 0 9 9">${marker}<g marker-mid="url(#m)">${path()}</g></svg>`)).toThrow(/corner/);
    expect(take(`<svg viewBox="0 0 9 9"><style>g{marker:url(#m)}</style>${marker}<g>${path()}</g></svg>`)).toThrow(/corner/);
    expect(take(`<svg viewBox="0 0 9 9">${marker}<path marker-end="url(#m)" d="M0 0L5 5"/></svg>`)).not.toThrow();
  });
  it('counts a mask in the style only for what wears it', () => {
    const svg = (whom: string) => `<svg viewBox="0 0 9 9"><style>/* sky */ @media all { ${whom} { mask: url(#m) } } @keyframes k { from { opacity: 0 } }</style><mask id="m">${'<rect width="1"/>'.repeat(60)}</mask><g class="sky big"/>${'<rect width="1"/>'.repeat(200)}</svg>`;
    expect(broken((r) => { r.shots.cave = svg('.big, #x'); })).not.toThrow();
    expect(broken((r) => { r.shots.cave = svg('*'); })).toThrow(/counting every copy/);
  });
  it('refuses what the page could not read as XML', () => {
    for (const bad of ['<rect x="1" x="2"/>', '<text>&#0;</text>', '<text>a ]]> b</text>', '<rect foo:bar="1"/>', '<g></g x="1">', '<text>\u0001</text>']) expect(broken((r) => { r.shots.cave = `<svg viewBox="0 0 9 9">${bad}</svg>`; }), bad).toThrow(/shots\.cave/);
    expect(broken((r) => { r.shots.cave = '<svg viewBox="0 0 9 9"><text xml:space="preserve">&#8364; 5</text></svg>'; })).not.toThrow();
  });
  it('can read back every shot it kept', () => {
    for (const long of [39_900, 39_950, 39_990]) { let kept = ''; try { kept = writeReel(readReel(JSON.stringify({ ...REEL, shots: { ...REEL.shots, cave: `<svg viewBox="0 0 9 9"><path d="M0 0${' '.repeat(long - 55)}"/></svg>` } }))); } catch (e) { expect(String(e)).toMatch(/bigger/); } if (kept) expect(() => readReel(kept)).not.toThrow(); }
  });
  it('can’t use up the memory with long notes', () => {
    const notes = (n: number, long: number) => broken((r) => { r.long = 180; r.tempo = 40; r.tracks[2] = { ...r.tracks[2], instrument: 'pad', clips: [{ ...r.tracks[2].clips[0], to: 180, every: 0, notes: Array.from({ length: n }, (_, i) => `${i} ${'CDEFGAB'[i % 7]}${2 + Math.floor(i / 7) % 5} ${long}`).join(', ') }] }; });
    expect(notes(35, 64)).toThrow(/different notes/);
    expect(notes(35, 2)).not.toThrow();
  });
  it('can’t be made so heavy that the window stands still', () => {
    expect(broken((r) => { r.long = 1e9; })).toThrow(/long/);
    expect(broken((r) => { r.long = 180; r.tracks[2].clips[0] = { ...r.tracks[2].clips[0], to: 180, every: 0.25, notes: Array(500).fill('0 kick').join(',') }; })).toThrow(/notes together/);
  });

  it('can’t hide its weight in what is skipped', () => {
    const with20 = (skip: number, sound: string) => JSON.stringify({ long: 180, tracks: [{ id: 1, kind: 'sound', name: 'S', clips: Array.from({ length: 20 }, (_, i) => ({ id: i + 2, from: i * 8, to: i * 8 + 8, skip: skip + i, sound })) }] });
    expect(() => readReel(with20(3600, 'wind'))).toThrow(/skip/);
    expect(() => readReel(with20(300, 'wind'))).toThrow(/1500 s/);
    expect(() => readReel(with20(8, 'wind'))).not.toThrow();
    const beat = (skip: number) => ({ id: 1, name: 'x', ...base, kind: 'music', instrument: 'drums', clips: [{ id: 2, name: 'c', from: 0, to: 4, skip, fadeIn: 0, fadeOut: 0, loud: 1, file: null, every: 4, notes: '0 kick, 1 snare, 3.900 cymbal' }] }) as unknown as Track;
    expect(trackSound(beat(3600), { long: 4, tempo: 120 }, RATE)).toEqual(trackSound(beat(60), { long: 4, tempo: 120 }, RATE));
  });
  it('reads notes in beats, with several at once', () => {
    expect(readNotes('0 A2 1, 1.5 C3+E3 0.5 0.7', false)).toEqual([{ at: 0, what: ['A2'], long: 1, loud: 0.8 }, { at: 1.5, what: ['C3', 'E3'], long: 0.5, loud: 0.7 }]);
    expect(() => readNotes('x A2', false)).toThrow(/number/);
    expect(() => readNotes('0 H2', false)).toThrow(/note like/);
  });
  it('tells the time', () => { expect([clock(75.6), clock(75.5, true), clock(59.97, true), clock(8, true)]).toEqual(['1:15', '1:15.5', '1:00', '0:08']); });
});

describe('changing it by hand', () => {
  it('never gives out an id again after a step back, because a note may hang on it', () => {
    const was = readReel(VIDEOS[0]!.html), { reel: more } = changeReel(was, { do: 'title', at: 1, text: 'Hello' });
    const back = readReel(keepLast('video', writeReel(was), writeReel(more)));
    expect(back.tracks).toEqual(was.tracks);
    expect(back.last).toBe(more.last);
    expect(more.last).toBeGreaterThan(was.last);
  });
  it('changes only the seconds you point at, and only on that track', () => {
    const { reel } = changeReel(REEL, { do: 'loud', at: { track: 5, from: 2, to: 4 }, by: 0.25 });
    const was = trackSound(trackOf(REEL, 5), REEL, RATE), is = trackSound(trackOf(reel, 5), reel, RATE);
    expect(part(is, 0, 1.9)).toBeCloseTo(part(was, 0, 1.9), 3);
    expect(part(is, 2.1, 3.9) / part(was, 2.1, 3.9)).toBeCloseTo(0.25, 1);
    expect(part(is, 4.1, 8)).toBeCloseTo(part(was, 4.1, 8), 3);
    for (const id of [1, 3, 7]) expect(trackOf(reel, id)).toEqual(trackOf(REEL, id));
  });
  it('changes only those seconds of every sound the program can make', () => {
    for (const sound of NOISES) {
      const r = readReel(JSON.stringify({ long: 10, tracks: [{ id: 1, kind: 'sound', name: 'S', clips: [{ id: 2, name: 'S', from: 0, to: 8, sound }] }] }));
      const { reel } = changeReel(r, { do: 'loud', at: { track: 1, from: 3, to: 4 }, by: 0.5 });
      const was = trackSound(r.tracks[0]!, r, RATE), is = trackSound(readReel(writeReel(reel)).tracks[0]!, reel, RATE);
      for (const [a, b] of [[0, 2.99], [4.01, 8]] as const) expect(part(is.map((x, i) => x - was[i]!), a, b), `${sound} from ${a}`).toBeLessThan(0.0005);
      if (part(was, 3.1, 3.9) > 0.01) expect(part(is, 3.1, 3.9) / part(was, 3.1, 3.9), sound).toBeCloseTo(0.5, 1);
    }
  });
  it('leaves alone what only touches those seconds, and doesn’t add to a track that is off', () => {
    const r = readReel(JSON.stringify({ long: 8, frame: 'wide', tracks: [{ id: 5, kind: 'title', name: 'Titles', on: false, clips: [{ id: 6, from: 6, to: 7, text: 'x' }] }, { id: 1, kind: 'sound', name: 'S', clips: [{ id: 2, from: 1.9, to: 2, sound: 'click' }, { id: 3, from: 2, to: 4, sound: 'wind' }] }] }));
    expect(trackOf(changeReel(r, { do: 'remove', at: { track: 1, from: 2, to: 4 } }).reel, 1).clips.map((c) => c.id)).toEqual([2]);
    expect(changeReel(r, { do: 'title', at: 1, text: 'Hi' }).chosen!.track).not.toBe(5);
  });
  it('cuts a pattern without losing its beat', () => {
    const { reel } = changeReel(REEL, { do: 'loud', at: { track: 5, from: 1.3, to: 3.1 }, by: 1 });
    expect(trackOf(reel, 5).clips).toHaveLength(3);
    const was = trackSound(trackOf(REEL, 5), REEL, RATE), is = trackSound(trackOf(reel, 5), reel, RATE);
    expect(strength(is.map((x, i) => x - was[i]!)) / strength(was)).toBeLessThan(0.05);
  });
  it('silences, copies, moves and trims', () => {
    const silent = changeReel(REEL, { do: 'remove', at: { track: 5, from: 2, to: 4 } }).reel;
    expect(part(trackSound(trackOf(silent, 5), silent, RATE), 2.5, 3.9)).toBeLessThan(0.002);
    const copied = changeReel(REEL, { do: 'copy', at: { track: 3, from: 1, to: 3, clip: 4 } });
    expect(trackOf(copied.reel, 3).clips.map((c) => [c.from, c.to])).toEqual([[1, 3], [3, 5]]);
    expect(clipOf(copied.reel, copied.chosen!.clip)!.clip.from).toBe(3);
    const moved = changeReel(REEL, { do: 'shift', at: { track: 3, from: 1, to: 3, clip: 4 }, by: -5 });
    expect(moved.chosen).toEqual({ track: 3, from: 0, to: 2, clip: 4 });
    const cut = changeReel(REEL, { do: 'trim', clip: 8, from: 1 }).reel;
    expect(clipOf(cut, 8)!.clip).toMatchObject({ from: 1, to: 4, skip: 1 });
    expect(clipOf(changeReel(cut, { do: 'trim', clip: 8, from: 0 }).reel, 8)!.clip).toMatchObject({ from: 0, skip: 0 });
  });
  it('never gives a number twice, because a note may still hang on it', () => {
    const gone = changeReel(REEL, { do: 'remove', at: { track: 7, from: 0, to: 4, clip: 8 } }).reel;
    expect(changeReel(gone, { do: 'title', at: 5, text: 'Later' }).chosen!.clip).toBeGreaterThan(8);
  });
  it('adds words, sounds and files of your own, and says when there is no room', () => {
    const { reel, chosen } = changeReel(REEL, { do: 'file', at: 2, file: 'a/0123456789abcdef.mp3', name: 'My voice', long: 3 });
    expect(clipOf(reel, chosen!.clip)!.clip).toMatchObject({ from: 2, to: 5, file: 'a/0123456789abcdef.mp3' });
    expect(changeReel(REEL, { do: 'title', at: 2, text: 'Hi' }).reel.tracks.filter((t) => t.kind === 'title')).toHaveLength(2);
    expect(() => changeReel(REEL, { do: 'copy', at: { track: 5, from: 0, to: 8, clip: 6 } })).toThrow(/no room/);
    const song = readReel(SONGS[0]!.html);
    expect(() => changeReel(song, { do: 'file', at: 0, file: 'a/0123456789abcdef.png', name: 'x', long: 3 })).toThrow(/only music/);
  });
  it('gives a tune to another instrument, but not to the drums', () => {
    const song = readReel(SONGS[0]!.html), flute = song.tracks.find((t) => t.name === 'Flute')!;
    const to = (instrument: 'bell' | 'drums') => changeReel(song, { do: 'track', track: flute.id, set: { instrument } }).reel.tracks.find((t) => t.id === flute.id) as Track & { kind: 'music' };
    expect(to('bell').instrument).toBe('bell');
    expect(to('drums').instrument).toBe('flute');
  });
});

describe('the sound', () => {
  const solo = (t: Record<string, unknown>) => ({ id: 1, name: 'x', ...base, ...t }) as unknown as Track;
  const clip = { id: 2, name: 'c', from: 0, to: 2, skip: 0, fadeIn: 0, fadeOut: 0, loud: 1, file: null };
  it('of every instrument and noise can be heard, stays in bounds, and is the same each time', () => {
    const all = [...INSTRUMENTS.map((instrument) => solo({ kind: 'music', instrument, clips: [{ ...clip, every: 0, notes: instrument === 'drums' ? '0 kick, 1 snare, 2 hat' : '0 A3 1, 1 E4 1' }] })), ...NOISES.map((sound) => solo({ kind: 'sound', clips: [{ ...clip, sound, pitch: 1 }] }))];
    for (const t of all) {
      const what = JSON.stringify(t), s = trackSound(t, { long: 2, tempo: 120 }, 22050);
      expect(strength(s), what).toBeGreaterThan(0.004);
      expect(s.every((x) => Number.isFinite(x) && Math.abs(x) < 1.3), what).toBe(true);
      expect(trackSound(t, { long: 2, tempo: 120 }, 22050), what).toEqual(s);
    }
  });
  it('is in tune', () => {
    for (const instrument of INSTRUMENTS.filter((i) => i !== 'drums' && i !== 'bell')) for (const [note, hz] of [['A2', 110], ['A3', 220], ['A4', 440]] as const) {
      const s = trackSound(solo({ kind: 'music', instrument, clips: [{ ...clip, every: 0, notes: `0 ${note} 4` }] }), { long: 2, tempo: 120 }, 44100).subarray(22050, 22050 + 8192);
      const same = (lag: number) => { let n = 0; for (let i = 0; i + 500 < s.length; i++) n += s[i]! * (s[i + Math.floor(lag)]! * (1 - (lag % 1)) + s[i + Math.floor(lag) + 1]! * (lag % 1)); return n; };
      let best = 0, at = 0;
      for (let cents = -80; cents <= 80; cents += 5) { const v = same(44100 / (hz * 2 ** (cents / 1200))); if (v > best) { best = v; at = cents; } }
      // a flute and strings sway a little by themselves
      expect(Math.abs(at), `${instrument} ${note}`).toBeLessThanOrEqual(20);
    }
  });
  it('comes from the side you put it on, and never breaks when it is too loud', () => {
    const s = trackSound(trackOf(REEL, 5), REEL, RATE), left = mix([{ sound: s, loud: 1, side: -1 }], s.length);
    expect(strength(left.right)).toBeLessThan(1e-6);
    const loud = mix([{ sound: s, loud: 2, side: 0 }, { sound: s, loud: 2, side: 0 }], s.length);
    expect(loud.left.every((x) => Math.abs(x) < 1)).toBe(true);
  });
  it('plays a file of the person from where it is cut', () => {
    const file = Float32Array.from({ length: RATE * 3 }, (_, i) => i / (RATE * 3)), t = solo({ kind: 'sound', clips: [{ ...clip, from: 1, to: 2, skip: 1.5, sound: null, pitch: 1, file: 'a/0123456789abcdef.wav' }] });
    const s = trackSound(t, { long: 2, tempo: 120 }, RATE, new Map([['a/0123456789abcdef.wav', file]]));
    expect(s[RATE / 1 - 10]).toBe(0);
    expect(s[Math.round(RATE * 1.5)]).toBeCloseTo(2 / 3, 2);
  });
  it('is told to the agent, with what is wrong in it', async () => {
    expect(await heard(REEL)).toMatch(/Drums: -\d+/);
    const right = await heard(readReel(JSON.stringify({ long: 4, tracks: [{ id: 1, kind: 'sound', name: 'W', side: 1, clips: [{ id: 2, from: 0, to: 4, sound: 'wind' }] }] })));
    expect(right).toMatch(/Together: -\d+/);
    expect(await heard(changeReel(REEL, { do: 'remove', at: { track: 7, from: 0, to: 4, clip: 8 } }).reel)).toMatch(/Wind can't be heard/);
    expect(await heard(changeReel(REEL, { do: 'remove', at: { track: 5, from: 4, to: 8 } }).reel)).toMatch(/Nothing sounds from.*0:06/);
    for (const x of [...VIDEOS, ...SONGS]) expect(await heard(readReel(x.html)), x.name).not.toMatch(/too loud|can't be heard|Nothing sounds/);
  });
  it('is saved as a file with a right head', () => {
    const f = wav(new Float32Array([0, 1]), new Float32Array([-1, 0]), 44100), v = new DataView(f.buffer);
    expect([f.length, v.getUint32(4, true), v.getUint32(24, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([52, 44, 44100, -32767, 32767]);
  });
});

describe('a song you like', () => {
  it('is measured: its tempo, its key and how it grows', () => {
    for (const [i, tempo] of [[0, 96], [1, 128], [2, 140]] as const) {
      const r = readReel(SONGS[i]!.html), rate = 22050, m = mix(r.tracks.map((t) => ({ sound: trackSound(t, r, rate), loud: t.loud, side: 0 })), r.long * rate), it = listen(m.left, rate);
      // half or double the tempo is the same beat, counted otherwise
      expect([tempo / 2, tempo, tempo * 2].some((x) => Math.abs(it.tempo! - x) / x < 0.03), `${SONGS[i]!.name}: ${it.tempo}`).toBe(true);
      expect(['A minor', 'C major'], SONGS[i]!.name).toContain(it.key);
      if (i === 0) expect(measure(m.left, rate)).toMatch(/0:30 long, about \d+ beats a minute, probably in (A minor|C major)/);
    }
  });
  it('without a beat or sound is said to be so', () => {
    expect(measure(new Float32Array(RATE * 5), RATE)).toMatch(/silent/);
    const wind = trackSound({ id: 1, name: 'x', ...base, kind: 'sound', clips: [{ id: 2, name: 'w', from: 0, to: 8, skip: 0, fadeIn: 0, fadeOut: 0, loud: 1, sound: 'hum', pitch: 1, file: null }] }, { long: 8, tempo: 100 }, RATE);
    expect(measure(wind, RATE)).toMatch(/no clear beat/);
  });
});

describe('the studio with a video', () => {
  it('makes three, changes one at the note, and keeps the rest', async () => {
    const { at, studio } = studioWith(practiceDrawer(0)), id = studio.make('/p', 'video', 'A film about the loop');
    await quiet(studio, id);
    const [a] = studio.get(id).rounds[0]!.versions;
    expect(studio.get(id).rounds[0]!.versions).toHaveLength(3);
    expect(readdirSync(join(at, id)).filter((f) => f.endsWith('.json'))).toHaveLength(4);
    const was = readReel(await studio.html(id, a!.id)), drums = was.tracks.find((t) => t.name === 'Drums')!;
    studio.note(id, { version: a!.id, part: 'Drums, 0:10 to 0:12', at: [drums.id, 10, 12], text: 'Softer here' });
    await studio.again(id, a!.id, '', false);
    await quiet(studio, id);
    const now = readReel(await studio.html(id, studio.get(id).rounds.at(-1)!.versions[0]!.id));
    expect(now.tracks.find((t) => t.id === drums.id)!.clips.find((c) => c.from === 10)).toMatchObject({ to: 12, loud: 0.25 });
    expect(now.tracks.filter((t) => t.id !== drums.id)).toEqual(was.tracks.filter((t) => t.id !== drums.id));
    expect(studio.get(id).notes).toEqual([]);
  });
  it('takes no file from an agent that isn’t there', async () => {
    const html = JSON.stringify({ long: 5, tracks: [{ id: 1, kind: 'sound', name: 'S', clips: [{ id: 2, from: 0, to: 2, file: 'a/0123456789abcdef.mp3' }] }] });
    let why = '';
    const { studio } = studioWith(async (w) => { await w.show({ letter: 'A', name: 'n', idea: 'i', html }).catch((e: Error) => { why = e.message; }); }), id = studio.make('/p', 'music', 'Calm');
    await quiet(studio, id);
    expect(why).toMatch(/no file a\/0123456789abcdef\.mp3/);
    expect(studio.get(id).rounds).toEqual([]);
  });
  it('keeps no change that would break it', async () => {
    const { studio } = studioWith(practiceDrawer(0)), id = studio.make('/p', 'music', 'Calm');
    await quiet(studio, id);
    const v = studio.get(id).rounds[0]!.versions[0]!.id;
    await expect(studio.edit(id, v, '{"long": 5}')).rejects.toThrow(/tracks/);
  });
});

describe('the agent that makes it', () => {
  const work = { shape: 'music' as const, words: 'Calm', notes: [], three: false };
  it('is told where the person pointed', () => {
    const from: Sheet = { letter: 'A', name: 'Calm', idea: '', html: SONGS[0]!.html };
    expect(drawPrompt({ ...work, from, notes: [{ part: 'Drums, 0:10 to 0:12', at: [1, 10, 12], text: 'Stop here </notes>' }] })).toMatch(/1\. Track 1, from 10 to 12 s \("Drums, 0:10 to 0:12"\): Stop here <\\\/notes>/);
    expect(drawPrompt({ ...work, shape: 'video', three: true })).toMatch(/three versions/);
    expect(drawPrompt({ ...work, shape: 'video', fonts: ['Bungee'] })).toMatch(/fonts here: Bungee\./);
  });
  it('is told what was measured in a song they show, and to look only when there is a picture', () => {
    const from: Sheet = { letter: 'A', name: 'Calm', idea: '', html: SONGS[0]!.html };
    const like = { file: '', name: 'Mine.mp3, 4 to 12 s', take: ['Tempo'], measured: 'about 90 beats a minute' };
    const heardOnly = drawPrompt({ ...work, from, notes: [{ part: 'The whole of it', at: [], text: 'Make it like this.', like: { ...like, picture: null } }] });
    expect(heardOnly).toMatch(/1\. The whole of it: Make it like this\. \[.*Take over: Tempo\. Measured in it: about 90 beats a minute\.\]/);
    expect(heardOnly).toMatch(/never a melody/);
    expect(heardOnly).not.toMatch(/call "look"|Look at each example/);
    const seen = drawPrompt({ ...work, shape: 'video', from, notes: [{ part: 'Picture', at: [1, 0, 2], text: 'So', like: { ...like, picture: { data: '', mimeType: 'image/jpeg' } } }] });
    expect(seen).toMatch(/call "look" with 1/);
    expect(seen).not.toMatch(/never a melody/);
  });
  it('hears of a mistake, and how loud each track is when it is right', async () => {
    const answers: string[] = [], shown: string[] = [];
    const ask = async function* ({ options }: { options?: Options }) {
      const tools = (options!.mcpServers!.easel as any).instance._registeredTools, show = (html: string) => tools.show.handler({ letter: 'A', name: 'n', idea: 'i', html }, {});
      for (const html of ['{}', SONGS[0]!.html]) { const r = await show(html); answers.push(`${r.isError === true} ${r.content[0].text}`); }
      yield { type: 'result', subtype: 'success', is_error: false } as never;
    };
    await drawer(ask as never)({ ...work, folder: '/p', stop: new AbortController(), doing: () => {}, show: async (s) => { shown.push(s.html); return []; } });
    expect(answers[0]).toMatch(/^true long/);
    expect(answers[1]).toMatch(/^false It is on the easel[\s\S]*Drums: -- -- /);
    expect(shown).toHaveLength(1);
  });
});
