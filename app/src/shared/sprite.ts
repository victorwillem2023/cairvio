/**
 * A sprite as a file of plain data: pixels as letters, so an agent can write it and nothing in it can run.
 * Each row of a picture is a text with one sign for each pixel: the letter of a colour, or a dot where you look through it.
 */
export interface Colour { name: string; colour: string }
/** One picture of a movement. Its id stays the same, because notes hang on it. */
export interface Picture { id: number; rows: string[] }
/** `speed`: how many pictures in a second. */
export interface Movement { name: string; speed: number; pictures: Picture[] }
export interface Sprite {
  /** Width and height in pixels, the same for every picture. */
  size: [number, number];
  colours: Record<string, Colour>;
  moves: Movement[];
  /** The highest id a picture ever had here. */
  last: number;
}
/** A piece of a picture: from the left, from the top, how wide and how high. */
export type Area = [number, number, number, number];

export const EMPTY = '.';
export const SPRITE_MOST = { side: 64, colours: 40, moves: 12, pictures: 32, speed: 30, pixels: 120_000, text: 240_000 };
const MOST = SPRITE_MOST;
const KEYS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

type Any = Record<string, unknown>;
const isObject = (v: unknown): v is Any => typeof v === 'object' && v !== null && !Array.isArray(v);
const wrong = (where: string, what: string): never => { throw Error(`${where}: ${what}`); };
const object = (v: unknown, where: string): Any => (isObject(v) ? v : wrong(where, 'should be an object'));
const list = (v: unknown, where: string, most: number): unknown[] => (!Array.isArray(v) || !v.length ? wrong(where, 'should be a list with something in it') : v.length > most ? wrong(where, `holds more than ${most}`) : v);
const whole = (v: unknown, where: string, min: number, max: number): number => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? v as number : wrong(where, `should be a whole number from ${min} to ${max}`));
/** One line without control characters: these words are shown to the person. */
function words(v: unknown, where: string): string {
  const said = typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 40) : '';
  return said || wrong(where, 'should be a few words');
}

/** Keeps only what belongs in a sprite. Everything that is wrong with the rows is said at once, because a writer miscounts more than one. */
export function readSprite(text: string): Sprite {
  if (text.length > MOST.text * 2) throw Error('This sprite is too big. Use fewer or smaller pictures.');
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { throw Error(`This is not JSON: ${e instanceof Error ? e.message : ''}`); }
  const s = object(raw, 'the sprite');
  const sides = list(s.size, 'size', 2);
  const size: [number, number] = [whole(sides[0], 'size[0]', 1, MOST.side), whole(sides[1], 'size[1]', 1, MOST.side)];
  const given = Object.entries(object(s.colours, 'colours'));
  if (!given.length) wrong('colours', 'should hold at least one colour');
  if (given.length > MOST.colours) wrong('colours', `holds more than ${MOST.colours}`);
  const colours = Object.fromEntries(given.map(([k, v]) => {
    if (k.length !== 1 || !KEYS.includes(k)) wrong(`colours.${k.slice(0, 20)}`, 'should be under one letter or digit');
    const c = object(v, `colours.${k}`);
    return [k, { name: words(c.name, `colours.${k}.name`), colour: typeof c.colour === 'string' && /^#[\da-f]{6}$/i.test(c.colour) ? c.colour.toLowerCase() : wrong(`colours.${k}.colour`, 'should be a colour like #f7c948') }];
  }));
  const faults: string[] = [], ids = new Set<number>();
  const moves = list(s.moves, 'moves', MOST.moves).map((v, i): Movement => {
    const at = `moves[${i}]`, m = object(v, at);
    const pictures = list(m.pictures, `${at}.pictures`, MOST.pictures).map((p, j): Picture => {
      const here = `${at}.pictures[${j}]`, o = object(p, here), id = whole(o.id, `${here}.id`, 1, 1e9);
      if (ids.has(id)) wrong(`${here}.id`, `${id} is used twice`);
      ids.add(id);
      return { id, rows: rowsOf(o.rows, `${here}.rows`, size, colours, faults) };
    });
    const speed = m.speed ?? 8;
    if (typeof speed !== 'number' || !(speed >= 1 && speed <= MOST.speed)) wrong(`${at}.speed`, `should be a number from 1 to ${MOST.speed}`);
    return { name: words(m.name, `${at}.name`), speed: speed as number, pictures };
  });
  const twice = moves.find((m, i) => moves.findIndex((x) => x.name === m.name) < i);
  if (twice) throw Error(`Two movements are called “${twice.name}”. Give each a name of its own.`);
  if (faults.length) throw Error(`${faults.slice(0, 12).join('\n')}${faults.length > 12 ? `\nand ${faults.length - 12} more` : ''}`);
  if (ids.size * size[0] * size[1] > MOST.pixels) throw Error('This sprite is too big. Use fewer or smaller pictures.');
  return { size, colours, moves, last: Math.max(...ids, Number.isInteger(s.last) && (s.last as number) <= 1e9 ? s.last as number : 0) };
}
function rowsOf(v: unknown, where: string, [wide, high]: [number, number], colours: Record<string, Colour>, faults: string[]): string[] {
  if (!Array.isArray(v) || v.some((r) => typeof r !== 'string')) return wrong(where, 'should be a list of texts');
  const rows = v as string[];
  if (rows.length !== high) faults.push(`${where}: has ${rows.length} rows, should be ${high}`);
  rows.slice(0, MOST.side).forEach((r, y) => {
    if (r.length !== wide) faults.push(`${where}[${y}]: "${r.slice(0, 70)}" has ${r.length} pixels, should be ${wide}`);
    const strange = [...r].find((c) => c !== EMPTY && !Object.hasOwn(colours, c));
    if (strange) faults.push(`${where}[${y}]: "${strange}" is not one of the colours`);
  });
  return rows;
}

export function writeSprite(s: Sprite): string {
  const text = JSON.stringify(s, null, 1);
  if (text.length > MOST.text) throw Error('This sprite is too big. Use fewer or smaller pictures.');
  return text;
}

export const moveOf = (s: Sprite, id: number) => s.moves.find((m) => m.pictures.some((p) => p.id === id));
export const pictureOf = (s: Sprite, id: number) => s.moves.flatMap((m) => m.pictures).find((p) => p.id === id);
/** "Picture 2 of Walk" */
export function placeOf(s: Sprite, id: number): string {
  const m = moveOf(s, id);
  return m ? `Picture ${m.pictures.findIndex((p) => p.id === id) + 1} of ${m.name}` : 'A picture that is gone';
}

const inside = (rows: string[], x: number, y: number) => y >= 0 && y < rows.length && x >= 0 && x < rows[0]!.length;
/** The pixels of one colour that hang together with this one. */
export function patchAt(rows: string[], x: number, y: number): [number, number][] {
  if (!inside(rows, x, y)) return [];
  const colour = rows[y]![x], seen = new Set<number>(), wide = rows[0]!.length, out: [number, number][] = [], next: [number, number][] = [[x, y]];
  while (next.length) {
    const [a, b] = next.pop()!;
    if (!inside(rows, a, b) || rows[b]![a] !== colour || seen.has(b * wide + a)) continue;
    seen.add(b * wide + a);
    out.push([a, b]);
    next.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
  }
  return out;
}
export function around(cells: [number, number][]): Area {
  const xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y), x = Math.min(...xs), y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x + 1, Math.max(...ys) - y + 1];
}
/** The colour there is most of in an area. */
export function mostIn(rows: string[], [x, y, w, h]: Area): string | null {
  const count = new Map<string, number>();
  for (const r of rows.slice(y, y + h)) for (const c of r.slice(x, x + w)) if (c !== EMPTY) count.set(c, (count.get(c) ?? 0) + 1);
  return [...count].sort(([, a], [, b]) => b - a)[0]?.[0] ?? null;
}
/** The pixels from one to the other, so a quick stroke has no holes. */
export function line([x, y]: [number, number], [to, down]: [number, number]): [number, number][] {
  const n = Math.max(Math.abs(to - x), Math.abs(down - y), 1);
  return Array.from({ length: n + 1 }, (_, i) => [Math.round(x + ((to - x) * i) / n), Math.round(y + ((down - y) * i) / n)]);
}

/** What a person can do by hand. `ids`: the pictures it is done in. */
export type SpriteAct =
  | { do: 'paint'; id: number; cells: [number, number][]; colour: string }
  | { do: 'shift'; ids: number[]; area: Area; by: [number, number] }
  | { do: 'flip' | 'clear'; ids: number[]; area: Area }
  | { do: 'spread'; id: number; area: Area }
  | { do: 'rows'; pictures: Picture[] }
  | { do: 'colour'; key: string; set: Partial<Colour> }
  | { do: 'add-colour'; colour: string }
  | { do: 'copy' | 'remove'; id: number }
  | { do: 'order'; id: number; by: number }
  | { do: 'move'; at: number; set: Partial<Pick<Movement, 'name' | 'speed'>> }
  | { do: 'add-move'; id: number };

const changed = (s: Sprite, ids: number[], how: (rows: string[]) => string[]): Sprite => ({ ...s, moves: s.moves.map((m) => ({ ...m, pictures: m.pictures.map((p) => (ids.includes(p.id) ? { ...p, rows: how(p.rows) } : p)) })) });
function put(rows: string[], cells: [number, number, string][]): string[] {
  const grid = rows.map((r) => [...r]);
  for (const [x, y, c] of cells) if (inside(rows, x, y)) grid[y]![x] = c;
  return grid.map((r) => r.join(''));
}
const cellsIn = (rows: string[], [x, y, w, h]: Area): [number, number, string][] => rows.slice(y, y + h).flatMap((r, j) => [...r.slice(x, x + w)].map((c, i): [number, number, string] => [x + i, y + j, c]));
/** Can this piece go there without pixels falling off the edge? */
const fits = (rows: string[], area: Area, [dx, dy]: [number, number]) => cellsIn(rows, area).every(([x, y, c]) => c === EMPTY || inside(rows, x + dx, y + dy));

/** A changed copy. What can't be done leaves it as it was. The result has been read again, so it always fits. */
export function actSprite(s: Sprite, a: SpriteAct): Sprite {
  const next = changedBy(s, a);
  return next === s ? s : readSprite(JSON.stringify(next));
}
function changedBy(s: Sprite, a: SpriteAct): Sprite {
  switch (a.do) {
    case 'paint': return changed(s, [a.id], (rows) => put(rows, a.cells.map(([x, y]) => [x, y, a.colour])));
    case 'shift': {
      if (!a.ids.every((id) => { const p = pictureOf(s, id); return !p || fits(p.rows, a.area, a.by); })) return s;
      return changed(s, a.ids, (rows) => {
        const cells = cellsIn(rows, a.area).filter(([, , c]) => c !== EMPTY);
        return put(put(rows, cells.map(([x, y]) => [x, y, EMPTY])), cells.map(([x, y, c]) => [x + a.by[0], y + a.by[1], c]));
      });
    }
    case 'flip': return changed(s, a.ids, (rows) => put(rows, cellsIn(rows, a.area).map(([x, y, c]) => [2 * a.area[0] + a.area[2] - 1 - x, y, c])));
    case 'clear': return changed(s, a.ids, (rows) => put(rows, cellsIn(rows, a.area).map(([x, y]) => [x, y, EMPTY])));
    case 'spread': {
      const from = pictureOf(s, a.id), move = moveOf(s, a.id);
      return from && move ? changed(s, move.pictures.map((p) => p.id), (rows) => put(rows, cellsIn(from.rows, a.area))) : s;
    }
    case 'rows': {
      const gone = a.pictures.find((p) => !pictureOf(s, p.id));
      if (gone) throw Error(`There is no picture with id ${gone.id}`);
      return { ...s, moves: s.moves.map((m) => ({ ...m, pictures: m.pictures.map((p) => a.pictures.find((n) => n.id === p.id) ?? p) })) };
    }
    // a key that isn't there yet is a new colour; reading it again says when half of it is missing
    case 'colour': return { ...s, colours: { ...s.colours, [a.key]: { ...s.colours[a.key], ...a.set } as Colour } };
    case 'add-colour': {
      const key = [...KEYS].find((k) => !Object.hasOwn(s.colours, k)), n = Object.keys(s.colours).length;
      return key && n < MOST.colours ? { ...s, colours: { ...s.colours, [key]: { name: `Colour ${n + 1}`, colour: a.colour } } } : s;
    }
    case 'copy': return { ...s, last: s.last + 1, moves: s.moves.map((m) => ({ ...m, pictures: m.pictures.flatMap((p) => (p.id === a.id && m.pictures.length < MOST.pictures ? [p, { ...p, id: s.last + 1 }] : [p])) })) };
    case 'remove': {
      if (s.moves.flatMap((m) => m.pictures).length < 2) return s;
      return { ...s, moves: s.moves.map((m) => ({ ...m, pictures: m.pictures.filter((p) => p.id !== a.id) })).filter((m) => m.pictures.length) };
    }
    case 'order': return { ...s, moves: s.moves.map((m) => {
      const from = m.pictures.findIndex((p) => p.id === a.id), to = from + a.by;
      if (from < 0 || to < 0 || to >= m.pictures.length) return m;
      const pictures = [...m.pictures];
      pictures.splice(to, 0, ...pictures.splice(from, 1));
      return { ...m, pictures };
    }) };
    case 'move': return { ...s, moves: s.moves.map((m, i) => (i === a.at ? { ...m, ...a.set } : m)) };
    case 'add-move': {
      const p = pictureOf(s, a.id);
      let n = s.moves.length + 1;
      while (s.moves.some((m) => m.name === `Movement ${n}`)) n++;
      return p && s.moves.length < MOST.moves ? { ...s, last: s.last + 1, moves: [...s.moves, { name: `Movement ${n}`, speed: 8, pictures: [{ ...p, id: s.last + 1 }] }] } : s;
    }
  }
}

/** One path for each colour of a picture, with pixels beside each other as one piece. */
export function pathsOf(rows: string[], left = 0): Map<string, string> {
  const out = new Map<string, string>();
  rows.forEach((r, y) => {
    for (const m of r.matchAll(/([^.])\1*/g)) out.set(m[1]!, `${out.get(m[1]!) ?? ''}M${left + m.index} ${y}h${m[0].length}v1h-${m[0].length}z`);
  });
  return out;
}

const escaped = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** What a sprite stands on by day and by night. */
export const GROUND = { day: '#e4e2da', night: '#17171b' };
/** A still page that shows it: the first movement plays, and every picture stands below it. Nothing in it needs a script. */
export function spritePage(s: Sprite, dark: boolean): string {
  const [w, h] = s.size, WIDE = 1280, HIGH = 800;
  const svg = (rows: string[][], scale: number, more = '') => {
    const paths = rows.map((r, i) => [...pathsOf(r, i * w)].map(([k, path]) => `<path fill="${s.colours[k]!.colour}" d="${path}"/>`).join('')).join('');
    return `<svg ${more} viewBox="0 0 ${w * rows.length} ${h}" width="${w * rows.length * scale}" height="${h * scale}" shape-rendering="crispEdges">${paths}</svg>`;
  };
  const all = s.moves.flatMap((m) => m.pictures.map((p, i) => ({ p, name: `${m.name} ${i + 1}` })));
  const stage = all.length === 1 ? HIGH : all.length > 8 ? 320 : 480, first = s.moves[0]!, n = first.pictures.length;
  const big = Math.max(1, Math.floor(Math.min((stage - 60) / h, (WIDE - 120) / w)));
  let small = 14;
  const room = (k: number) => Math.ceil(all.length / Math.max(1, Math.floor((WIDE - 40) / (Math.max(w * k, 56) + 14)))) * (h * k + 34);
  while (small > 0.25 && room(small) > HIGH - stage - 30) small -= 0.25;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sprite</title><style>
html, body { margin: 0; height: 100%; overflow: hidden; background: ${dark ? GROUND.night : GROUND.day}; color: ${dark ? '#b0b0b8' : '#55534c'}; font: 13px system-ui, sans-serif; } svg { display: block; }
.stage { height: ${stage}px; display: grid; place-items: center; } .stage div { width: ${w * big}px; height: ${h * big}px; overflow: hidden; } .plays { animation: plays ${n / first.speed}s steps(${n}) infinite; } @keyframes plays { to { transform: translateX(-100%); } }
ul { margin: 0; padding: 10px 20px 0; list-style: none; display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 14px; border-top: 1px solid ${dark ? '#303036' : '#cbc8bd'}; } li { min-width: 56px; display: grid; justify-items: center; gap: 4px; }
@media (prefers-reduced-motion: reduce) { .plays { animation: none; } }
</style></head><body><div class="stage"><div>${svg(first.pictures.map((p) => p.rows), big, 'class="plays"')}</div></div>${all.length > 1 ? `<ul>${all.map(({ p, name }) => `<li>${svg([p.rows], small)}${escaped(name)}</li>`).join('')}</ul>` : ''}</body></html>`;
}

/** All pictures in one see-through picture, a row for each movement, with where each one is. The list is in the way Aseprite writes it, which game engines read. */
export function sheetOf(s: Sprite, image = 'sheet.png') {
  const [w, h] = s.size, width = w * Math.max(...s.moves.map((m) => m.pictures.length)), height = h * s.moves.length;
  /** Blue, green, red and how solid, for each pixel. */
  const pixels = new Uint8Array(width * height * 4);
  const frames: object[] = [], frameTags: object[] = [];
  s.moves.forEach((m, row) => {
    frameTags.push({ name: m.name, from: frames.length, to: frames.length + m.pictures.length - 1, direction: 'forward' });
    m.pictures.forEach((p, i) => {
      frames.push({ filename: `${m.name} ${i + 1}`, frame: { x: i * w, y: row * h, w, h }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h }, duration: Math.round(1000 / m.speed) });
      p.rows.forEach((r, y) => [...r].forEach((c, x) => {
        if (c === EMPTY) return;
        const rgb = parseInt(s.colours[c]!.colour.slice(1), 16);
        pixels.set([rgb & 255, (rgb >> 8) & 255, rgb >> 16, 255], ((row * h + y) * width + i * w + x) * 4);
      }));
    });
  });
  return { width, height, pixels, list: { frames, meta: { app: 'Cairvio', version: '1', image, format: 'RGBA8888', size: { w: width, h: height }, scale: '1', frameTags } } };
}
