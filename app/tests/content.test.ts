import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contentOf } from '../src/engine/content';
import { codeOfParts } from '../src/engine/partcode';
import { readPieces } from '../src/engine/rounds';
import { findsOf, nearOf, tiedOf, tieWords, type Content } from '../src/shared/content';
import { sizeOf } from '../src/shared/gamemap';
import { NOTHING_KEPT, offerName, offerOf } from '../src/shared/partmap';

let dir = '';
const put = (path: string, text: string | object) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), typeof text === 'string' ? text : JSON.stringify(text)); };
beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio content '))); for (const a of [['init', '-q'], ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'Begin']]) execFileSync('git', a, { cwd: dir }); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const saysOf = (c: Content) => c.ties.map((t) => `${c.things[t.from]!.name} ${t.how} ${c.things[t.to]!.name}${t.many !== undefined ? ` x${t.many}` : ''}${t.price !== undefined ? ` at ${t.price}` : ''}`).sort();

/** A small game with items, a shop, enemies and quests, each in its own file. */
function village() {
  put('data/items.json', [{ id: 'potion', name: 'Potion', price: 20 }, { id: 'sword', name: 'Sword', price: 300 }, { id: 'hide', name: 'Hide', price: 5 }, { id: 'crown', name: 'Crown', price: 900 }]);
  put('data/shops.json', [{ id: 'smith', name: 'Smith', stock: [{ item: 'sword', cost: 100, price: 300 }, { item: 'potion', price: 60 }] }, { id: 'inn', name: 'Inn', stock: [{ item: 'potion', price: 20 }] }]);
  put('data/enemies.json', [{ id: 'wolf', name: 'Wolf', hp: 12, drops: [{ item: 'hide', count: 2 }] }, { id: 'bear', name: 'Bear', hp: 40, drops: [{ item: 'hide', count: 5 }] }]);
  put('data/quests.json', [{ id: 'hunt', name: 'The hunt', needs: { hide: 4 }, reward: { sword: 1 } }, { id: 'king', name: 'The king', needs: { crown: 1 }, reward: { potion: 3 } }]);
}

describe('what a game is filled with', () => {
  it('reads who sells, drops, needs and gives what', async () => {
    village();
    const c = await contentOf(dir);
    expect(c.shelves.map((s) => [s.name, s.many])).toEqual(expect.arrayContaining([['Items', 4], ['Shops', 2], ['Enemies', 2], ['Quests', 2]]));
    expect(saysOf(c)).toEqual(['Bear gives Hide x5', 'Inn sells Potion at 20', 'Smith sells Potion at 60', 'Smith sells Sword at 300', 'The hunt gives Sword x1', 'The hunt needs Hide x4', 'The king gives Potion x3', 'The king needs Crown x1', 'Wolf gives Hide x2']);
  });
  it('takes what somebody pays, and not what the shop itself pays', async () => {
    village();
    const c = await contentOf(dir), sword = c.ties.find((t) => t.how === 'sells' && c.things[t.to]!.key === 'sword')!;
    expect(tieWords(sword, true)).toBe('sells it for 300');
  });
  it('sees what is needed and never given, prices far apart, and a circle', async () => {
    village();
    put('data/skills.json', [{ id: 'dash', name: 'Dash', requires: ['leap'] }, { id: 'leap', name: 'Leap', requires: ['dash'] }, { id: 'roll', name: 'Roll', requires: [] }]);
    const kinds = findsOf(await contentOf(dir)).map((f) => `${f.kind}: ${f.title}`);
    expect(kinds).toEqual(expect.arrayContaining(['never: Crown is needed, and nothing gives it', 'prices: Potion has prices far apart']));
    expect(kinds.some((k) => /^circle: .*(Dash|Leap).* wait for each other$/.test(k))).toBe(true);
  });
  it('says nothing about a thing the code names', async () => {
    village(); put('src/ending.gd', 'func win(): give("crown")\n');
    expect(findsOf(await contentOf(dir)).filter((f) => f.kind === 'never')).toEqual([]);
  });
  it('takes no number for a name unless its field says of what', async () => {
    put('data/abilities.json', [{ id: 1, name: 'Fire' }, { id: 2, name: 'Ice' }, { id: 3, name: 'Wind' }]);
    put('data/towers.json', [{ id: 'a', name: 'Fort', wave: 1, ability: 2 }, { id: 'b', name: 'Keep', wave: 3, ability: 3 }]);
    expect(saysOf(await contentOf(dir))).toEqual(['Fort names Ice', 'Keep names Wind']);
  });
  it('reads tables, YAML and Godot resources too', async () => {
    put('project.godot', '[application]\n');
    put('data/items.csv', 'id,name,price\nrope,"Rope, long",4\nlamp,Lamp,9\n');
    put('data/foes.yaml', 'imp:\n  name: Imp\n  loot: [rope]\nogre:\n  name: Ogre\n  loot: [lamp, rope]\n');
    const tres = (name: string, more = '', ext = '') => `[gd_resource type="Resource" script_class="Spell" format=3]\n\n[ext_resource type="Script" path="res://spells/spell.gd" id="1"]\n${ext}\n[resource]\nscript = ExtResource("1")\nname = "${name}"\n${more}`;
    put('spells/spell.gd', 'extends Resource\n'); put('spells/spark.tres', tres('Spark')); put('spells/storm.tres', tres('Storm', 'requires = [ExtResource("2")]\n', '[ext_resource type="Resource" path="res://spells/spark.tres" id="2"]\n'));
    const c = await contentOf(dir);
    expect(saysOf(c)).toEqual(['Imp gives Rope, long', 'Ogre gives Lamp', 'Ogre gives Rope, long', 'Storm needs Spark']);
  });
  it('says which file it can’t read, and still reads the others', async () => {
    village(); put('data/broken.json', '{ "id": ');
    const c = await contentOf(dir);
    expect(c.odd.join()).toContain('data/broken.json');
    expect(c.things).toHaveLength(10);
  });
  it('is read again as soon as a file changes, and is not kept from before', async () => {
    village();
    const was = await contentOf(dir);
    expect(await contentOf(dir)).toBe(was);
    put('data/shops.json', [{ id: 'smith', name: 'Smith', stock: [] }, { id: 'inn', name: 'Inn', stock: [{ item: 'crown', price: 7 }] }]);
    const now = await contentOf(dir);
    expect(now.mark).not.toBe(was.mark);
    expect(findsOf(now).some((f) => f.kind === 'never')).toBe(false);
  });
  it('shows what is near a thing, and behind that only what has nothing nearer', async () => {
    village();
    const c = await contentOf(dir), id = (key: string) => c.things.find((t) => t.key === key)!.id, near = nearOf(c, tiedOf(c), id('hide'));
    expect([...near.keys()].sort()).toEqual([id('wolf'), id('bear'), id('hunt')].sort());
    expect(nearOf(c, tiedOf(c), id('wolf')).get(id('hunt'))).toMatchObject({ by: id('hide') });
  });
  it('finds nothing in a project that holds no such files', async () => {
    put('package.json', { name: 'app', scripts: { dev: 'vite', test: 'vitest' } }); put('src/index.ts', 'export {};\n');
    expect((await contentOf(dir)).things).toEqual([]);
  });
});

describe('the parts of a game and its data files', () => {
  const part = (key: string, code = '') => put(`world/${key}.md`, `# ${key}\n\n\`\`\`yaml\nkind: system\n${code}\`\`\`\n`);
  const look = () => codeOfParts(readPieces(dir).pieces, [{ name: 'game', path: dir, root: true }]);
  it('counts them for Together: a part that names another through its files uses it', async () => {
    village(); put('src/main.ts', 'export {};\n');
    part('trade', 'code: data/shops.json\n'); part('items');
    const now = await look();
    expect(now.trade).toMatchObject({ how: 'page', files: [{ path: 'data/shops.json' }], uses: ['items'], gone: [] });
    expect(now.items).toMatchObject({ how: 'name', files: [{ path: 'data/items.json' }], uses: [] });
  });
  it('still takes the code before them, and still says when a file is gone', async () => {
    village(); put('src/items.ts', 'export {};\n');
    part('items'); part('trade', 'code: data/market.json\n');
    const now = await look();
    expect(now.items!.files.map((f) => f.path)).toEqual(['src/items.ts']);
    expect(now.trade!.gone).toEqual(['data/market.json']);
  });
});

describe('the offer to see the systems beside each other', () => {
  it('comes when three sorts of things meet, and stays away after "Not now"', async () => {
    village();
    const content = await contentOf(dir), offer = offerOf([], NOTHING_KEPT, null, content);
    expect(offer).toMatchObject({ view: 'systems' });
    expect(offerOf([], { ...NOTHING_KEPT, later: { [offerName('systems')]: `${sizeOf(content)}` } }, null, content)).toBeNull();
    expect(offerOf([], { ...NOTHING_KEPT, on: ['systems'] }, null, content)).toBeNull();
    expect(offerOf([], NOTHING_KEPT)).toBeNull();
  });
});
