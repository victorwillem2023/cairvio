// Shared types that may not gain optional fields (workflow/tools/lib/typeshapes.mjs) and folders that may not get wider
// (lib/width.mjs): the gate's *shapes* and *width* checks, with in-memory files.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { grownShapes, newShapes, optionalCounts, shapeEntries, typeShapes } from '../../payload/workflow/tools/lib/typeshapes.mjs';
import { wideFolders, widened } from '../../payload/workflow/tools/lib/width.mjs';
import { QUALITY, readLevels } from '../../payload/workflow/tools/lib/levels.mjs';

const run = [
  '// a?: in a comment is no field',
  'export interface Cand extends Base {',
  '  id: string;',
  '  wayUp?: boolean; // b?: nor here',
  '  readonly days?: number',
  '  /* gone?: x */',
  '  nested: { inner?: string; other?: number };',
  '  pick?(): void;',
  "  'odd-name'?: string,",
  '}',
  'export type Run<T> = Base & { a?: number; b: string; c?: { d?: 1 } };',
  'type Plain = string;',
].join('\n');

describe('shapes', () => {
  it('counts the optional fields at a type\'s own level: not in comments, not in a nested object', () => {
    assert.deepEqual(typeShapes(run), { Cand: 4, Run: 2 });
  });
  it('reads code with no semicolons, generics with a default, and a signature over several lines', () => {
    assert.deepEqual(typeShapes('export type Id = string\nexport interface Cand {\n  a?: number\n}\n'), { Cand: 1 });
    assert.deepEqual(typeShapes('export type Run<T = string> = { a?: number }\ninterface Box<T = {}> extends Base<T> { b?: 1; c: 2 }'), { Run: 1, Box: 1 });
    assert.deepEqual(typeShapes('interface Api {\n  load: (\n    id: string,\n    opts?: Opts,\n  ) => void\n  more?: (x?: number) => void\n}'), { Api: 1 });
  });
  it('strings and imports are no code: a /* or a brace in a string, import type with no semicolon', () => {
    assert.deepEqual(typeShapes("export const ALL = '/api/*'\nexport interface Route { a?: 1 }\n/** doc */"), { Route: 1 });
    assert.deepEqual(typeShapes("export interface A { open?: '{'; close?: string }"), { A: 2 });
    assert.deepEqual(typeShapes("import type Foo from './foo'\nimport { type Cand } from './run'\nexport type Bar = { a?: 1 }"), { Bar: 1 });
    assert.deepEqual(typeShapes("const re = /[\"']/g;\nexport interface Cand {\n  a?: 1\n}"), { Cand: 1 });
    assert.deepEqual(typeShapes('export type Id = string\n\nexport default function f() { return ok ? (a) : b }'), {});
    assert.deepEqual(typeShapes('export interface Cand { id: string }\nexport interface Cand { wayUp?: boolean; days?: number }'), { Cand: 2 });
  });
  it('a type that gains a field fails; one new to the baseline passes once and is named; with no baseline yet nothing fails', () => {
    assert.deepEqual(grownShapes({ 'a#A': 2, 'b#B': 1, 'c#C': 0 }, { 'a#A': 2 }), []);
    assert.deepEqual(newShapes({ 'a#A': 2, 'b#B': 1, 'c#C': 0 }, { 'a#A': 2 }), [{ name: 'b#B', now: 1 }]);
    assert.deepEqual(grownShapes({ 'a#A': 3 }, { 'a#A': 2 }), [{ name: 'a#A', was: 2, now: 3 }]);
    assert.deepEqual(grownShapes({ 'a#A': 9 }, undefined), []);
  });
  it('reads a named type or every type of a file, and names an entry that points at nothing', () => {
    const files = new Map([['src/run.ts', run]]);
    assert.deepEqual(optionalCounts(files, ['src/run.ts#Cand', 'src/run.ts#Nope', 'src/gone.ts']), { counts: { 'src/run.ts#Cand': 4 }, missing: ['src/run.ts#Nope', 'src/gone.ts'] });
    assert.deepEqual(optionalCounts(files, ['src/run.ts']).counts, { 'src/run.ts#Cand': 4, 'src/run.ts#Run': 2 });
  });
  it('a seam\'s interface is a shape too', () => {
    assert.deepEqual(shapeEntries(['src/run.ts#Cand'], [{ interface: 'src/sport.ts' }, { interface: null }]), ['src/run.ts#Cand', 'src/sport.ts']);
  });
});

describe('width', () => {
  const paths = [...Array(4).keys()].map((i) => `src/a/f${i}.ts`).concat(['src/b/x.ts', 'src/a/deep/y.ts', 'docs/z.ts']);
  it('counts the files directly in a folder, only where include says, and names the folders over max', () => {
    assert.deepEqual(wideFolders(paths, { max: 3, include: ['src/**'] }), { 'src/a': 4 });
    assert.deepEqual(wideFolders(paths, { max: 4, include: ['src/**'] }), {});
  });
  it('a wide folder of today may stay, not get wider; a new one fails', () => {
    assert.deepEqual(widened({ 'src/a': 4, 'src/c': 30 }, { 'src/a': 4 }), [{ folder: 'src/c', now: 30, was: null }]);
    assert.deepEqual(widened({ 'src/a': 5 }, { 'src/a': 4 }), [{ folder: 'src/a', now: 5, was: 4 }]);
  });
  it('both fail in a prototype as in production, and the owner may turn one down', () => {
    assert.ok(QUALITY.includes('shapes') && QUALITY.includes('width'));
    const { checks } = readLevels(JSON.stringify({ phase: 'prototype' }));
    assert.equal(checks.shapes ?? 'fail', 'fail');
    assert.equal(checks.width ?? 'fail', 'fail');
    assert.equal(readLevels(JSON.stringify({ phase: 'prototype', checks: { width: 'advise' } })).checks.width, 'advise');
  });
});
