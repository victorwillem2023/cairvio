// What can be checked without playing: the Lua is written right, and the files it asks for are there.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { wrongIn } from '../tools/check.mjs';

test('the Lua of the game can be read, and finds its files', () => {
  assert.deepEqual(wrongIn(join(import.meta.dirname, '..', 'game')), []);
});
