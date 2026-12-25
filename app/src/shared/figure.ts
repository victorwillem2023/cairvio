/**
 * A character drawn from a short list of choices. One list gives every view, so a changed colour shows everywhere at once and nothing can differ
 * between two pictures. Heights are in centimetres: the feet stand at 0, up is minus.
 */
export const HATS = { none: 'Nothing', point: 'Pointed hat', rain: 'Rain hat', wool: 'Woolly hat', cap: 'Cap', kerchief: 'Headscarf', hood: 'Hood', helmet: 'Helmet', crown: 'Crown' };
export const HAIRS = { short: 'Short hair', bob: 'Hair to the chin', braids: 'Braids', bun: 'A bun', curls: 'Curls', bald: 'No hair' };
export const COATS = { long: 'Long coat', short: 'Short coat', shirt: 'Shirt', dress: 'Long dress', poncho: 'Poncho', armour: 'Armour' };
export const BEARDS = { none: 'No beard', full: 'Full beard', moustache: 'Moustache' };
export const EXTRAS = { none: 'Nothing', scarf: 'Scarf', cape: 'Cape', shawl: 'Shawl', belt: 'Belt', rope: 'A coil of rope', keys: 'A ring of keys', pack: 'Backpack' };
export const PARTS = { hat: HATS, hair: HAIRS, coat: COATS, beard: BEARDS, extra: EXTRAS };
export const COLOURS = { skin: 'Skin', hair: 'Hair', hat: 'On the head', coat: 'Body', extra: 'Worn or carried', legs: 'Trousers', boots: 'Boots' };
export const MOODS = { calm: 'Calm', happy: 'Happy', afraid: 'Afraid', sad: 'Sad', stubborn: 'Stubborn', surprised: 'Surprised' };
export type Part = keyof typeof PARTS;
export type Mood = keyof typeof MOODS;
export type View = 'front' | 'side' | 'back';
export const VIEWS: View[] = ['front', 'side', 'back'];
/** `head`: how wide the head is, and `shoulders` those, in centimetres. */
export interface Figure { height: number; head: number; shoulders: number; shapes: Record<Part, string>; colours: Record<string, string> }

type Point = [x: number, y: number];
/** Lighter above 0, darker below it. */
export const mix = (hex: string, k: number) => { const to = k < 0 ? 0 : 255, a = Math.abs(k); return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - a) + to * a).toString(16).padStart(2, '0')).join('')}`; };
const n = (v: number) => String(Math.round(v * 10) / 10);
const shape = (p: Point[], fill: string) => `<polygon points="${p.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${fill}"/>`;
const round = (x: number, y: number, r: number, fill: string, ry = r) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(r)}" ry="${n(ry)}" fill="${fill}"/>`;
const line = (d: string, colour: string, width: number) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"/>`;
const box = (x: number, y: number, to: number, down: number, fill: string) => shape([[x, y], [to, y], [to, down], [x, down]], fill);
/** The same on the left and the right, given as its right half. The right side lies in the shade. */
const even = (p: Point[], fill: string, shade = -.2) => shape([...p, ...[...p].reverse().map(([x, y]): Point => [-x, y])], fill) + shape([[0, p[0]![1]], ...p, [0, p.at(-1)![1]]], mix(fill, shade));

/** What every part needs to know of the whole. */
interface Body { f: Figure; view: View; side: boolean; back: boolean; r: number; w: number; top: number; hem: number; wide: number; face: number; c: (part: string) => string; /** Points on the head, in halves of its width. */ on: (p: Point[]) => Point[] }
const CUTS: Record<string, [up: number, wide: number]> = { long: [.17, 1.4], short: [.4, 1.12], shirt: [.45, 1], dress: [.08, 1.75], poncho: [.42, 1.95], armour: [.42, 1.2] };
function bodyOf(f: Figure, view: View): Body {
  const r = f.head / 2, w = f.shoulders / 2, [up, wide] = CUTS[f.shapes.coat] ?? CUTS.long!, face = r - f.height;
  return { f, view, side: view === 'side', back: view === 'back', r, w, top: 2 * r - f.height + 1, hem: -f.height * up, wide: w * wide, face, c: (part) => f.colours[part] ?? '#888888', on: (p) => p.map(([x, y]) => [x * r, face + y * r]) };
}

function legs({ side, w, hem, f, c }: Body): string {
  const leg = (x: number, shade: number) => shape([[x - w * .24, hem - 6], [x + w * .24, hem - 6], [x + w * .22, -5], [x - w * .22, -5]], mix(c('legs'), shade))
    + shape([[x - w * .27, -f.height * .1], [x + w * .27, -f.height * .1], [x + w * (side ? .3 : .34), 0], [x - w * (side ? .62 : .34), 0]], mix(c('boots'), shade));
  return side ? leg(w * .14, -.25) + leg(-w * .06, 0) : leg(-w * .4, 0) + leg(w * .4, -.2);
}
function arms({ side, w, top, f, r, c }: Body): string {
  const long = (f.height - 2 * r) * .42, metal = f.shapes.coat === 'armour';
  const arm = (x: number, turn: number, shade: number) => `<g transform="translate(${n(x)} ${n(top + w * .26)}) rotate(${turn})">${shape([[-w * .2, long - 2], [w * .2, long - 2], [w * .17, long + w * .3], [-w * .17, long + w * .3]], mix(c('skin'), shade))}${shape([[-w * .24, -w * .1], [w * .24, -w * .1], [w * .27, long], [-w * .27, long]], mix(c('coat'), shade))}${shape([[-w * .28, long - w * .16], [w * .28, long - w * .16], [w * .29, long + 1], [-w * .29, long + 1]], mix(c('coat'), shade - .14))}${metal ? round(0, 0, w * .4, mix(c('coat'), shade + .18), w * .34) : ''}</g>`;
  return side ? arm(w * .02, 5, -.1) : arm(-w * .86, 9, -.03) + arm(w * .86, -9, -.26);
}
/** The front of what they wear: buttons, pockets, an apron or plates. */
function clothing({ w, top, hem, wide, c, f }: Body): string {
  const { coat } = f.shapes, cloth = c('coat'), high = hem - top, out = [even([[w * .42, top], [w * .5, top + 2], [w * .1, top + w * .72], [0, top + w * .5]], mix(cloth, .16))];
  if (coat === 'long' || coat === 'short') {
    out.push(line(`M0 ${n(top + w * .7)}V${n(hem)}`, mix(cloth, -.4), .9));
    for (let i = 0; i < 3; i++) out.push(round(-w * .16, top + w * .95 + i * w * .55, w * .075, mix(cloth, .5)));
  }
  if (coat === 'dress') out.push(even([[w * .5, top + high * .36], [w * .72, hem - 7], [0, hem - 7]], mix(cloth, .32), -.14));
  if (coat === 'long') for (const s of [-1, 1]) out.push(box(s * w * .42, top + high * .6, s * w * .86, top + high * .6 + 3, mix(cloth, -.34)));
  if (coat === 'poncho') out.push(box(-wide * .8, hem - 13, wide * .8, hem - 9, mix(cloth, .3)));
  if (coat === 'armour') out.push(even([[w * .8, top + high * .1], [w * .7, top + high * .55], [0, top + high * .68]], mix(cloth, .22)), even([[w * .96, hem - high * .2], [wide, hem], [0, hem]], mix(cloth, -.2)));
  return out.join('');
}
function coat(b: Body): string {
  const { side, back, w, top, hem, wide, c } = b, cloth = c('coat'), half = (top + hem) / 2, at = (y: number, k = 1) => w * .98 + (wide - w * .98) * ((y - top) / (hem - top)) * k;
  if (side) {
    const right: Point[] = [[w * .36, top], [w * .64, top + 6], [at(half) * .68, half], [wide * .76, hem]];
    return shape([[-w * .4, top], [-w * .66, top + 6], [-at(half) * .72, half], [-wide * .78, hem], ...[...right].reverse()], cloth) + shape([[w * .1, top], ...right, [w * .2, hem]], mix(cloth, -.2)) + shape([[-wide * .78, hem], [wide * .76, hem], [wide * .74, hem - 4], [-wide * .76, hem - 4]], mix(cloth, -.3));
  }
  const all = even([[w * .42, top], [w, top + w * .28], [at(half, .8), half], [wide, hem]], cloth) + even([[at(hem - 4), hem - 4], [wide, hem]], mix(cloth, -.16));
  if (!back) return all + clothing(b);
  const belt = top + (hem - top) * .46;
  return all + line(`M0 ${n(top + 4)}V${n(hem)}`, mix(cloth, -.36), .9) + box(-w * .5, belt, w * .5, belt + 4, mix(cloth, -.34));
}
/** What hangs behind them, seen from the front, or in front of all when seen from the back. */
function behind({ f, side, back, w, top, hem, wide, c }: Body): string {
  const { extra } = f.shapes, colour = c('extra'), low = Math.max(hem, -f.height * .14);
  if (extra === 'cape') return side ? shape([[-w * .1, top], [w * .5, top], [wide * 1.15, low], [w * .3, low]], mix(colour, -.12)) : even([[w * .55, top - 1], [w * 1.12, top + w * .4], [Math.max(wide, w * 1.2) * 1.18, low], [0, low + 2]], mix(colour, back ? 0 : -.25));
  if (extra === 'pack') return side ? shape([[w * .5, top + 3], [w * 1.35, top + 6], [w * 1.45, top + w * 2.1], [w * .5, top + w * 2.2]], mix(colour, -.1)) : back ? even([[w * .7, top + 2], [w * .82, top + w * 1.9], [0, top + w * 2]], colour) + box(-w * .5, top + w * 1.05, w * .5, top + w * 1.7, mix(colour, -.22)) : '';
  return '';
}
function carried({ f, side, back, w, top, hem, wide, c }: Body): string {
  const { extra } = f.shapes, colour = c('extra'), high = hem - top;
  if (extra === 'rope') return side ? line(`M${n(-w * .3)} ${n(top + 4)}Q${n(-w * .6)} ${n(top + w)} ${n(w * .3)} ${n(top + w * 2)}`, colour, 4) : [0, 3.6].map((o) => { const s = back ? 1 : -1; return line(`M${n(s * w * .8)} ${n(top + w * .2 + o)}Q${n(-s * w * .1)} ${n(top + w * .9 + o)} ${n(-s * w * .86)} ${n(top + w * 1.9 + o)}`, o ? mix(colour, -.25) : colour, 3); }).join('');
  if (extra === 'keys' && !back) { const x = -w * (side ? .5 : .55), y = top + high * .44; return line(`M${n(x - 4.4)} ${n(y + 4)}a4.400 4.400 0 1 0 8.800 0a4.400 4.400 0 1 0 -8.800 0`, colour, 1.7) + [-3, 0, 3].map((o) => line(`M${n(x + o)} ${n(y + 8)}v${8 - Math.abs(o)}h2.4`, colour, 1.7)).join(''); }
  if (extra === 'belt') { const y = top + high * .56, half = (w * .98 + (wide - w * .98) * .56) * (side ? .72 : 1); return box(-half, y, half, y + 5, colour) + (back ? '' : box(side ? -half : -4, y - 1.500, side ? -half + 5 : 4, y + 6.500, mix(colour, .35))); }
  if (extra === 'pack' && !side && !back) return [-1, 1].map((s) => line(`M${n(s * w * .55)} ${n(top + 2)}V${n(top + w * 1.6)}`, colour, 3.4)).join('');
  if (extra === 'cape' && !back) return side ? '' : even([[w * .56, top - 2], [w * .8, top + 5], [0, top + 6]], colour);
  return '';
}
/** What lies over the shoulders, so over the arms too. */
function shoulders({ f, side, back, w, top, c }: Body): string {
  const { extra } = f.shapes, colour = c('extra');
  if (extra === 'shawl') return side ? shape([[-w * .5, top - 1], [w * .45, top - 1], [w * .8, top + w * 1.1], [w * .1, top + w * 1.5], [-w * .74, top + w * .8]], colour) : even([[w * .5, top - 2], [w * 1.22, top + w * .5], [w * 1.16, top + w * 1.05], [0, top + w * (back ? 2.1 : 1.65)]], colour);
  if (extra === 'scarf') return (side ? shape([[-w * .5, top - 3], [w * .46, top - 3], [w * .5, top + 5], [-w * .56, top + 6]], colour) : even([[w * .52, top - 3], [w * .66, top + 5], [0, top + 7]], colour)) + (back ? '' : shape([[-w * .42, top + 4], [-w * .02, top + 5], [-w * .1, top + w * 1.35], [-w * .5, top + w * 1.3]], mix(colour, -.1)));
  return '';
}

/** Of each mood: the brow at the nose and at the side, the eye, and the mouth. */
const FACES: Record<Mood, [number, number, number, string]> = { calm: [0, 0, .1, 'M-.22 .56Q0 .62 .22 .56'], happy: [-.05, -.03, .1, 'M-.3 .5Q0 .84 .3 .5Z'], afraid: [-.16, .05, .13, 'M-.24 .62L-.1 .55L.04 .62L.2 .55'], sad: [-.14, .07, .09, 'M-.24 .66Q0 .48 .24 .66'], stubborn: [.1, -.07, .085, 'M-.24 .6L.22 .56'], surprised: [-.17, -.15, .14, ''] };
function mouth({ r, face, side }: Body, mood: Mood): string {
  const d = FACES[mood][3], x = side ? -.62 : 0, k = side ? .55 : 1;
  return d ? `<g transform="translate(${n(x * r)} ${n(face)}) scale(${(r * k).toFixed(2)} ${r.toFixed(2)})"><path d="${d}" fill="${mood === 'happy' ? '#6b2632' : 'none'}" stroke="#5b2430" stroke-width=".07" stroke-linejoin="round"/></g>` : round(x * r, face + .6 * r, .11 * r * k, '#5b2430', .15 * r);
}
function features(b: Body, mood: Mood): string {
  const { r, face, side, f, c, on } = b, [inner, outer, eye] = FACES[mood], brow = mix(c('hair'), -.45), at = (x: number, y: number) => `${n(x * r)} ${n(face + y * r)}`, over = (x: number, to: number) => line(`M${at(x, -.25 + inner)}L${at(to, -.25 + outer)}`, brow, r * .1);
  if (side) return round(-.52 * r, face + .02 * r, eye * r * .7, '#1c1720', eye * r * 1.15) + over(-.74, -.34);
  return [-1, 1].map((s) => round(s * .38 * r, face + .03 * r, eye * r, '#1c1720', eye * r * 1.2) + round((s * .38 - .03) * r, face - .02 * r, eye * r * .3, '#ffffff') + over(s * .22, s * .56)).join('') + shape(on([[-.02, .1], [.14, .34], [-.06, .34]]), mix(c('skin'), -.26))
    // someone small has round cheeks
    + (f.height < 145 && f.shapes.beard === 'none' ? [-1, 1].map((s) => round(s * .58 * r, face + .36 * r, r * .13, mix(c('skin'), -.12))).join('') : '');
}
function hair({ f, side, back, r, face, c, on }: Body): string {
  const kind = f.shapes.hair, colour = c('hair'), chin = kind === 'bob';
  if (kind === 'bald') return '';
  if (kind === 'curls') return (side ? [[-.6, -.85], [-.15, -1.1], [.35, -1.05], [.8, -.7], [1, -.2], [.85, .3], [.4, -.4]] : [[-1, .1], [1, .1], [-.98, -.38], [.98, -.38], [-.66, -.82], [.66, -.82], [0, -1.04], ...(back ? [[-.5, .1], [.5, .1], [0, -.3], [-.6, .6], [.6, .6], [0, .7]] : [])]).map(([x, y], i) => round(x! * r, face + y! * r, r * .4, mix(colour, i % 2 ? -.12 : .04))).join('');
  const out = [side ? shape(on([[-.72, -.98], [.1, -1.16], [.8, -.92], [1.06, -.35], [1.02, .35], [.62, chin ? .95 : .55], [.3, .25], [.28, -.2], [-.3, -.42], [-.88, -.4]]), colour) : back ? even(on([[.55, -1.12], [1.04, -.5], [1.04, .3], [.7, chin ? .98 : .72], [0, chin ? 1.02 : .82]]), colour) : even(on([[.55, -1.12], [1.04, -.5], [1, .02], [.76, -.4], [0, -.52]]), colour)];
  if (kind === 'bun') out.push(side ? shape(on([[.8, -.75], [1.2, -.8], [1.46, -.45], [1.25, -.1], [.85, -.2]]), mix(colour, -.1)) : back ? even(on([[.3, -.75], [.46, -.45], [.3, -.12]]), mix(colour, -.12)) : f.shapes.hat === 'none' ? even(on([[.22, -1.62], [.44, -1.4], [.34, -1.04]]), colour) : '');
  if (kind === 'braids') for (const s of side ? [.35] : [-1, 1]) for (let i = 0; i < 3; i++) out.push(shape(on([[s * .86 - .2, .3 + i * .48], [s * .86 + .2, .3 + i * .48], [s * .86 + .14, .8 + i * .48], [s * .86 - .14, .8 + i * .48]]), mix(colour, i % 2 ? -.18 : 0)));
  return out.join('');
}
function hat({ f, side, back, r, face, c, on }: Body): string {
  const colour = c('hat'), put = (p: Point[], fill: string, shade?: number) => { const g = even(on(p), fill, shade); return side ? `<g transform="translate(${n(.06 * r)} 0)">${g}</g>` : g; };
  switch (f.shapes.hat) {
    case 'point': return put([[.02, -2.15], [.62, -1.05], [1.22, -.42], [1.12, -.26], [0, -.4]], colour) + put([[1.02, -.62], [1.22, -.42], [1.12, -.26], [0, -.4], [0, -.58]], mix(colour, -.14));
    case 'rain': return put([[.42, -1.42], [.9, -.98], [1.04, -.42], [0, -.46]], colour) + (side ? shape(on([[-1.45, -.3], [-.95, -.55], [.95, -.55], [1.85, .2], [1.6, .24], [.9, -.24], [-.9, -.3]]), mix(colour, -.12)) : put([[1, -.58], [1.72, -.06], [1.56, .06], [.9, -.3], [0, -.36], [0, -.52]], mix(colour, -.1)));
    case 'wool': return round(side ? .06 * r : 0, face - 1.52 * r, r * .26, mix(colour, .4)) + put([[.42, -1.46], [.92, -1.02], [1.06, -.5], [0, -.5]], colour) + put([[1.08, -.66], [1.12, -.32], [0, -.36], [0, -.62]], mix(colour, .22));
    case 'cap': return put([[.9, -1.36], [1.2, -1.04], [1, -.6], [0, -.6]], colour) + put([[1.02, -.7], [1.02, -.48], [0, -.44], [0, -.66]], mix(colour, -.35)) + (back ? '' : side ? shape(on([[-.9, -.6], [-1.42, -.3], [-.7, -.4]]), mix(colour, -.5)) : put([[.82, -.5], [.66, -.28], [0, -.22], [0, -.46]], mix(colour, -.5)));
    case 'kerchief': return side ? shape(on([[-.62, -1.12], [.3, -1.22], [1, -.8], [1.16, .1], [.9, .9], [-.3, 1.12], [-.1, .8], [.3, .3], [.1, -.35], [-.86, -.5]]), colour) : back ? even(on([[.55, -1.2], [1.12, -.5], [1.08, .5], [.5, 1.1], [0, 1.45]]), colour) : even(on([[.55, -1.2], [1.14, -.5], [1.1, .5], [.55, 1.05], [.88, .3], [.86, -.3], [0, -.62]]), colour) + even(on([[.2, .98], [.36, 1.28], [0, 1.12]]), mix(colour, .15));
    case 'hood': return side ? shape(on([[-.66, -1.02], [-.1, -1.36], [.7, -1.24], [1.36, -.6], [1.2, .5], [.86, 1.2], [-.3, 1.24], [.1, .7], [.2, -.1], [-.2, -.56], [-.8, -.6]]), colour) : back ? even(on([[.1, -1.46], [.72, -1.14], [1.18, -.4], [1.1, .6], [.8, 1.24], [0, 1.4]]), colour) : even(on([[.1, -1.46], [.72, -1.14], [1.2, -.4], [1.12, .6], [.7, 1.24], [.86, .4], [.8, -.36], [.4, -.78], [0, -.86]]), colour);
    case 'helmet': return put([[.5, -1.36], [1.02, -.86], [1.16, -.2], [1.1, -.1], [0, -.34]], colour) + put([[1.12, -.42], [1.16, -.12], [0, -.26], [0, -.5]], mix(colour, -.25)) + (back ? put([[1.1, -.2], [.98, .5], [0, .56]], mix(colour, -.12)) : side ? shape(on([[.2, -.3], [1.2, -.3], [1.06, .56], [.4, .5]]), mix(colour, -.12)) : [-1, 1].map((s) => shape(on([[s * .8, -.3], [s * 1.14, -.2], [s * 1, .56], [s * .74, .34]]), mix(colour, s > 0 ? -.3 : -.1))).join('') + shape(on([[-.1, -.4], [.1, -.4], [.07, .2], [-.07, .2]]), mix(colour, -.3)));
    case 'crown': return put([[0, -1.5], [.24, -1.02], [.52, -1.46], [.7, -1.02], [.98, -1.36], [.86, -.62]], colour) + put([[.88, -.78], [.86, -.6], [0, -.6], [0, -.78]], mix(colour, -.25));
    default: return '';
  }
}
function head(b: Body, mood: Mood): string {
  const { f, side, back, c, on } = b, skin = c('skin'), beard = f.shapes.beard;
  const out = [side ? shape(on([[-.4, -1], [-.82, -.45], [-.85, -.02], [-1.14, .22], [-.86, .34], [-.76, .8], [-.2, .99], [.45, .72], [.9, .1], [.8, -.55], [.35, -1]]), skin) + shape(on([[.15, .1], [.38, .02], [.42, .3], [.2, .42]]), mix(skin, -.16)) : even(on([[.5, -1], [.92, -.45], [.94, .25], [.62, .8], [.26, 1]]), back && f.shapes.hair !== 'bald' ? c('hair') : skin, -.1)];
  if (!back) {
    if (beard === 'full') out.push(side ? shape(on([[-.95, .42], [-.4, .36], [.25, .02], [.4, .55], [-.1, 1.3], [-.7, 1.5], [-1.02, .95]]), c('hair')) : even(on([[0, .4], [.34, .32], [.95, -.08], [.9, .75], [.45, 1.4], [0, 1.6]]), c('hair')));
    out.push(features(b, mood));
    if (beard === 'moustache') out.push(side ? shape(on([[-1.02, .36], [-.5, .4], [-.42, .62], [-.98, .56]]), c('hair')) : even(on([[0, .34], [.42, .42], [.62, .66], [.2, .56], [0, .5]]), c('hair')));
    out.push(mouth(b, mood));
  }
  return out.join('') + hair(b) + hat(b);
}

/** The drawing itself, without a frame around it. */
export function drawFigure(f: Figure, view: View = 'front', mood: Mood = 'calm'): string {
  const b = bodyOf(f, view), under = f.shapes.coat === 'poncho', over = b.back && /^(?:cape|pack)$/.test(f.shapes.extra);
  const fall = !b.side && !b.back && f.shapes.hair === 'bob' ? even(b.on([[.7, -.9], [1.12, -.3], [1.14, .75], [.6, .95]]), mix(b.c('hair'), -.12)) : '';
  return [over ? '' : behind(b), legs(b), fall, under ? arms(b) : '', coat(b), carried(b), under ? '' : arms(b), over ? behind(b) : '', shoulders(b), head(b, mood)].join('');
}
/** How far they reach above their own height, with what is on the head. */
export const topOf = (f: Figure) => f.height + ({ point: 1.2, rain: .5, wool: .85, cap: .4, kerchief: .25, hood: .5, helmet: .4, crown: .5 }[f.shapes.hat] ?? (f.shapes.hair === 'bun' ? .7 : .2)) * f.head / 2;
