import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { describe, expect, it } from 'vitest';
import { borneOut, join, withLines } from '../src/engine/idea-lines';
import { practiceProject } from '../src/engine/practice';
import { practiceMinds } from '../src/engine/practice-ideas';
import { layout, twoLines } from '../src/renderer/atlas-layout';
import type { Actor, Idea } from '../src/shared/types';

const idea = (name: string, steps: [who: string, kind: Actor, where?: string][], sure?: (boolean | null)[]): Idea => ({ name, idea: 'why', decisions: [], steps: steps.map(([who, kind, where]) => ({ who, kind, say: `${who}.`, ...(where ? { where } : {}) })), ...(sure ? { sure } : {}) });
/** Whether a line from the one place to the other is drawn, in an app of these files. */
const drawn = (files: Record<string, string>, a: string, b: string) => borneOut(join(new Map(Object.entries(files))), idea('x', [['A', 'rule', a], ['B', 'rule', b]]))[0];

describe('a line on the map', () => {
  const app = {
    'src/web/page.ts': "import { list } from './list';\nexport const page = () => list(fetch('/api/loops?near=1'));\n",
    'src/web/list.ts': 'export const list = (x) => x;\n', 'src/web/alone.ts': 'export const a = 1;\n',
    'src/server/app.ts': "import { score } from '../core/score';\nimport { keep } from '../core/keep';\nif (url === '/api/loops') keep(score());\n",
    'src/core/score.ts': "import { deep } from './deep';\nimport type { Shape } from './shape';\nexport const score = () => deep;\n",
    'src/core/deep.ts': 'export const deep = 1;\n', 'src/core/keep.ts': 'export const keep = (x) => x;\n', 'src/core/shape.ts': 'export interface Shape { a: 1 }\n',
  };
  it('is drawn when one place uses the other, also through files between them, and either way round', () => {
    expect(drawn(app, 'src/server/app.ts:1', 'src/core/deep.ts:1')).toBe(true);
    expect(drawn(app, 'src/core/deep.ts:1', 'src/server/app.ts:1')).toBe(true);
    expect(drawn(app, 'src/core/deep.ts:1', 'src/core/deep.ts')).toBe(true);
  });
  it('is drawn when one file uses both, and from a page to the server that answers its address', () => {
    expect(drawn(app, 'src/core/score.ts:3', 'src/core/keep.ts:1')).toBe(true);
    expect(drawn(app, 'src/web/page.ts:2', 'src/core/score.ts:3')).toBe(true);
  });
  it('is left out when nothing joins the places, or only the shape of something does', () => {
    expect(drawn(app, 'src/web/alone.ts:1', 'src/core/deep.ts:1')).toBe(false);
    expect(drawn(app, 'src/core/score.ts:3', 'src/core/shape.ts:1')).toBe(false);
  });
  it('is left out when a place isn’t in the project, is past the end of its file, or wasn’t told', () => {
    expect(drawn(app, 'src/core/gone.ts:1', 'src/core/deep.ts:1')).toBe(false);
    expect(drawn(app, 'src/core/deep.ts:90', 'src/core/score.ts:1')).toBe(false);
    expect(borneOut(join(new Map(Object.entries(app))), idea('x', [['A', 'rule', 'src/core/deep.ts:1'], ['B', 'result']]))).toEqual([false]);
  });
  it('from the person is drawn to any real place, since a person isn’t in the code', () => {
    const j = join(new Map(Object.entries(app)));
    expect(borneOut(j, idea('x', [['You', 'you'], ['Page', 'screen', 'src/web/page.ts:1'], ['You', 'you'], ['Out', 'result']]))).toEqual([true, true, false]);
  });
  it('isn’t drawn between two pages that ask for the same address, or go to the same page', () => {
    expect(drawn({ 'a.ts': "fetch('/api/plan');", 'b.ts': "fetch('/api/plan');" }, 'a.ts:1', 'b.ts:1')).toBe(false);
    expect(drawn({ 'a.ts': "nav('/settings/me');", 'b.ts': "nav('/settings/me');" }, 'a.ts:1', 'b.ts:1')).toBe(false);
    expect(drawn({ 'a.ts': 'call(`/api/plan/${id}`);', 'b.ts': "app.get('/api/plan', plan);" }, 'a.ts:1', 'b.ts:1')).toBe(true);
  });
  it('isn’t called missing when Cairvio can’t read that kind of code', () => {
    const j = join(new Map([['a.ts', 'export {};\n']]), ['app/a.rb', 'app/b.rb']);
    expect(borneOut(j, idea('x', [['You', 'you'], ['A', 'rule', 'app/a.rb:3'], ['B', 'rule', 'app/b.rb:1'], ['C', 'rule', 'gone.rb:1']]))).toEqual([true, null, false]);
    expect(borneOut(j, idea('x', [['You', 'you'], ['A', 'rule', 'gone.ts:0'], ['B', 'rule', 'gone.ts:0']]))).toEqual([false, false]);
  });
  it('reads the folder as it stands, uncommitted too, also inside a bigger repo', async () => {
    const root = mkdtempSync(path(tmpdir(), 'cairvio-inside-')), app = path(root, 'app');
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: root });
    mkdirSync(app);
    writeFileSync(path(app, 'a.ts'), 'export {};\n');
    git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x');
    writeFileSync(path(app, 'a.ts'), "import { b } from './b';\n\nb();\n");
    writeFileSync(path(app, 'b.ts'), 'export const b = () => 1;\n');
    expect((await withLines(app, [idea('x', [['A', 'rule', 'a.ts:3'], ['B', 'result', 'b.ts:1']])]))[0]!.sure).toEqual([true]);
  });
  it('follows a page to its script', () => {
    expect(drawn({ 'index.html': '<script src="js/app.js"></script>', 'js/app.js': 'go();\n' }, 'index.html:1', 'js/app.js:1')).toBe(true);
  });
  it('follows a Godot game by the names of its scripts and by address, from the folder the game is in', () => {
    const game = {
      'game/project.godot': '', 'game/main.tscn': '[ext_resource path="res://boat.gd" id="1"]\n', 'game/boat.gd': 'extends Node2D\nvar l := Lamp.new() # not a Rock\nvar s := "Rock"\nvar feel = load("res://feel.json")\n',
      'game/lamp.gd': 'class_name Lamp\nextends Node2D\n', 'game/rock.gd': 'class_name Rock\nextends Node2D\n', 'game/feel.json': '{}\n',
    };
    expect(['game/boat.gd', 'game/lamp.gd', 'game/feel.json', 'game/rock.gd'].map((f) => drawn(game, 'game/main.tscn:1', f))).toEqual([true, true, true, false]);
  });
  it('says nothing about lines when nobody could look, which isn’t a no', async () => {
    const all = await withLines(mkdtempSync(path(tmpdir(), 'cairvio-none-')), [idea('x', [['You', 'you'], ['Out', 'result', 'a.ts:1']], [true])]);
    expect(all[0]!.sure).toBeUndefined();
    expect(layout(all)).toMatchObject({ lines: [], gone: 0, unread: 1 });
  });
  it('reads the practice project from git, with a few lines it can’t find', async () => {
    const project = practiceProject(path(mkdtempSync(path(tmpdir(), 'cairvio-lines-')), 'practice'));
    const all = await withLines(project, await practiceMinds(0).ideas(project, []));
    expect(all.map((i) => i.sure)).toEqual([[true, true, true, true], [true, true], [true, false, false], [true, true, true]]);
  });
});

describe('the map', () => {
  it('stands every part right of what leads to it, once, with every idea it serves', () => {
    const { nodes, lines, gone } = layout([
      idea('One', [['You', 'you'], ['Scores', 'rule'], ['List', 'screen'], ['Out', 'result']], [true, true, false]),
      idea('Two', [['Map', 'screen'], ['Maps', 'outside'], ['scores', 'rule'], ['Out', 'result']], [true, true, true]),
    ]);
    const x = (k: string) => nodes.get(k)!.x;
    expect(nodes.get('scores')!.ideas).toEqual([{ name: 'One', step: 1 }, { name: 'Two', step: 2 }]);
    expect([x('map'), x('maps'), x('scores'), x('list'), x('result One')]).toEqual([...[x('map'), x('maps'), x('scores'), x('list'), x('result One')]].sort((a, b) => a - b));
    expect(x('result One')).toBe(x('result Two'));
    expect([lines.length, gone]).toEqual([5, 1]);
  });
  it('ends, and stays inside its room, when ways go round or are very long', () => {
    const round = layout([idea('A', [['P', 'rule'], ['Q', 'rule'], ['R', 'result']]), idea('B', [['Q', 'rule'], ['P', 'rule'], ['R', 'result']])]);
    expect(round.nodes.size).toBe(4);
    const chain = Array.from({ length: 4 }, (_, i) => idea(`I${i}`, [[`p${i * 3}`, 'rule'], [`p${i * 3 + 1}`, 'rule'], [`p${i * 3 + 2}`, 'rule'], [`p${i * 3 + 3}`, 'rule'], ['Out', 'result']]));
    const long = layout(chain);
    expect(long.wide).toBeGreaterThan(130);
    for (const n of long.nodes.values()) expect(n.x + long.wide).toBeLessThanOrEqual(1100.01);
    expect(new Set([...long.nodes.values()].map((n) => `${Math.round(n.x)} ${Math.round(n.y)}`)).size).toBe(long.nodes.size);
  });
  it('fits a narrow page, and is wider than its page only when that is tiny', () => {
    const all = [idea('A', Array.from({ length: 6 }, (_, i) => [`p${i}`, i === 5 ? 'result' : 'rule'] as [string, 'rule']))];
    for (const page of [939, 620, 470]) {
      const { nodes, wide, room, slim } = layout(all, page);
      expect([slim, room]).toEqual([true, page]);
      expect(wide).toBeGreaterThan(65);
      const x = [...nodes.values()].map((n) => n.x).sort((a, b) => a - b);
      expect(x.at(-1)! + wide).toBeLessThanOrEqual(page + 0.01);
      x.slice(1).forEach((v, i) => expect(v - x[i]!).toBeGreaterThan(wide));
    }
    expect(layout(all, 300).room).toBe(470);
    expect(layout(all, 940)).toEqual(layout(all));
  });
  it('writes a long name over two lines', () => {
    expect(twoLines('The best one stands out', 14)).toEqual(['The best one', 'stands out']);
    expect(twoLines('Unbreakablyverylong', 8)).toEqual(['Unbreak…']);
    // an m is wider than an i
    expect(twoLines('Mmmmmm iiiiii', 8, (t) => [...t].reduce((n, c) => n + (/m/i.test(c) ? 2 : 1), 0))).toEqual(['Mmm…', 'iiiiii']);
  });
});
