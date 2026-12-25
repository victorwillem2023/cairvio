// How the code of an app is divided, as a drawing: sheets that lie over each other, floors that rest on each other, or drawers beside
// each other. Here is only where everything stands; Chosen.tsx draws it, and engine/divided.ts reads what an agent wrote.

/** `parts` from top to bottom, or from left to right for drawers. Names on one floor stand beside each other. `on`: the small part that all drawers of the row share. */
export interface ShapeRow { as: 'sheets' | 'floors' | 'drawers'; parts: string[][]; on?: string }
/** `so`: what a wish of the person did to the shape, with the parts that came from it. */
export interface Because { want: string; so: string; why?: string; parts: string[] }
/** Another shape, and what gets harder with it. `parts`: where that is. */
export interface Instead { name: string; but: string; rows: ShapeRow[]; parts: string[] }
export interface Divided { name: string; rows: ShapeRow[]; because: Because[]; instead: Instead[] }

export const partsOf = (rows: ShapeRow[]): string[] => rows.flatMap((r) => [...r.parts.flat(), ...(r.on ? [r.on] : [])]);

/** What is drawn of one part. `faces`: the points of each side. `label`: where its name stands. */
export interface Drawn { name: string; as: ShapeRow['as'] | 'on'; faces: { side: 'top' | 'left' | 'right' | 'line'; points: string }[]; label: { x: number; y: number; end: boolean } }
export interface Drawing { parts: Drawn[]; /** Dotted lines from the drawers to what they share. */ ties: string[]; view: [x: number, y: number, wide: number, high: number] }

export const LETTERS = 14;
/** How long a name is at most. Not measured, so a little too long rather than too short. */
const long = (s: string) => s.length * LETTERS * .6;
const ACROSS = .87, DOWN = .44, WIDE = 104, SHEETS = 46, FLOOR = 36, FLOORS = 54, DRAWER = 44, BESIDE = 12;

export function drawingOf(rows: ShapeRow[]): Drawing {
  const parts: Drawn[] = [], ties: string[] = [];
  // x runs down to the right, y down to the left, and z up
  const at = (o: [number, number], x: number, y: number, z: number): [number, number] => [Math.round((o[0] + (x - y) * ACROSS) * 10) / 10, Math.round((o[1] + (x + y) * DOWN - z) * 10) / 10];
  const line = (o: [number, number], ps: [number, number, number][]) => ps.map((p) => at(o, ...p).join(',')).join(' ');
  const box = (o: [number, number], x: number, y: number, z: number, w: number, d: number, h: number): Drawn['faces'] => [
    { side: 'left', points: line(o, [[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]]) },
    { side: 'right', points: line(o, [[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]]) },
    { side: 'top', points: line(o, [[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]) },
  ];
  let top = 0;
  for (const r of rows) {
    const n = r.parts.length;
    if (r.as === 'drawers') {
      const all = r.parts.flat(), o: [number, number] = [-((all.length * DRAWER - DRAWER) / 2) * ACROSS, top + DRAWER];
      const low = top + DRAWER + (all.length * DRAWER + DRAWER) * DOWN;
      if (r.on) {
        const w = Math.max(DRAWER, all.length * DRAWER * .55), p: [number, number] = [-((w - DRAWER) / 2) * ACROSS, low + 34];
        const [x, y] = at(p, w, 0, 0);
        parts.push({ name: r.on, as: 'on', faces: box(p, 0, 0, 0, w, DRAWER, 22), label: { x: x + BESIDE, y: y - 5, end: false } });
        all.forEach((_, i) => ties.push(`${at(o, (i + .5) * DRAWER, DRAWER, 0).join(',')} ${at(p, ((i + .5) * w) / all.length, DRAWER / 2, 22).join(',')}`));
        top = low + 34 + (w + DRAWER) * DOWN + 14;
      } else top = low + 24;
      all.forEach((name, i) => {
        const [x, y] = at(o, (i + .4) * DRAWER, DRAWER, 0), h = 36;
        parts.push({ name, as: 'drawers', faces: [...box(o, i * DRAWER, 0, 0, DRAWER - 3, DRAWER, h), { side: 'line', points: line(o, [[(i + .3) * DRAWER, DRAWER, h * .62], [(i + .62) * DRAWER, DRAWER, h * .62]]) }], label: { x, y: y + 17, end: true } });
      });
      continue;
    }
    const flat = r.as === 'sheets', step = flat ? SHEETS : FLOORS, thick = flat ? 0 : FLOOR;
    // the lowest first, so what lies higher is drawn over it
    for (let i = n - 1; i >= 0; i--) {
      const o: [number, number] = [0, top + thick + i * step], names = r.parts[i]!, w = WIDE / names.length, [x, y] = at(o, WIDE, 0, thick / 2);
      names.forEach((name, k) => parts.push({
        name, as: r.as,
        faces: flat ? [{ side: 'top', points: line(o, [[k * w, 0, 0], [(k + 1) * w, 0, 0], [(k + 1) * w, WIDE, 0], [k * w, WIDE, 0]]) }] : box(o, k * w, 0, 0, w - (names.length > 1 ? 3 : 0), WIDE, thick),
        label: { x: x + BESIDE, y: y + 5 + (k - (names.length - 1) / 2) * 17, end: false },
      }));
    }
    top += thick + (n - 1) * step + 2 * WIDE * DOWN + 14;
  }
  const xs: number[] = [], ys: number[] = [];
  for (const p of parts) {
    for (const f of p.faces) for (const q of f.points.split(' ')) { const [x, y] = q.split(',').map(Number); xs.push(x!); ys.push(y!); }
    xs.push(p.label.x, p.label.x + (p.label.end ? -long(p.name) : long(p.name))); ys.push(p.label.y - LETTERS, p.label.y + 5);
  }
  const [x, y] = [Math.min(...xs) - 6, Math.min(...ys) - 6];
  return { parts, ties, view: [x, y, Math.max(...xs) + 6 - x, Math.max(...ys) + 6 - y].map(Math.round) as Drawing['view'] };
}
