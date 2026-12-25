import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contentOf } from '../src/engine/content';
import { groundOf, picturesOf } from '../src/engine/ground';
import type { Content } from '../src/shared/content';
import { grownOf, kindsOn, nowhereOf, sceneOf, shapesOf, sizeOf, stepsOf, strengthOf } from '../src/shared/gamemap';
import { NOTHING_KEPT, offerName, offerOf } from '../src/shared/partmap';

let dir = '';
const put = (path: string, text: string | object | Buffer) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), typeof text === 'string' || Buffer.isBuffer(text) ? text : JSON.stringify(text)); };
beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio game map '))); for (const a of [['init', '-q'], ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'Begin']]) execFileSync('git', a, { cwd: dir }); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const enemies = (n: number) => Array.from({ length: n }, (_, i) => ({ id: ['wolf', 'bear', 'cave_bat', 'troll', 'drake', 'ghost'][i], name: ['Wolf', 'Bear', 'Cave bat', 'Troll', 'Drake', 'Ghost'][i], hp: 10 * (i + 1), drops: [{ item: i % 2 ? 'hide' : 'gem', count: 1 }] }));
const items = [{ id: 'hide', name: 'Hide', price: 5 }, { id: 'gem', name: 'Gem', price: 30 }, { id: 'sword', name: 'Sword', price: 90 }, { id: 'potion', name: 'Potion', price: 20 }];
const shops = [{ id: 'smithy', name: 'Smithy', stock: [{ item: 'sword', price: 90 }] }, { id: 'inn', name: 'Inn', stock: [{ item: 'potion', price: 20 }] }];
function small() { put('project.godot', 'config_version=5\n'); put('data/items.json', items.slice(0, 2)); }
function grown() { put('data/items.json', items); put('data/enemies.json', enemies(5)); put('data/shops.json', shops); }
/** A Godot level with enemies on their spots. */
const level = (its: [name: string, x: number, y: number][], more = '') => `[gd_scene format=3]\n\n[node name="Level" type="Node2D"]\n\n${its.map(([n, x, y]) => `[node name="${n}" type="Node2D" parent="."]\nposition = Vector2(${x}, ${y})\n`).join('\n')}\n${more}`;
const spot = (c: Content, key: string) => { const id = c.things.find((t) => t.key === key)!.id; return c.world.stands.filter((s) => s.thing === id).map((s) => { const p = c.world.places[s.place]!; return [p.name, s.x - p.x, s.y - p.y]; }); };

describe('a game map that grows with the game', () => {
  it('says nothing while a game is small, and offers a map with the reason once it has grown', async () => {
    small();
    expect(grownOf(await contentOf(dir))).toBeNull();
    grown();
    const c = await contentOf(dir), offer = offerOf([], NOTHING_KEPT, null, c);
    expect(offer?.view).toBe('systems');
    expect(offer?.why).toBe('Your game now has 4 items, 5 enemies and 2 shops. See how they fit together.');
    // "Not now" holds until it is twice as big
    const no = (n: number) => offerOf([], { ...NOTHING_KEPT, later: { [offerName('systems')]: `${n}` } }, null, c);
    expect(no(sizeOf(c))).toBeNull();
    expect(no(Math.floor(sizeOf(c) / 2))?.view).toBe('systems');
  });
  it('is a web first, and a world once there are levels', async () => {
    small(); grown();
    const web = await contentOf(dir);
    expect(shapesOf(web)).toEqual(['web']);
    put('levels/wood.tscn', level([['Wolf', 40, 80], ['Wolf2', 300, 80], ['CaveBat', 200, 200]]));
    const c = await contentOf(dir);
    expect(shapesOf(c)).toEqual(['world', 'web']);
    expect(c.world.places.map((p) => p.name)).toEqual(['Wood']);
    expect(spot(c, 'cave_bat')).toEqual([['Wood', 192, 152]]);
    expect(spot(c, 'wolf')).toHaveLength(2);
  });
  it('keeps every spot in the web when one more thing comes', async () => {
    small(); grown();
    const a = sceneOf(await contentOf(dir), 'web');
    put('data/enemies.json', enemies(6));
    const c = await contentOf(dir), b = sceneOf(c, 'web'), enemy = c.shelves.findIndex((s) => s.name === 'Enemies'), ring = (s: typeof a) => s.rings.find((r) => r.shelf === enemy)!;
    const inRing = (s: typeof a, i: number) => [s.dots[i]!.x - ring(s).x, s.dots[i]!.y - ring(s).y].map(Math.round), first = b.dots.findIndex((d) => c.things[d.thing]!.shelf === enemy);
    expect(b.dots).toHaveLength(a.dots.length + 1);
    expect(inRing(b, first)).toEqual(inRing(a, first));
    for (const p of b.rings) for (const q of b.rings) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(p.r + q.r);
  });
  it('is a road when things open one after another, and shows where nothing new comes', async () => {
    put('data/towers.json', [0, 2, 4, 6, 8, 10, 12, 60].map((wave, i) => ({ id: `tower_${i}`, name: `Tower ${i}`, wave })));
    put('data/bosses.json', [{ id: 'ogre', name: 'Ogre', drops: ['tower_1'] }, { id: 'giant', name: 'Giant', drops: ['tower_2'] }]);
    const c = await contentOf(dir), s = sceneOf(c, 'road');
    expect(shapesOf(c)[0]).toBe('road');
    expect(stepsOf(c)?.word).toBe('wave');
    expect(s.dots).toHaveLength(8);
    expect([s.road!.quiet!.from, s.road!.quiet!.to, s.road!.own]).toEqual([12, 60, false]);
  });
});

describe('levels as their own files have them', () => {
  it('knows an enemy by the scene it was made of, and lays places by the doors between them', async () => {
    small(); grown();
    put('enemies/bear.tscn', '[gd_scene format=3]\n\n[node name="Bear" type="CharacterBody2D"]\n');
    const door = (to: string, x: number) => `[node name="Door" type="Area2D" parent="."]\nposition = Vector2(${x}, 50)\nto = "res://levels/${to}.tscn"\n`, use = '[ext_resource type="PackedScene" path="res://enemies/bear.tscn" id="1"]\n';
    put('levels/wood.tscn', level([['Wolf', 0, 0], ['Troll', 100, 100]], door('cave', 400)));
    put('levels/cave.tscn', level([['Ghost', 0, 0], ['Drake', 200, 100]], door('wood', 0)).replace('\n\n[node', `\n\n${use}\n[node`) + '\n[node name="B" parent="." instance=ExtResource("1")]\nposition = Vector2(60, 40)\n');
    const c = await contentOf(dir), [wood, cave] = ['Wood', 'Cave'].map((n) => c.world.places.find((p) => p.name === n)!);
    expect(c.world.places).toHaveLength(2);
    expect(spot(c, 'bear')).toEqual([['Cave', 92, 72]]);
    expect(c.world.ways).toHaveLength(1);
    expect(c.world.laid).toBe('doors');
    expect(cave!.x).toBeGreaterThanOrEqual(wood!.x + wood!.w);
  });
  it('reads Tiled, with the place of each map, the wares of a shop, and who stands in no level', async () => {
    grown();
    const map = (o: string) => `<?xml version="1.0"?><map orientation="orthogonal" width="4" height="3" tilewidth="16" tileheight="16"><tileset firstgid="1" source="../art/ground.tsx"/><layer id="1" name="g" width="4" height="3"><data encoding="base64" compression="zlib">${deflateSync(Buffer.from(new Uint32Array([1, 2, 3, 4, 0, 0, 0, 0, 2147483649, 0, 0, 6]).buffer)).toString('base64')}</data></layer><objectgroup id="2" name="things">${o}</objectgroup></map>`;
    put('art/ground.tsx', '<tileset name="g" tilewidth="16" tileheight="16" tilecount="8" columns="4"><image source="ground.png" width="64" height="32"/></tileset>');
    put('maps/town.tmx', map('<object id="1" name="Shop" x="16" y="16" width="16" height="16"><properties><property name="run" value="open smithy,1"/></properties></object>'));
    put('maps/field.tmx', map('<object id="1" name="wolf" x="0" y="0" width="32" height="32"/><object id="2" name="bear" x="32" y="0"/><object id="3" name="exit" x="0" y="32"><properties><property name="to" value="town.tmx"/></properties></object>'));
    put('maps/all.world', { maps: [{ fileName: 'town.tmx', x: 0, y: 0 }, { fileName: 'field.tmx', x: 64, y: 0 }], type: 'world' });
    const c = await contentOf(dir), at = (n: string) => c.world.places.find((p) => p.name === n)!;
    expect(c.world.laid).toBe('files');
    expect([at('Field').x - at('Town').x, at('Field').y - at('Town').y]).toEqual([64, 0]);
    expect(spot(c, 'wolf')).toEqual([['Field', 16, 16]]);
    expect(spot(c, 'sword').map(([p]) => p)).toEqual(['Town']);
    const enemy = c.shelves.findIndex((s) => s.name === 'Enemies'), away = nowhereOf(c, new Set(kindsOn(c, sceneOf(c, 'world')).filter((k) => k.on).map((k) => k.shelf))).find((x) => x.shelf === enemy)!;
    expect(away.ids.map((id) => c.things[id]!.key)).toEqual(['cave_bat', 'troll', 'drake']);
    const g = groundOf(dir, 'maps/town.tmx')!;
    expect(g.sheets).toEqual([{ file: 'art/ground.png', tw: 16, th: 16 }]);
    // the second row is empty, the first tile of the third is mirrored, and the last one lies in the second row of the sheet
    expect(g.cells).toEqual([0, 0, 0, 0, 0, 0, 0, 16, 0, 16, 0, 0, 0, 32, 0, 32, 0, 0, 0, 48, 0, 48, 0, 0, 0, 0, 0, 0, 32, 4, 0, 16, 16, 48, 32, 0]);
  });
  it('reads LDtk, where several levels stand in one file', async () => {
    grown();
    const one = (identifier: string, worldX: number, who: string) => ({ identifier, worldX, worldY: 0, pxWid: 64, pxHei: 64, layerInstances: [{ __type: 'Entities', __gridSize: 16, entityInstances: [{ __identifier: who, px: [16, 32], width: 16, height: 16, fieldInstances: [] }] }, { __type: 'Tiles', __gridSize: 16, __tilesetRelPath: '../art/t.png', gridTiles: [{ px: [16, 0], src: [32, 16], f: 1 }] }] });
    put('maps/world.ldtk', { worldLayout: 'Free', levels: [one('Wood', 0, 'Wolf'), one('Cave', 64, 'Troll')] });
    const c = await contentOf(dir);
    expect(c.world.places.map((p) => [p.name, p.x])).toEqual([['Wood', 0], ['Cave', 64]]);
    expect(spot(c, 'troll')).toEqual([['Cave', 24, 40]]);
    expect(groundOf(dir, 'maps/world.ldtk', 'Cave')!.cells).toEqual([0, 32, 16, 16, 0, 4]);
  });
  it('draws the tiles of a Godot level, also when it is shown bigger than it is', async () => {
    small(); grown();
    const cell = Buffer.alloc(14); cell.writeInt16LE(2, 2); cell.writeInt16LE(-1, 4); cell.writeUInt16LE(3, 8); cell.writeUInt16LE(1, 10);
    put('levels/town.tscn', `[gd_scene format=4]\n\n[ext_resource type="Texture2D" path="res://art/t.png" id="1"]\n\n[sub_resource type="TileSetAtlasSource" id="a"]\ntexture = ExtResource("1")\n0:0/0 = 0\n\n[sub_resource type="TileSet" id="s"]\nsources/0 = SubResource("a")\n\n[node name="Town" type="Node2D"]\nscale = Vector2(5, 5)\n\n[node name="Ground" type="TileMapLayer" parent="."]\ntile_map_data = PackedByteArray("${cell.toString('base64')}")\ntile_set = SubResource("s")\n`);
    const g = groundOf(dir, 'levels/town.tscn')!;
    expect(g.cells).toEqual([0, 48, 16, 0, 0, 0]);
    expect((await contentOf(dir)).world.places[0]!.ground).toBe(true);
  });
  it('compares places by the same number, and only when there are enough of them', async () => {
    small(); grown();
    put('levels/a.tscn', level([['Wolf', 0, 0], ['Wolf2', 90, 0]])); put('levels/b.tscn', level([['Bear', 0, 0], ['Bear2', 90, 0]]));
    expect(strengthOf(await contentOf(dir))).toBeNull();
    put('levels/c.tscn', level([['Drake', 0, 0], ['Drake2', 90, 0]]));
    const s = strengthOf(await contentOf(dir))!;
    expect([s.by, [...s.at.values()]]).toEqual(['health', [10, 20, 50]]);
  });
  it('goes on when a level can’t be read, and says which one', async () => {
    small(); grown();
    put('maps/broken.ldtk', '{ "levels": [');
    const c = await contentOf(dir);
    expect(c.things.length).toBe(11);
    expect(c.odd.join()).toContain('maps/broken.ldtk');
  });
});

describe('what the review found', () => {
  it('keeps an enemy on the map that stands in every level, and says so of a word that is in every text', async () => {
    small(); grown();
    for (let i = 0; i < 12; i++) put(`levels/l${i}.tscn`, level([['Wolf', 0, 0], ['Door', 50, 50]], 'say = "a troll is near"\n'));
    const c = await contentOf(dir), id = (k: string) => c.things.find((t) => t.key === k)!.id;
    expect(spot(c, 'wolf')).toHaveLength(12);
    expect(spot(c, 'troll')).toEqual([]);
    expect(c.world.common).toEqual([id('troll')]);
  });
  it('lays the ground of a level without an end under its things', () => {
    const chunk = (x: number, y: number) => `<chunk x="${x}" y="${y}" width="2" height="2">1,0,0,1</chunk>`;
    put('art/ground.tsx', '<tileset name="g" tilewidth="16" tileheight="16" columns="4"><image source="ground.png"/></tileset>');
    put('maps/open.tmx', `<map orientation="orthogonal" width="4" height="4" tilewidth="16" tileheight="16" infinite="1"><tileset firstgid="1" source="../art/ground.tsx"/><layer name="g" width="4" height="4"><data encoding="csv">${chunk(-2, -2)}${chunk(8, 0)}</data></layer></map>`);
    const g = groundOf(dir, 'maps/open.tmx')!;
    expect([g.w, g.h]).toEqual([192, 96]);
    expect([g.cells[3], g.cells[4], g.cells.at(-3), g.cells.at(-2)]).toEqual([0, 0, 176, 48]);
  });
  it('draws a tile that has a picture of its own, and none of a sheet that is gone', () => {
    put('art/ground.tsx', '<tileset name="g" tilewidth="16" tileheight="16" columns="4"><image source="ground.png"/></tileset>');
    put('art/trees.tsx', '<tileset name="t" tilewidth="32" tileheight="48" columns="0"><tile id="0"><image source="oak.png" width="32" height="48"/></tile></tileset>');
    put('maps/a.tmx', '<map orientation="orthogonal" width="3" height="1" tilewidth="16" tileheight="16"><tileset firstgid="1" source="../art/ground.tsx"/><tileset firstgid="9" source="../art/trees.tsx"/><tileset firstgid="20" source="../art/none.tsx"/><layer name="g" width="3" height="1"><data encoding="csv">1,9,20</data></layer></map>');
    const g = groundOf(dir, 'maps/a.tmx')!;
    expect(g.sheets[g.cells[6]!]).toEqual({ file: 'art/oak.png', tw: 32, th: 48 });
    expect(g.cells.slice(6)).toEqual([1, 0, 0, 16, -32, 0]);
  });
  it('leads a door to the level beside it, and stands on a level without a size', async () => {
    const door = '<objectgroup name="o"><object id="1" name="exit" x="0" y="0"><properties><property name="to" value="cave.tmx"/></properties></object></objectgroup>', map = (w: number, o = '') => `<map orientation="orthogonal" width="${w}" height="4" tilewidth="16" tileheight="16">${o}</map>`;
    put('w1/start.tmx', map(4, door)); put('w1/cave.tmx', map(4)); put('w2/cave.tmx', map(4)); put('w2/empty.tmx', map(0, door));
    const { places, ways } = (await contentOf(dir)).world;
    expect(ways.map((w) => places[w.to]!.file)).toEqual(['w1/cave.tmx']);
    expect(places.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(shapesOf(await contentOf(dir))).toEqual(['world']);
  });
  it('reads LDtk levels that stand in files of their own', async () => {
    grown();
    put('maps/world.ldtk', { externalLevels: true, worldLayout: 'Free', levels: [{ identifier: 'One', worldX: 0, worldY: 0, pxWid: 64, pxHei: 64, layerInstances: null, externalRelPath: 'world/One.ldtkl' }] });
    put('maps/world/One.ldtkl', { identifier: 'One', layerInstances: [{ __gridSize: 16, entityInstances: [{ __identifier: 'Troll', px: [0, 0], width: 16, height: 16 }] }] });
    expect(spot(await contentOf(dir), 'troll')).toEqual([['One', 8, 8]]);
  });
  it('calls nothing "named nowhere else" that another data file or the code names', async () => {
    grown(); put('data/bosses.json', [{ id: 'Iron King', name: 'Iron King', drops: ['gem'] }, { id: 'Old Queen', name: 'The old queen', drops: ['gem'] }]);
    put('src/main.rs', 'fn main() { give("Iron King"); spawn("sword_wall"); }\n'); put('data/notes.json', [{ id: 'n1', words: 'here comes a drake' }, { id: 'n2', words: 'x' }]);
    const c = await contentOf(dir), t = (k: string) => c.things.find((x) => x.key === k)!;
    expect([t('Iron King').elsewhere, t('Old Queen').elsewhere, t('drake').said, t('bear').said]).toEqual([true, false, true, undefined]);
  });
  it('takes a Tiled level kept as JSON for a level, and not for things', async () => {
    grown(); put('maps/town.json', { width: 4, height: 4, tilewidth: 16, tileheight: 16, layers: [{ name: 'a', type: 'tilelayer', width: 4, height: 4, data: [] }, { name: 'o', type: 'objectgroup', objects: [{ id: 1, name: 'wolf', x: 8, y: 8, width: 0, height: 0 }] }], tilesets: [] });
    const c = await contentOf(dir);
    expect(c.shelves.map((s) => s.name).sort()).toEqual(['Enemies', 'Items', 'Shops']);
    expect(spot(c, 'wolf')).toEqual([['Town', 8, 8]]);
  });
  it('says how many there are when it can’t draw them all, and which level is too big to read', async () => {
    small(); grown();
    put('levels/a.tscn', level(Array.from({ length: 90 }, (_, i): [string, number, number] => [`Wolf${i}`, i * 40, 0]))); put('levels/huge.ldtk', ' '.repeat((12 << 20) + 1));
    const c = await contentOf(dir), wolves = c.world.stands.filter((s) => c.things[s.thing]!.key === 'wolf');
    expect([wolves.length, wolves[0]!.many]).toEqual([40, 90]);
    expect(c.odd.join()).toContain('levels/huge.ldtk');
  });
});

describe('pictures of the game', () => {
  it('finds the one that belongs to a thing', async () => {
    grown();
    put('art/wolf.png', Buffer.from('x')); put('art/big_troll.png', Buffer.from('x')); put('data/enemies.json', enemies(5).map((e) => (e.id === 'troll' ? { ...e, sprite: 'res://art/big_troll.png' } : e)));
    const c = await contentOf(dir), of = (k: string) => c.things.find((t) => t.key === k)!.picture;
    expect([of('wolf'), of('troll'), of('bear')]).toEqual(['art/wolf.png', 'art/big_troll.png', undefined]);
  });
  it('gives nothing that lies outside the project, or that is no picture', () => {
    put('art/wolf.png', Buffer.from('x')); put('secret.txt', 'x');
    const other = mkdtempSync(join(tmpdir(), 'cairvio outside '));
    writeFileSync(join(other, 'far.png'), 'x');
    try { symlinkSync(join(other, 'far.png'), join(dir, 'art/link.png')); } catch { /* Windows asks for a right to make links */ }
    expect(Object.keys(picturesOf(dir, ['art/wolf.png', 'secret.txt', join(other, 'far.png'), '../far.png', 'art/link.png', 'art/none.png']))).toEqual(['art/wolf.png']);
    rmSync(other, { recursive: true, force: true });
  });
});
