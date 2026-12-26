import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { fetchModel, hints, stillest } from '../src/engine/hear';

let server: Server | undefined, folder = '';
afterEach(() => { server?.close(); if (folder) rmSync(folder, { recursive: true, force: true }); });
const serving = async (body: string) => {
  folder = mkdtempSync(join(tmpdir(), 'hear-'));
  server = createServer((_q, a) => a.end(body));
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
};

test('a model that is another file than the known one is thrown away', async () => {
  const from = await serving('something else');
  await expect(fetchModel(folder, () => undefined, from, [{ file: 'a.onnx', size: 14, sha: 'f'.repeat(64) }])).rejects.toThrow('thrown away');
  expect(readdirSync(folder)).toEqual([]);
});

test('the right model stands there when it is whole', async () => {
  const from = await serving('the model');
  await fetchModel(folder, () => undefined, from, [{ file: 'a.onnx', size: 9, sha: createHash('sha256').update('the model').digest('hex') }]);
  expect(readFileSync(join(folder, 'a.onnx'), 'utf8')).toBe('the model');
  expect(readdirSync(folder)).toEqual(['a.onnx']);
});

test('names go along as plain words', () => {
  expect(hints(['route-engine', 'a/b:9 thing', 'ab', 'Cairvio'])).toBe('Cairvio :2.5/Codex :2.5/GitHub :2.5/route engine :2.5/a b 9 thing :2.5');
});

test('a long stretch is cut where it is still', () => {
  const sound = new Float32Array(16_000 * 10).fill(0.3);
  sound.fill(0, 16_000 * 6, 16_000 * 7);
  const cut = stillest(sound, 16_000 * 2, 16_000 * 9);
  expect(cut).toBeGreaterThan(16_000 * 6);
  expect(cut).toBeLessThan(16_000 * 7);
});
