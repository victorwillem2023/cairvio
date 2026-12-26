import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { cardOf, keepTale, putPicture, readTale, saveTale, toDirections, toLoose, toPicture } from '../src/engine/tale';
import type { Placed, Tale } from '../src/shared/tale';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio tale ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const at = (path: string) => join(dir, path), text = (path: string) => readFileSync(at(path), 'utf8');
const put = (path: string, body: string) => { mkdirSync(join(at(path), '..'), { recursive: true }); writeFileSync(at(path), body); };
const scene = (key: string, more: Partial<Placed> = {}): Placed => ({ key, title: key, place: '', hear: '', sound: '', under: '', text: '', say: [], go: [], end: false, x: 30, y: 30, mood: 3, ...more });
const bram = { key: 'bram', name: 'Bram', who: 'Alone on the rocks.', talk: 'Short.\n## not a heading', like: 'Evening!' };
const full = (t: Tale): Tale => ({ ...t, told: ['Warm', '', 'Almost everything'], rules: ['Nobody sails twice.'], people: [bram], scenes: [scene('start', { text: 'You sail.', say: [{ who: 'bram', line: 'Hi' }], go: [{ label: '', to: 'home' }] }), scene('home', { x: 400, end: true })] });

test('a story comes back from its files as it was written', () => {
  const none = readTale(dir);
  expect(none).toMatchObject({ scenes: [], people: [], rules: [], fresh: true });
  const t = saveTale(dir, full(none));
  const { fresh, ...was } = full(none);
  expect([fresh, t.fresh]).toEqual([true, undefined]);
  expect(t).toEqual({ ...was, mark: t.mark });
  expect(readTale(dir)).toEqual(t);
  expect(saveTale(dir, t).mark).toBe(t.mark);
});

test('what somebody else wrote meanwhile is never written over', () => {
  const t = saveTale(dir, full(readTale(dir)));
  put('story/story.ink', text('story/story.ink').replace('You sail.', 'You row.'));
  expect(() => saveTale(dir, { ...t, rules: [] })).toThrow(/changed somewhere else/);
  expect(text('story/story.ink')).toContain('You row.');
  expect(readTale(dir).rules).toEqual(['Nobody sails twice.']);
});

test('the page of a character keeps what other tools wrote on it', () => {
  put('characters/bram.md', '# Bram\n\nMade in the studio.\n\n## Looks\n\n```yaml\nheight_cm: 180\n## no heading\n```\n\nA red cap.\n\n## Notes\n\nMine.\n');
  const t = readTale(dir);
  expect(t.people).toEqual([{ key: 'bram', name: 'Bram', who: '', talk: '', like: '', looks: true }]);
  saveTale(dir, { ...t, people: [{ ...t.people[0]!, name: 'Old Bram', who: 'A keeper.' }] });
  const page = text('characters/bram.md');
  expect(page).toMatch(/^# Old Bram\n\nMade in the studio\.\n\n## Who\n\nA keeper\.\n\n## Looks\n\n```yaml\nheight_cm: 180\n## no heading\n```\n\nA red cap\.\n\n## Notes\n\nMine\.\n$/);
  expect(() => saveTale(dir, { ...readTale(dir), people: [] })).toThrow(/such as how they look/);
  expect(existsSync(at('characters/bram.md'))).toBe(true);
});

test('line ends of Windows stay, and a file nobody touched is not rewritten', () => {
  put('story/story.ink', '-> a\r\n\r\n=== a ===\r\n# scene: A\r\nHello.\r\n-> END\r\n');
  const t = readTale(dir);
  expect(t.scenes[0]).toMatchObject({ key: 'a', text: 'Hello.', end: true });
  saveTale(dir, { ...t, scenes: [{ ...t.scenes[0]!, x: 90 }] });
  expect(text('story/story.ink')).toBe('-> a\r\n\r\n=== a ===\r\n# scene: A\r\nHello.\r\n-> END\r\n');
  const u = readTale(dir);
  saveTale(dir, { ...u, scenes: [{ ...u.scenes[0]!, text: 'Bye.' }] });
  expect(text('story/story.ink')).toMatch(/Bye\.\r\n/);
  expect(text('story/story.ink').replaceAll('\r\n', '')).not.toContain('\n');
});

test('the fixed name of a line stays with it, and never shows', async () => {
  const ink = '-> a\n\n=== a ===\n# scene: A\nYou wait. #id:a_1111\nbram: Good evening to you! # as: A man #id:a_2222\nbram: Go home. #id:a_3333\n+ [Up #id:a_4444] -> b\n+ [Down #id:a_5555] -> END\n\n=== b ===\n# scene: B\nLight. #id:b_1111\n-> END\n';
  put('story/story.ink', ink.replace(/ #id:\w+/g, ''));
  const plain = readTale(dir);
  put('story/story.ink', ink);
  const t = readTale(dir), a = t.scenes[0]!;
  // giving names is no change of the story, so what the person is typing isn't refused for it
  expect(t).toEqual(plain);
  expect([a.own, a.text, a.say.map((l) => l.line), a.go.map((g) => g.label)]).toEqual([undefined, 'You wait.', ['Good evening to you!', 'Go home.'], ['Up', 'Down']]);
  const u = saveTale(dir, { ...t, scenes: [{ ...a, say: [{ who: 'bram', line: 'Who is there?' }, { ...a.say[0]!, line: 'Good evening to you, stranger!' }, a.say[1]!], go: [a.go[1]!, { ...a.go[0]!, label: 'Go up' }] }, { ...t.scenes[1]!, file: 'two.ink' }] });
  const now = text('story/story.ink');
  expect(now).toContain('You wait. #id:a_1111\nbram: Who is there?\nbram: Good evening to you, stranger! # as: A man #id:a_2222\nbram: Go home. #id:a_3333\n+ [Down #id:a_5555] -> END\n+ [Go up] -> b\n');
  expect(text('story/two.ink')).toContain('Light. #id:b_1111\n');
  expect(readTale(dir)).toEqual(u);
  // also when the scene name has accents, as lines.mjs writes them
  put('story/story.ink', '-> début\n\n=== début ===\n# scene: Début\nBonjour. #id:début_1234\n-> END\n');
  const accented = readTale(dir).scenes[0]!;
  expect({ own: accented.own, text: accented.text }).toEqual({ own: undefined, text: 'Bonjour.' });
});

test('names that lead out of the folder are refused', () => {
  const t = readTale(dir);
  expect(() => saveTale(dir, { ...t, people: [{ ...bram, key: '../x' }] })).toThrow();
  expect(() => saveTale(dir, { ...t, scenes: [scene('../x')] })).toThrow();
  expect(() => putPicture(dir, '../x', '<svg/>')).toThrow();
  expect(existsSync(at('story'))).toBe(false);
});

test('a broken board file only loses the places', () => {
  saveTale(dir, full(readTale(dir)));
  put('story/board.json', '{ broken');
  expect(readTale(dir).scenes.map((s) => s.key)).toEqual(['start', 'home']);
});

test('only the story is committed, also what was removed, and nothing when nothing changed', async () => {
  const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.com'); git('commit', '-q', '--allow-empty', '-m', 'first');
  put('other.txt', 'mine'); git('add', 'other.txt'); put('characters/concept/bram/notes.md', 'x'); put('story/drafts/secret.txt', 'x'); put('story/pictures/map.svg', '<svg/>');
  const t = saveTale(dir, full(readTale(dir)));
  await keepTale(dir);
  expect(git('show', '--name-only', '--format=%s').split('\n').filter(Boolean)).toEqual(['Story: 2 scenes', 'characters/bram.md', 'story/board.json', 'story/book.md', 'story/story.ink']);
  expect(git('status', '--porcelain', 'other.txt')).toBe('A  other.txt');
  await keepTale(dir);
  expect(git('rev-list', '--count', 'HEAD')).toBe('2');
  saveTale(dir, { ...t, people: [] });
  await keepTale(dir);
  expect(git('ls-files', 'characters')).toBe('');
  expect(existsSync(at('story/pictures/map.svg'))).toBe(true);
  git('checkout', '-q', '-b', 'side');
  saveTale(dir, { ...readTale(dir), rules: [] });
  await keepTale(dir);
  expect(git('rev-list', '--count', 'HEAD')).toBe('3');
});

test('a scene becomes a card with everything a session needs', () => {
  const { title, body } = cardOf(full(readTale(dir)), 'start');
  expect(title).toBe('Build the scene “start”');
  expect(body).toContain('Bram (`characters/bram.md`)');
  expect(body).toContain('`start` in `story/story.ink`');
});

test('what an agent gives is only taken in the shape it should have', () => {
  const [d] = toDirections({ points: [{ title: 'A', text: 'B', feel: 'c', say: [{ who: 'Bram', as: 'A man', line: 'Hi' }, { who: 'Old Ann', as: '', line: 'Yo' }, { who: '', as: '', line: 'Wind.' }, { who: 'bram', as: '', line: '' }] }, { title: '', text: 'x' }] }, [bram]);
  expect(d!.say).toEqual([{ who: 'bram', line: 'Hi', as: 'A man' }, { who: 'old_ann', line: 'Yo', as: 'Old Ann' }, { who: '', line: 'Wind.' }]);
  const box = { d: 'M0 0H320V180H0Z', fill: '#101020' };
  expect(toPicture({ points: [box, box, box, { d: 'M0 0" onload="x', fill: '#ffffff' }, { d: 'M0 0H1', fill: 'url(x)' }] }).match(/<path/g)).toHaveLength(3);
  expect(() => toPicture({ points: [box] })).toThrow();
  expect(toLoose({ points: [{ scene: 'start', title: 'T', text: 'x' }, { scene: 'nowhere', title: 'T', text: 'x' }] }, full(readTale(dir)))).toEqual([{ kind: 'read', at: 'start', title: 'T', text: 'x' }]);
});

test('moving a card changes nothing that was written by hand', () => {
  const book = '# My story\n\nIntro.\n\n## Rules of the world\n\nMagic always costs something.\n\n- Nobody sails\n  in the storm.\n1. One\n\n## What you want\n\nA free thought.\n';
  const who = 'w'.repeat(5000), ink = `-> a\n\n=== a ===\n# sound: Bell-1\n${'bram: Hi\n'.repeat(230)}-> END\n`;
  put('story/book.md', book); put('story/story.ink', ink); put('characters/bram.md', `# Bram\n\n## Who\n\n${who}\n`);
  for (let i = 0; i < 205; i++) put(`characters/p${i}.md`, `# P${i}\n`);
  const t = readTale(dir);
  saveTale(dir, { ...t, scenes: t.scenes.map((s) => ({ ...s, x: s.x + 10 })) });
  expect([text('story/book.md'), text('story/story.ink'), text('characters/bram.md')]).toEqual([book, ink, `# Bram\n\n## Who\n\n${who}\n`]);
  expect(readTale(dir).people).toHaveLength(206);
  const u = readTale(dir);
  expect(u.rules).toEqual(['Nobody sails in the storm.']);
  saveTale(dir, { ...u, rules: [...u.rules, 'Bells ring twice.'], told: ['Proud', '', ''] });
  expect(text('story/book.md')).toBe('# My story\n\nIntro.\n\n## Rules of the world\n\nMagic always costs something.\n\n- Nobody sails\n  in the storm.\n1. One\n\n- Bells ring twice.\n\n## What you want\n\nA free thought.\n- What should the player feel at the end? Proud\n'.replace('1. One\n\n- Bells', '1. One\n- Bells'));
});

test('a drawing goes only with a scene that was taken away here, and only on leaving', async () => {
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir }); for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.com']]) execFileSync('git', ['config', k!, v!], { cwd: dir });
  const t = saveTale(dir, full(readTale(dir)));
  putPicture(dir, 'home', '<svg/>'); putPicture(dir, 'start', '<svg/>');
  const u = saveTale(dir, { ...t, scenes: [t.scenes[0]!] });
  expect(existsSync(at('story/pictures/home.svg'))).toBe(true);
  expect(u.scenes[0]!.pic).toContain('data:image/svg');
  await keepTale(dir);
  expect([existsSync(at('story/pictures/home.svg')), existsSync(at('story/pictures/start.svg'))]).toEqual([false, true]);
});

test('two lines that sound right both stay, in their order', () => {
  put('characters/bram.md', '# Bram\n\n## How they talk\n\nShort.\n\n> One\n\n> Two\n');
  const t = readTale(dir);
  expect(t.people[0]).toMatchObject({ talk: 'Short.\n\n> One', like: 'Two' });
  const u = saveTale(dir, { ...t, people: [{ ...t.people[0]!, who: 'A keeper.' }] });
  expect(saveTale(dir, { ...u, people: [{ ...u.people[0]!, who: 'x' }] }).people[0]).toMatchObject({ talk: 'Short.\n\n> One', like: 'Two' });
});

test('a damaged file with the places of the cards is set aside, never written over', () => {
  saveTale(dir, full(readTale(dir)));
  const bad = `<<<<<<< HEAD\n${text('story/board.json')}`;
  for (const [n, name] of [[1, 'board-damaged.json'], [2, 'board-damaged-2.json']] as const) {
    put('story/board.json', `${bad}${n}`);
    const t = readTale(dir);
    expect(t.odd?.[0]).toMatch(/places of your cards is damaged/);
    expect(t.scenes).toHaveLength(2);
    expect(existsSync(at(`story/${name}`))).toBe(false); // looking changes nothing
    expect(saveTale(dir, t).odd).toBeUndefined();
    expect(text(`story/${name}`)).toBe(`${bad}${n}`);
  }
  expect(text('story/board-damaged.json')).toBe(`${bad}1`);
  for (const wrong of ['[]', '{"scenes": []}', 'null']) { put('story/board.json', wrong); expect(readTale(dir).odd).toHaveLength(1); }
});

test('what another tool wrote beside the places of the cards stays', () => {
  const t = saveTale(dir, full(readTale(dir))), board = JSON.parse(text('story/board.json'));
  board.zoom = 2; board.scenes.home.color = 'red'; board.scenes.home.card = 7;
  put('story/board.json', JSON.stringify(board));
  const now = readTale(dir);
  saveTale(dir, { ...now, scenes: now.scenes.map(({ card: _, ...s }) => (s.key === 'home' ? { ...s, x: 90 } : s)) });
  expect(JSON.parse(text('story/board.json'))).toMatchObject({ zoom: 2, scenes: { home: { x: 90, color: 'red' } } });
  expect(JSON.parse(text('story/board.json')).scenes.home.card).toBeUndefined();
  expect(t.odd).toBeUndefined();
});

test('accents, long names and a double name in the story don’t stop it from being saved', () => {
  const long = 'a'.repeat(120), second = '=== début ===\nThe second one.\n-> END\n';
  put('story/story.ink', `-> dépôt\n\n=== dépôt ===\nA shed.\n-> début\n\n=== début ===\nThe first one.\n-> ${long}\n\n${second}\n=== ${long} ===\nFar.\n-> END\n`);
  const t = readTale(dir);
  expect(t.scenes.map((s) => s.key)).toEqual(['dépôt', 'début', long]);
  expect(t.scenes[0]!.go).toEqual([{ label: '', to: 'début' }]);
  expect(t.odd).toEqual([expect.stringContaining('“début”')]);
  const now = saveTale(dir, { ...t, scenes: t.scenes.map((s) => (s.key === 'début' ? { ...s, text: 'Changed.' } : s)) });
  expect(text('story/story.ink')).toContain('Changed.');
  expect(text('story/story.ink')).toContain(second);
  expect(text('story/story.ink')).not.toContain('The first one.');
  expect(now.scenes).toHaveLength(3);
  expect(() => saveTale(dir, { ...now, scenes: [...now.scenes, scene('début')] })).toThrow(/“début”/);
  // removing the first one would bring up the second, and lose it at the change after that
  expect(() => saveTale(dir, { ...now, scenes: now.scenes.filter((s) => s.key !== 'début') })).toThrow(/Press Undo/);
  expect(text('story/story.ink')).toContain(second);
});

test('a folder that leads out of the project is left alone', () => {
  const away = mkdtempSync(join(tmpdir(), 'cairvio away '));
  try {
    const none = readTale(dir);
    for (const name of ['story', 'characters']) {
      symlinkSync(away, at(name), 'junction');
      expect(() => readTale(dir)).toThrow(/outside this project/);
      expect(() => saveTale(dir, full(none))).toThrow(/outside this project/);
      rmSync(at(name));
    }
    mkdirSync(at('story'));
    symlinkSync(away, at('story/pictures'), 'junction');
    expect(() => putPicture(dir, 'start', '<svg xmlns="http://www.w3.org/2000/svg"/>')).toThrow(/outside this project/);
    expect(readdirSync(away)).toEqual([]);
    rmSync(at('story'), { recursive: true });
    symlinkSync(join(away, 'new'), at('story'), 'junction');
    expect(() => saveTale(dir, full(none))).toThrow(/outside this project/);
    expect(readdirSync(away)).toEqual([]);
    rmSync(at('story'));
    // one linked file, for reading, saving and removing
    const out = join(away, 'secret.md');
    writeFileSync(out, '# Secret');
    for (const name of ['story/story.ink', 'story/board.json', 'characters/bram.md', 'story/pictures/start.svg']) {
      const t = saveTale(dir, full(readTale(dir)));
      rmSync(at(name), { force: true });
      mkdirSync(join(at(name), '..'), { recursive: true });
      symlinkSync(out, at(name));
      expect(() => readTale(dir), name).toThrow(/outside this project/);
      expect(() => saveTale(dir, { ...t, people: [] }), name).toThrow(/outside this project/);
      for (const f of ['story', 'characters']) rmSync(at(f), { recursive: true, force: true });
    }
    // saving goes by way of a second file, and a link there is no way out either
    mkdirSync(at('story'));
    for (const f of ['story.ink', 'board.json']) symlinkSync(out, at(`story/${f}.next`));
    saveTale(dir, full(readTale(dir)));
    expect(readTale(dir).scenes).toHaveLength(2);
    expect([readdirSync(away), readFileSync(out, 'utf8')]).toEqual([['secret.md'], '# Secret']);
    for (const f of ['story', 'characters']) rmSync(at(f), { recursive: true });
    // a link to another place in the same project is fine
    mkdirSync(at('text'));
    symlinkSync(at('text'), at('story'), 'junction');
    saveTale(dir, full(readTale(dir)));
    expect(existsSync(at('text/story.ink'))).toBe(true);
  } finally { rmSync(away, { recursive: true, force: true }); }
});

test('a file in another encoding is not broken: the story is refused, and the places are set aside byte for byte', () => {
  const t = saveTale(dir, full(readTale(dir))), old = Buffer.from('=== a ===\nCafé.\n-> END\n', 'latin1'), places = Buffer.from('\ufeff{"scenes": {}}', 'utf16le');
  writeFileSync(at('story/board.json'), places);
  saveTale(dir, { ...readTale(dir), rules: [] });
  expect(readFileSync(at('story/board-damaged.json')).equals(places)).toBe(true);
  writeFileSync(at('story/story.ink'), old);
  expect(() => readTale(dir)).toThrow(/story\/story\.ink isn’t saved as UTF-8/);
  expect(() => saveTale(dir, t)).toThrow(/UTF-8/);
  expect(readFileSync(at('story/story.ink')).equals(old)).toBe(true);
});

// A story in several files

const four = () => {
  put('story/story.ink', '// The lighthouse\nINCLUDE chapters/storm.ink\n-> start\n\n=== start ===\nYou sail.\n-> storm\n');
  put('story/chapters/storm.ink', '// by Kim\n\n=== storm ===\nIt rains.\n-> home\n\n=== by_hand ===\n{ x: rain | sun }\n-> END\n');
};

test('every scene stays in the file it is in, and only that file changes', () => {
  four();
  const t = readTale(dir), main = text('story/story.ink');
  expect(t.scenes.map((s) => [s.key, s.file])).toEqual([['start', undefined], ['storm', 'chapters/storm.ink'], ['by_hand', 'chapters/storm.ink']]);
  expect([t.chapters, t.odd]).toEqual([['chapters/storm.ink'], undefined]);
  saveTale(dir, { ...t, scenes: [...t.scenes.map((s) => (s.key === 'storm' ? { ...s, text: 'It pours.' } : s)), scene('home', { file: 'chapters/storm.ink', end: true })] });
  expect(text('story/story.ink')).toBe(main);
  expect(text('story/chapters/storm.ink')).toMatch(/^\/\/ by Kim\n\n=== storm ===[\s\S]+It pours\.[\s\S]+\{ x: rain \| sun \}[\s\S]+=== home ===/);
  expect(cardOf(readTale(dir), 'storm').body).toContain('`story/chapters/storm.ink`');
  put('story/chapters/storm.ink', text('story/chapters/storm.ink').replace('pours', 'snows'));
  expect(() => saveTale(dir, { ...t, rules: ['x'] })).toThrow(/changed somewhere else/);
});

test('a scene moves to another chapter, also a new one, and what was written by hand stays', () => {
  four();
  let t = readTale(dir);
  t = saveTale(dir, { ...t, scenes: t.scenes.map((s) => ({ ...s, file: s.key === 'start' ? 'night.ink' : undefined })) });
  expect(t.scenes.map((s) => [s.key, s.file])).toEqual([['start', 'night.ink'], ['storm', undefined], ['by_hand', 'chapters/storm.ink']]);
  expect(text('story/story.ink')).toMatch(/^\/\/ The lighthouse\nINCLUDE chapters\/storm\.ink\nINCLUDE night\.ink\n-> start\n/);
  expect(text('story/night.ink')).toMatch(/^=== start ===/);
  expect(text('story/chapters/storm.ink')).not.toContain('=== storm');
  t = saveTale(dir, { ...t, scenes: [t.scenes[1]!, t.scenes[0]!, t.scenes[2]!] });
  expect([t.scenes[0]!.key, /^-> storm$/m.test(text('story/story.ink'))]).toEqual(['storm', true]);
  put('story/other.ink', 'Mine');
  expect(() => saveTale(dir, { ...t, scenes: t.scenes.map((s) => ({ ...s, file: 'other.ink' })) })).toThrow(/already that the story doesn’t use/);
  for (const file of ['../x.ink', '..\\escape.ink', '\\escape.ink', '/etc/x.ink', 'c:/x.ink', 'x.txt', 'a/./b.ink']) expect(() => saveTale(dir, { ...t, scenes: t.scenes.map((s) => ({ ...s, file })) })).toThrow(/A chapter can’t be in/);
  expect(existsSync(at('escape.ink'))).toBe(false);
});

test('one name in two files is said, and nothing is lost by it', () => {
  four();
  put('story/chapters/storm.ink', `${text('story/chapters/storm.ink')}\n=== start ===\nTwice.\n`);
  const t = readTale(dir);
  expect(t.odd).toEqual([expect.stringMatching(/“start” is in story\/story\.ink and in story\/chapters\/storm\.ink/)]);
  expect(() => saveTale(dir, { ...t, scenes: t.scenes.filter((s) => s.key !== 'start') })).toThrow(/Two scenes are called/);
  saveTale(dir, { ...t, scenes: t.scenes.map((s) => (s.key === 'storm' ? { ...s, text: 'Wind.' } : s)) });
  expect(text('story/chapters/storm.ink')).toContain('Twice.');
});

test('files that take each other in, or that are not there, are read once', () => {
  put('story/story.ink', 'INCLUDE a.ink\nINCLUDE gone.ink\nINCLUDE ../out.ink\n');
  put('story/a.ink', 'INCLUDE b.ink\nINCLUDE story.ink\n=== one ===\n-> two\n');
  put('story/b.ink', 'INCLUDE a.ink\n=== two ===\n-> END\n');
  put('out.ink', '=== three ===\n-> END\n');
  expect(readTale(dir).scenes.map((s) => [s.key, s.file])).toEqual([['one', 'a.ink'], ['two', 'b.ink']]);
});
