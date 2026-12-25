import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fileIn, frontWith, MODEL, namesFor, PICTURE, pictureIn, placeIn, useOf, windowOf, type Win } from '../src/engine/programs';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'programs-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const run = (command: string) => { const u = useOf('Bash', { command }); return u && `${u.program}${u.unseen ? ', unseen' : ''}`; };
const wins = (...names: string[]): Win[] => names.map((name, i) => ({ id: `window:${i + 1}:0`, name }));

describe('steps in a real program', () => {
  it('knows its tools, also from a plugin', () => {
    for (const [tool, is] of [['mcp__blender__look', 'blender'], ['mcp__plugin_cairvio_blender__execute_blender_code', 'blender'], ['mcp__unity__manage_scene', 'unity'], ['mcp__unreal__call_tool', 'unreal'], ['mcp__godot__run_project', 'godot'], ['mcp__blender-mcp__x', 'blender']] as const) expect([tool, useOf(tool, {})?.program]).toEqual([tool, is]);
    for (const tool of ['mcp__github__blender', 'mcp__toolbox__ask', 'Read', 'Edit']) expect(useOf(tool, { file_path: 'blender.md' })).toBeNull();
    expect(useOf('mcp__blender__execute_blender_code_for_cli', {})?.unseen).toBe(true);
  });

  it('knows it as a command, and when no window comes', () => {
    expect(run('blender -b scene.blend -P make.py')).toBe('blender, unseen');
    expect(run('cd art && blender --background --python make.py')).toBe('blender, unseen');
    expect(run('"C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe" -b a.blend')).toBe('blender, unseen');
    expect(run('/opt/blender/blender art/tower.blend')).toBe('blender');
    expect(run('timeout 60 godot --headless --path game --import')).toBe('godot, unseen');
    expect(run('Unity.exe -batchmode -projectPath . -quit')).toBe('unity, unseen');
    expect(run('UnrealEditor-Cmd.exe Game.uproject -run=Cook')).toBe('unreal, unseen');
    expect(run('UnrealEditor Game.uproject -RenderOffscreen')).toBe('unreal, unseen');
    for (const c of ['nohup blender -b a.blend', 'for f in *.blend; do blender -b $f; done', '/c/Program\\ Files/Blender/blender.exe -b a', 'cairvio turn --for "Playing x" --screen -- blender -b a.blend', 'DISPLAY=:1 timeout 20s blender -b a']) expect([c, run(c)]).toEqual([c, 'blender, unseen']);
    expect(run('Start-Process -FilePath "C:\\x\\blender.exe" a.blend')).toBe('blender');
    expect(run('godot --headless --path game --import && godot --path game')).toBe('godot');
    expect(run('blender a.blend & grep -b x y')).toBe('blender');
    const began = Date.now(); run('\n'.repeat(50_000)); expect(Date.now() - began).toBeLessThan(500);
    for (const c of ['which blender', 'grep blender README.md', 'cat docs/unity.md', 'npm run blender', 'blender --version', 'git commit -m "blender -b"', 'pip install blender-mcp', 'git commit -m "Add tower (Blender export)"', 'cat > a.md <<EOF\nblender makes this\nEOF', 'echo "x; blender -b"']) expect([c, run(c)]).toEqual([c, null]);
  });
});

describe('the window it works in', () => {
  it('is that of the program, and never a page about it', () => {
    const pages = wins('Blender 5.1 - Google Chrome', 'blender.org - Blender 5.1 - Mozilla Firefox', 'Blender', 'Blender - File Explorer', 'Get Unity - Unity 6.3 - Google Chrome', 'Unreal Editor - Epic - Microsoft Edge');
    for (const p of ['blender', 'unity', 'unreal', 'godot'] as const) expect(windowOf(p, pages, [], [])).toBeNull();
    expect(windowOf('blender', [...pages, { id: 'b', name: ' (Unsaved) - Blender 4.0' }], [], [])).toMatchObject({ id: 'b' });
    expect(windowOf('blender', wins('* tower [/work/art/tower.blend] - Blender 5.1.2 LTS'), ['/work'], [])).toMatchObject({ id: 'window:1:0' });
  });

  it('with two of them is the one with a file of this work, or none', () => {
    const two = wins('cake [C:\\own\\cake.blend] - Blender 5.1', 'tower [C:\\Work\\art\\tower.blend] - Blender 5.1');
    expect(windowOf('blender', two, ['c:/work'], [])).toMatchObject({ id: 'window:2:0' });
    expect(windowOf('blender', two, ['c:/else'], [])).toBe('other');
    expect(windowOf('blender', two, ['c:/work', 'c:/own'], [])).toBe('many');
    expect(windowOf('blender', wins('s [C:\\Work-secret\\s.blend] - Blender 5.1'), ['c:/work'], [])).toBe('other');
    expect(windowOf('blender', wins('(Unsaved) - Blender 5.1', two[0]!.name), ['c:/work'], [])).toMatchObject({ id: 'window:1:0' });
  });

  it('is found by the long dash of a newer Blender too', () => {
    expect(windowOf('blender', wins('pot [C:\\Work\\art\\pot.blend] — Blender 5.3.1'), ['c:/work'], [])).toMatchObject({ id: 'window:1:0' });
    expect(windowOf('blender', wins('(Unsaved) — Blender 5.3.1'), ['c:/work'], [])).toMatchObject({ id: 'window:1:0' });
    expect(windowOf('blender', wins('own [C:\\Own\\a.blend] — Blender 5.3.1'), ['c:/work'], [])).toBe('other');
  });

  it('is not a saved file without its folder, and knows the home folder by its short name', () => {
    for (const t of ['cake.blend - Blender 5.1', 'cake (Recovered) - Blender 5.1', 'Donut tutorial - Blender 4.2']) expect(windowOf('blender', wins(t), ['/work'], []), t).toBe('other');
    expect(windowOf('blender', wins('tower [~/work/tower.blend] - Blender 5.0', '(Unsaved) - Blender 5.0'), [join(homedir(), 'work')], [])).toMatchObject({ id: 'window:1:0' });
    expect(windowOf('blender', wins('(Unsaved) - Blender 5.0'), ['/work'], [], true)).toBe('other');
    // a project that kept the name the program gave it can be any of theirs
    expect(windowOf('unity', wins('Main - My project - Windows - Unity 6.3'), ['/work'], ['My project'])).toBe('other');
    expect(windowOf('unity', wins('Main - Moon - Boss - Windows - Unity 6.3'), ['/work'], ['Moon'])).toBe('other');
    for (const t of ['mcp__unity-docs__search', 'mcp__godot_docs__get_class', 'mcp__blender-reference__find']) expect(useOf(t, {}), t).toBeNull();
    expect(useOf('mcp__plugin_unity-mcp__run', {})).toMatchObject({ program: 'unity' });
  });

  it('is never another project of the person', () => {
    mkdirSync(join(dir, 'Moon Base', 'ProjectSettings'), { recursive: true }); writeFileSync(join(dir, 'Moon Base', 'ProjectSettings', 'ProjectVersion.txt'), 'x');
    writeFileSync(join(dir, 'Coins.uproject'), '{}');
    mkdirSync(join(dir, 'game')); writeFileSync(join(dir, 'game', 'project.godot'), '[application]\n\nconfig/name="Boat"\n');
    const [unity, unreal, godot] = (['unity', 'unreal', 'godot'] as const).map((p) => namesFor(p, [dir]));
    expect([unity, unreal, godot]).toEqual([['Moon Base'], ['Coins'], ['Boat']]);
    const mine = 'Main - Moon Base - Windows, Mac, Linux - Unity 6.3 LTS (6000.3.2f1) <DX12>', other = mine.replace('Moon Base', 'Secret');
    expect(windowOf('unity', wins(other), [dir], unity!)).toBe('other');
    expect(windowOf('unity', wins(other), [dir], [])).toBe('other');
    expect(windowOf('unity', wins(other, mine), [dir], unity!)).toMatchObject({ name: mine });
    expect(windowOf('unreal', wins('Old Coins - Unreal Editor', 'Level - Coins - Unreal Editor'), [dir], unreal!)).toMatchObject({ id: 'window:2:0' });
    expect(windowOf('unreal', wins('Old Coins - Unreal Editor'), [dir], unreal!)).toBe('other');
    expect(windowOf('godot', wins('level.tscn - Boat - Godot Engine', 'Boat (DEBUG)'), [dir], godot!)).toMatchObject({ name: 'Boat (DEBUG)' });
    expect(windowOf('godot', wins('level.tscn - Big Boat - Godot Engine'), [dir], godot!)).toBe('other');
  });
});

describe('what it made without a window', () => {
  it('is the newest file of this work that it named and just wrote', () => {
    const put = (name: string, ago: number) => { writeFileSync(join(dir, name), 'x'); const at = (Date.now() - ago) / 1000; utimesSync(join(dir, name), at, at); return join(dir, name); };
    const old = put('old.png', 90_000); put('one.png', 3000); const two = put('two shots.png', 1000), model = put('tower.blend', 1000); put('tower.blend1', 0);
    const since = Date.now() - 10_000;
    expect(fileIn(`Saved: '${two}'\none.png ${old}`, PICTURE, [dir], since)).toMatch(/two shots\.png$/);
    expect(fileIn('--render-output one.png', PICTURE, [dir], since)).toMatch(/one\.png$/);
    expect(fileIn(old, PICTURE, [dir], since)).toBeNull();
    expect(fileIn(`save_as_mainfile(filepath="${model}") tower.blend1`, MODEL, [dir], since)).toMatch(/tower\.blend$/);
    mkdirSync(join(dir, 'work'));
    expect(fileIn(`${two} ../one.png`, PICTURE, [join(dir, 'work')], since)).toBeNull();
    for (const far of ['https://evil.example/a/b.png', '//evil.example/a/b.png', '\\\\evil\\a\\b.png', 'out=//evil/a.png']) expect(fileIn(far, PICTURE, [dir], 0)).toBeNull();
  });

  it('is the picture its tool gave back', () => {
    expect(pictureIn([{ type: 'text', text: 'ok' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }])).toBe('data:image/png;base64,AAAA');
    expect(pictureIn('ok')).toBeNull();
    expect(pictureIn([{ type: 'image', source: { type: 'base64', media_type: 'image/svg+xml', data: 'AAAA' } }])).toBeNull();
  });
});

it('brings a window forward by its number, and puts no title in a command', () => {
  const win = frontWith('blender', 'window:1234:0', '', 'win32');
  expect(win.env).toEqual({ CAIRVIO_WINDOW: '1234', CAIRVIO_PROCESS: 'blender', CAIRVIO_NAME: '' });
  expect(Buffer.from(win.args.at(-1)!, 'base64').toString('utf16le')).toContain('SetForegroundWindow');
  expect(frontWith('unity', null, 'Moon', 'win32').env).toMatchObject({ CAIRVIO_WINDOW: '0', CAIRVIO_NAME: 'Moon' });
  expect(frontWith('blender', 'window:77:0', '', 'linux')).toMatchObject({ file: 'xdotool', args: ['windowactivate', '77'] });
});

it('reads where the window is, also on a screen to the left', () => {
  expect(placeIn('-1920 0 -640 720\r\n')).toEqual({ x: -1920, y: 0, width: 1280, height: 720 });
  for (const out of ['', '1 2 3', '5 5 5 5']) expect(placeIn(out)).toBeUndefined();
});
