import { actSprite, EMPTY, moveOf, pictureOf, readSprite, writeSprite, type Area, type Colour, type Movement } from '../shared/sprite';

/** The sprites of practice mode: a hero with a lantern, in three ideas. */
const BODY = ['......tttt......', '.....tllltt.....', '....tllllltt....', '....tlssssst....', '....tlsesset....', '....ttssssst....', '.....ttssst.....', '....bbbbbbb.....', '...bbcbbbbbbggg.', '...bccbbbbssg.g.', '...bccbbbb..ggg.', '...bccbbbb..ywy.', '...bccbbbb..yyy.', '....bcbbbb..ggg.', '....bbbbbb......'];
const LEGS = [['.....pp.pp......', '.....pp.pp......', '....ppp.ppp.....'], ['.....pp..pp.....', '....pp....pp....', '....ppp...ppp...'], ['.....pppp.......', '......ppp.......', '.....pppp.......'], ['....pp..pp......', '...pp...pp......', '...ppp..ppp.....']];
const COLOURS: Record<string, Colour> = {
  t: { name: 'Dark teal', colour: '#1f6f73' }, l: { name: 'Light teal', colour: '#3cb0a6' }, s: { name: 'Skin', colour: '#f0c49a' }, e: { name: 'Eye', colour: '#2a1d1a' }, b: { name: 'Dark brown', colour: '#8a4b2f' }, c: { name: 'Light brown', colour: '#b86a3f' },
  p: { name: 'Boot purple', colour: '#54415a' }, g: { name: 'Metal grey', colour: '#8b8f9c' }, y: { name: 'Lantern yellow', colour: '#f7c948' }, w: { name: 'Light yellow', colour: '#fff3b8' },
};
const closed = (rows: string[]) => rows.map((r) => r.replace('e', 's'));
const moves = (body: string[], legs: string[][]): Movement[] => [
  { name: 'Walk', speed: 8, pictures: legs.map((l, i) => ({ id: i + 1, rows: [...body, ...l] })) },
  { name: 'Stand', speed: 2, pictures: [body, closed(body)].map((b, i) => ({ id: legs.length + i + 1, rows: [...b, ...legs[0]!] })) },
];
const sprite = (body: string[], colours: Record<string, Colour> = COLOURS) => writeSprite(readSprite(JSON.stringify({ size: [16, 18], colours, moves: moves(body, LEGS) })));
const HAT = ['......tttt......', '.....tllltt.....', '....tllllltt....', '..tttttttttttt..', ...BODY.slice(4)];
const CLOAK = BODY.map((r, y) => (y < 7 ? r : r.replaceAll('b', 't').replaceAll('c', 'l').replace(/^\.\.\.t/, '..tt')));
export const SPRITES = [
  { name: 'The lantern', idea: 'The lantern is what you see first, held out in front.', html: sprite(BODY) },
  { name: 'The wide hat', idea: 'The hat makes the outline, so you find the hero in a full cave.', html: sprite(HAT) },
  { name: 'The long cloak', idea: 'One colour from head to knee, so it reads at a small size.', html: sprite(CLOAK) },
];

/** In practice what has a note gets another colour, so you see that it was done: the first one of the example, when there is one. Without notes it walks a little faster. */
export function notedSprite(text: string, notes: { at?: number[]; like?: { measured: string } }[]): string {
  let s = readSprite(text);
  if (!notes.length) return writeSprite(actSprite(s, { do: 'move', at: 0, set: { speed: Math.min(30, s.moves[0]!.speed * 1.5) } }));
  for (const { at = [], like } of notes) {
    const colour = /#[\da-f]{6}/.exec(like?.measured ?? '')?.[0] ?? '#ff8a3d', of = () => Object.keys(s.colours).find((k) => s.colours[k]!.colour === colour);
    if (!of()) s = actSprite(s, { do: 'add-colour', colour });
    const key = of();
    if (!key) continue;
    const [id, all, ...rest] = at;
    if (id === undefined) continue;
    const [x, y, w, h] = (rest.length === 4 ? rest : [0, 0, ...s.size]) as Area;
    for (const p of all ? moveOf(s, id)?.pictures ?? [] : [pictureOf(s, id)]) {
      if (!p) continue;
      const cells = p.rows.flatMap((r, j) => [...r].flatMap((c, i): [number, number][] => (c !== EMPTY && i >= x && i < x + w && j >= y && j < y + h ? [[i, j]] : [])));
      s = actSprite(s, { do: 'paint', id: p.id, cells, colour: key });
    }
  }
  return writeSprite(s);
}
