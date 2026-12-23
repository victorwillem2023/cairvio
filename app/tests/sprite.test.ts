import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { drawer, drawPrompt, type Drawer, type Sheet } from '../src/engine/draw';
import { isPointed } from '../src/engine/pointed';
import { practiceDrawer } from '../src/engine/practice';
import { SPRITES } from '../src/engine/practice-sprites';
import { redrawn } from '../src/engine/sprite-prompt';
import { stepFor } from '../src/engine/steps';
import { Studio } from '../src/engine/studio';
import { pixelArt, saidOf } from '../src/shared/pixelart';
import { actSprite, around, line, patchAt, pathsOf, placeOf, readSprite, sheetOf, spritePage, writeSprite, type Sprite } from '../src/shared/sprite';

const DOT: Sprite = {
  size: [4, 3],
  colours: { r: { name: 'Red', colour: '#ff0000' }, k: { name: 'Black', colour: '#000000' } },
  moves: [{ name: 'Walk', speed: 8, pictures: [{ id: 1, rows: ['.rr.', '.rk.', '....'] }, { id: 2, rows: ['....', '.rr.', '.rk.'] }] }, { name: 'Stand', speed: 2, pictures: [{ id: 5, rows: ['rrrr', 'r..r', 'rrrr'] }] }],
  last: 5,
};
const text = writeSprite(DOT);
const broken = (how: (s: any) => void) => { const s = structuredClone(DOT); how(s); return () => readSprite(JSON.stringify(s)); };
const rows = (s: Sprite, id: number) => s.moves.flatMap((m) => m.pictures).find((p) => p.id === id)!.rows;
const studioWith = (draw: Drawer, shots = vi.fn(async () => [])) => { const at = mkdtempSync(join(tmpdir(), 'cairvio-test-')); return { at, shots, studio: new Studio(at, draw, shots, () => {}) }; };
const quiet = (studio: Studio, id: string) => vi.waitFor(() => { expect(studio.get(id).state).not.toBe('drawing'); });

describe('a sprite', () => {
  it('is read as it was written, and keeps only what belongs in one', () => {
    expect(readSprite(text)).toEqual(DOT);
    expect(writeSprite(readSprite(JSON.stringify({ ...DOT, script: 'steal()' })))).not.toContain('steal');
  });

  it('says where it is wrong, and every miscounted row at once', () => {
    expect(() => readSprite('{')).toThrow(/not JSON/);
    expect(broken((s) => { s.moves[0].pictures[0].rows[1] = '.rk'; s.moves[1].pictures[0].rows[0] = 'rrrrr'; })).toThrow(/pictures\[0\]\.rows\[1\].*has 3 pixels, should be 4[\s\S]*moves\[1\].*has 5 pixels/);
    expect(broken((s) => { s.moves[0].pictures[0].rows.pop(); })).toThrow(/has 2 rows, should be 3/);
    expect(broken((s) => { s.moves[0].pictures[0].rows[0] = '.rz.'; })).toThrow(/"z" is not one of the colours/);
    expect(broken((s) => { s.moves[0].pictures[1].id = 1; })).toThrow(/used twice/);
    expect(broken((s) => { s.colours.r.colour = 'url(https://x)'; })).toThrow(/colours\.r\.colour/);
    expect(broken((s) => { s.colours['.'] = s.colours.r; })).toThrow(/one letter or digit/);
    expect(broken((s) => { s.size = [65, 3]; })).toThrow(/size\[0\]/);
    expect(broken((s) => { s.moves = []; })).toThrow(/moves/);
    expect(broken((s) => { s.moves[1].name = 'Walk'; })).toThrow(/Two movements are called “Walk”/);
  });

  it('can’t be made so heavy that the window stands still', () => {
    const many = (n: number, moves: number) => JSON.stringify({ size: [64, 64], colours: DOT.colours, moves: Array.from({ length: moves }, (_, m) => ({ name: 'Walk', pictures: Array.from({ length: n }, (_x, i) => ({ id: m * 100 + i + 1, rows: Array(64).fill('r'.repeat(64)) })) })) });
    expect(() => writeSprite(readSprite(many(29, 1)))).not.toThrow();
    expect(() => readSprite(many(30, 1))).toThrow(/too big/);
    expect(() => readSprite(many(33, 1))).toThrow(/more than 32/);
  });

  it('is drawn in pixel by pixel, in one picture', () => {
    const s = actSprite(DOT, { do: 'paint', id: 1, cells: [[0, 0], [3, 2], [9, 9], [-1, 0]], colour: 'k' });
    expect(rows(s, 1)).toEqual(['krr.', '.rk.', '...k']);
    expect(rows(s, 2)).toEqual(rows(DOT, 2));
    expect(rows(DOT, 1)[0]).toBe('.rr.');
  });

  it('knows which pixels hang together, and leaves no holes in a stroke', () => {
    expect(around(patchAt(rows(DOT, 1), 1, 0))).toEqual([1, 0, 2, 2]);
    expect(patchAt(rows(DOT, 5), 0, 0)).toHaveLength(10);
    expect(line([0, 0], [3, 1])).toEqual([[0, 0], [1, 0], [2, 1], [3, 1]]);
  });

  it('moves a piece without losing pixels over the edge', () => {
    expect(rows(actSprite(DOT, { do: 'shift', ids: [1], area: [1, 0, 2, 2], by: [0, 1] }), 1)).toEqual(['....', '.rr.', '.rk.']);
    // in the second picture there is no room below, so it stays in both
    expect(actSprite(DOT, { do: 'shift', ids: [1, 2], area: [1, 0, 2, 3], by: [0, 1] })).toBe(DOT);
    expect(rows(actSprite(DOT, { do: 'flip', ids: [1], area: [1, 0, 2, 2] }), 1)).toEqual(['.rr.', '.kr.', '....']);
    expect(rows(actSprite(DOT, { do: 'spread', id: 1, area: [0, 0, 4, 1] }), 2)).toEqual(['.rr.', '.rr.', '.rk.']);
  });

  it('never gives the id of a picture that is gone to another, because a note may hang on it', () => {
    const less = readSprite(writeSprite(actSprite(DOT, { do: 'remove', id: 5 })));
    expect(less.moves.map((m) => m.name)).toEqual(['Walk']);
    const more = actSprite(less, { do: 'copy', id: 1 });
    expect(more.moves[0]!.pictures.map((p) => p.id)).toEqual([1, 6, 2]);
    expect(placeOf(more, 2)).toBe('Picture 3 of Walk');
    expect(actSprite(more, { do: 'order', id: 2, by: -2 }).moves[0]!.pictures.map((p) => p.id)).toEqual([2, 1, 6]);
  });

  it('always keeps one picture', () => {
    const one = actSprite(actSprite(DOT, { do: 'remove', id: 5 }), { do: 'remove', id: 1 });
    expect(actSprite(one, { do: 'remove', id: 2 })).toBe(one);
  });

  it('is shown on a page where a name can’t become part of the page', () => {
    const s = actSprite(DOT, { do: 'move', at: 0, set: { name: '<script>x' } });
    expect(spritePage(s, false)).not.toMatch(/<script/i);
    expect(spritePage(s, true)).toContain('steps(2)');
    expect([...pathsOf(rows(DOT, 1))]).toEqual([['r', 'M1 0h2v1h-2zM1 1h1v1h-1z'], ['k', 'M2 1h1v1h-1z']]);
  });

  it('becomes one sheet a game can read, a row for each movement', () => {
    const { width, height, pixels, list } = sheetOf(DOT);
    expect([width, height]).toEqual([8, 6]);
    const at = (x: number, y: number) => [...pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];
    expect(at(0, 0)).toEqual([0, 0, 0, 0]);
    expect(at(1, 0)).toEqual([0, 0, 255, 255]);
    expect(at(4 + 2, 2)).toEqual([0, 0, 0, 255]);
    expect(at(0, 3)).toEqual([0, 0, 255, 255]);
    expect(list.meta.frameTags).toEqual([{ name: 'Walk', from: 0, to: 1, direction: 'forward' }, { name: 'Stand', from: 2, to: 2, direction: 'forward' }]);
    expect(list.frames[2]).toMatchObject({ frame: { x: 0, y: 3, w: 4, h: 3 }, duration: 500 });
  });
});

describe('an example for a sprite', () => {
  const art = (rows: string[], one: number) => { const c: Record<string, number[]> = { r: [255, 0, 0, 255], k: [0, 0, 0, 255], '.': [0, 0, 0, 0] }; return rows.flatMap((r) => Array.from({ length: one }, () => [...r].flatMap((x) => Array.from({ length: one }, () => c[x]!).flat())).flat()); };
  it('is seen through when it was made larger, and a photo is not taken for pixel art', () => {
    const wide = ['.rr.', 'rrkr', '.k..'];
    for (const one of [1, 3, 8]) expect(pixelArt(art(wide, one), 4 * one, 3 * one)).toEqual({ one, size: [4, 3], colours: ['#ff0000', '#000000'] });
    const photo = Array.from({ length: 64 }, (_, i) => [i * 4, 90, 255 - i * 3, 255]).flat();
    expect(pixelArt(photo, 8, 8)).toBeNull();
    expect(saidOf(null, photo)).toMatch(/^not pixel art; .*#/);
  });
  it('goes to the agent with what to take from it', () => {
    const asked = drawPrompt({ shape: 'sprite', words: '', three: false, notes: [{ part: 'Red', at: [1, 0], text: 'Like this', like: { file: 'a/x.jpg', name: 'cave.png', take: ['Colours'], measured: 'pixel art of 16 by 16 pixels', picture: { data: '', mimeType: 'image/jpeg' } } }], from: { letter: 'A', name: 'Dot', idea: '', html: text } });
    expect(asked).toMatch(/Like this \[They show an example with it: call "look" with 1\. Take over: Colours\. Measured in it: pixel art of 16 by 16 pixels\.\]/);
    expect(asked).toContain('no logo, name, text, figure or exact design');
  });
});

describe('a sprite in the studio', () => {
  it('never lands a change on a newer version, and keeps ids to themselves after a step back', async () => {
    const { studio } = studioWith(practiceDrawer(0));
    const id = studio.make('/p', 'sprite', 'A hero');
    await quiet(studio, id);
    const v = studio.get(id).rounds[0]!.versions[0]!, was = readSprite(await studio.html(id, v.id));
    const more = actSprite(was, { do: 'copy', id: 1 });
    await studio.edit(id, v.id, writeSprite(more), v.stamp);
    studio.undo(id, v.id);
    await expect(studio.edit(id, v.id, writeSprite(more), v.stamp)).rejects.toThrow(/just changed/);
    const back = readSprite(await studio.html(id, v.id));
    expect(back.moves).toEqual(was.moves);
    expect(actSprite(back, { do: 'copy', id: 1 }).last).toBe(more.last + 1);
  });

  it('has the same rounds, notes and way back as any drawing', async () => {
    const { at, studio, shots } = studioWith(practiceDrawer(0));
    const id = studio.make('/p', 'sprite', 'A hero with a lantern');
    await quiet(studio, id);
    const first = studio.get(id).rounds[0]!.versions;
    expect(first.map((v) => v.name)).toEqual(SPRITES.map((s) => s.name));
    expect(readdirSync(join(at, id)).filter((f) => f.endsWith('.html'))).toEqual([]);
    // the agent sees it on a light and on a dark ground
    expect(shots.mock.calls.every((c) => (c as unknown[])[3] === true)).toBe(true);

    const v = first[0]!, was = await studio.html(id, v.id);
    await studio.edit(id, v.id, writeSprite(actSprite(readSprite(was), { do: 'paint', id: 1, cells: [[0, 0]], colour: 'y' })));
    expect(readSprite(await studio.html(id, v.id)).moves[0]!.pictures[0]!.rows[0]![0]).toBe('y');
    await expect(studio.edit(id, v.id, '<html></html>')).rejects.toThrow();
    studio.undo(id, v.id);
    expect(await studio.html(id, v.id)).toBe(was);

    studio.note(id, { version: v.id, part: 'Lantern yellow, picture 1 of Walk', at: [1, 0, 12, 11, 3, 2], text: 'Orange' });
    await studio.again(id, v.id, '', false);
    await quiet(studio, id);
    const next = readSprite(await studio.html(id, studio.get(id).rounds[1]!.versions[0]!.id)), old = readSprite(was);
    expect(next.moves[0]!.pictures[0]!.rows).not.toEqual(old.moves[0]!.pictures[0]!.rows);
    expect(next.moves[0]!.pictures.slice(1)).toEqual(old.moves[0]!.pictures.slice(1));
    expect(studio.get(id).notes).toEqual([]);
  });

  it('is changed by an agent picture by picture, and it hears what it miscounted', async () => {
    const show = vi.fn(async (_s: Sheet) => []);
    const answers: { isError?: boolean; content: { text?: string }[] }[] = [];
    let allowed: string[] = [];
    const draw = drawer(async function* ({ options }: { options?: Options }) {
      allowed = options!.allowedTools!;
      const tools = (options!.mcpServers!.easel as unknown as { instance: { _registeredTools: Record<string, { handler: (a: unknown, x: unknown) => Promise<never> }> } }).instance._registeredTools;
      answers.push(await tools.redraw!.handler({ letter: 'B', pictures: [{ id: 2, rows: ['....', '.rr.', '.k'] }] }, {}));
      answers.push(await tools.redraw!.handler({ letter: 'B', pictures: [{ id: 9, rows: DOT.moves[0]!.pictures[0]!.rows }] }, {}));
      answers.push(await tools.redraw!.handler({ letter: 'B', pictures: [{ id: 2, rows: ['kkkk', '.rr.', '.rk.'] }] }, {}));
      yield { type: 'result', subtype: 'success', is_error: false } as never;
    } as never);
    await draw({ folder: '/p', shape: 'sprite', words: 'Hat', notes: [], three: false, from: { letter: 'B', name: 'Dot', idea: '', html: text }, stop: new AbortController(), show, doing: () => {} });
    expect(allowed).toContain('mcp__easel__redraw');
    expect(answers.map((a) => !!a.isError)).toEqual([true, true, false]);
    expect(answers[0]!.content[0]!.text).toContain('has 2 pixels, should be 4');
    expect(answers[1]!.content[0]!.text).toContain('no picture with id 9');
    expect(show).toHaveBeenCalledTimes(1);
    const made = readSprite(show.mock.calls[0]![0].html);
    expect(rows(made, 2)[0]).toBe('kkkk');
    expect(rows(made, 1)).toEqual(rows(DOT, 1));
  });

  it('takes a new colour, a speed and a name together with the pictures', () => {
    const s = readSprite(redrawn(text, { colours: [{ key: 'w', name: 'White', colour: '#ffffff' }, { key: 'r', colour: '#aa0000' }], moves: [{ name: 'Walk', speed: 12, rename: 'Run' }], pictures: [{ id: 5, rows: ['wwww', 'w..w', 'wwww'] }] }));
    expect(s.colours).toMatchObject({ r: { name: 'Red', colour: '#aa0000' }, w: { name: 'White' } });
    expect(s.moves[0]).toMatchObject({ name: 'Run', speed: 12 });
    expect(rows(s, 5)[0]).toBe('wwww');
    expect(() => redrawn(text, { colours: [{ key: 'w', name: 'White' }] })).toThrow(/colours\.w\.colour/);
    expect(() => redrawn(text, { moves: [{ name: 'Fly' }] })).toThrow(/no movement called Fly/);
  });

  it('tells the agent which pixels a note is about', () => {
    const asked = (at: number[]) => drawPrompt({ shape: 'sprite', words: '', three: false, notes: [{ part: 'Red', at, text: 'Swings' }], from: { letter: 'A', name: 'Dot', idea: '', html: text } });
    expect(asked([1, 1, 2, 0, 3, 1])).toContain('1. At "Red" (picture id 1, and the same in every picture of its movement, 3 wide and 1 high from column 2, row 0');
    expect(asked([5, 0])).toContain('(picture id 5, all of it): Swings');
    expect(asked([7, 0])).toContain('this picture is gone');
  });

  it('is handed to a session in files it may read, named for what they are', () => {
    const file = '/x/cairvio-pointed/s1/sprite-17/sheet.png';
    expect(isPointed(file)).toBe(true);
    expect(isPointed('/x/elsewhere/s1/sprite-17/sheet.png')).toBe(false);
    expect(JSON.stringify(stepFor('1', 'Read', { file_path: file }))).toContain('The sprite you picked');
  });
});
