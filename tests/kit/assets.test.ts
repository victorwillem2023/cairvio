// What a model, picture or sound says about itself, and which are far too big (lib/assets.mjs).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { insideOf, pixels, tooBig, triangles } from '../../payload/workflow/tools/lib/assets.mjs';

const home = process.cwd();
let dir = '';
before(() => { dir = mkdtempSync(join(tmpdir(), 'assets-')); process.chdir(dir); });
after(() => { process.chdir(home); rmSync(dir, { recursive: true, force: true }); });

const png = (w: number, h: number) => { const b = Buffer.alloc(33); b.write('\x89PNG\r\n\x1a\n', 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const glb = (json: object) => {
  const text = Buffer.from(JSON.stringify(json)), head = Buffer.alloc(20);
  head.write('glTF', 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(text.length, 12); head.write('JSON', 16, 'latin1');
  return Buffer.concat([head, text]);
};
const model = (count: number, asset = {}) => glb({ asset: { version: '2.0', ...asset }, meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], accessors: [{ count: 9 }, { count }] });
const sized = (file: string, size: number) => { writeFileSync(file, 'x'); truncateSync(file, size); };

describe('assets', () => {
  it('reads the size of a picture from each kind of file, and says nothing about one it cannot read', () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x04, 0x38, 0x07, 0x80, 1, 0, 0, 0]);
    const tga = Buffer.alloc(18); tga[2] = 2; tga.writeUInt16LE(640, 12); tga.writeUInt16LE(480, 14);
    const psd = Buffer.alloc(26); psd.write('8BPS', 'latin1'); psd.writeUInt32BE(200, 14); psd.writeUInt32BE(300, 18);
    const webp = Buffer.alloc(30); webp.write('RIFF\0\0\0\0WEBPVP8X', 'latin1'); webp.writeUIntLE(511, 24, 3); webp.writeUIntLE(255, 27, 3);
    const box = Buffer.alloc(20); [16, 0, 0, 2047, 1023].forEach((n, i) => box.writeInt32LE(n, i * 4));
    const exr = Buffer.concat([Buffer.from([0x76, 0x2f, 0x31, 1, 2, 0, 0, 0]), Buffer.from('dataWindow\0box2i\0', 'latin1'), box]);
    const files: Record<string, [Buffer, number[] | null]> = {
      'a.png': [png(10, 20), [10, 20]], 'a.jpg': [jpg, [1920, 1080]], 'a.tga': [tga, [640, 480]], 'a.psd': [psd, [300, 200]], 'a.webp': [webp, [512, 256]],
      'a.exr': [exr, [2048, 1024]], 'a.hdr': [Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 512 +X 1024\n'), [1024, 512]], 'b.png': [Buffer.from('version https://git-lfs.github.com/spec/v1'), null], 'c.png': [Buffer.alloc(0), null],
    };
    for (const [f, [bytes, size]] of Object.entries(files)) { writeFileSync(f, bytes); assert.deepEqual(pixels(f), size, f); }
  });
  it('reads the triangles and the licence inside a glTF model', () => {
    writeFileSync('fox.glb', model(300, { copyright: '2024 (c) Ana', extras: { license: 'CC-BY-NC-4.0', title: 'Fox' } }));
    writeFileSync('fox.fbx', 'Kaydara FBX Binary');
    assert.deepEqual([triangles('fox.glb'), insideOf('fox.glb')], [100, '2024 (c) Ana; CC-BY-NC-4.0']);
    assert.deepEqual([triangles('fox.fbx'), insideOf('fox.fbx')], [null, '']);
  });
  it('names what is far too big, never what the engine makes smaller, and says what it could not measure', () => {
    writeFileSync('wall.png', png(8192, 8192)); writeFileSync('sky.hdr', '#?RADIANCE\n\n-Y 4096 +X 8192\n'); writeFileSync('ok.png', png(4096, 4096));
    writeFileSync('unity.png', png(8192, 8192)); writeFileSync('unity.png.meta', 'TextureImporter:\n  maxTextureSize: 2048\n  platformSettings:\n  - maxTextureSize: 4096\n');
    writeFileSync('godot.png', png(8192, 8192)); writeFileSync('godot.png.import', '[params]\nprocess/size_limit=0\n');
    writeFileSync('heavy.glb', model(6_000_000)); sized('film.mp4', 150 * 1024 * 1024); sized('rain.wav', 60 * 1024 * 1024);
    const { big, unmeasured } = tooBig(['wall.png', 'sky.hdr', 'ok.png', 'unity.png', 'godot.png', 'heavy.glb', 'film.mp4', 'rain.wav', 'fox.fbx', 'notes.md', 'tests/fixtures/wall.png', 'gone.png']);
    assert.deepEqual(big.map((l) => l.split(/[:,]/)[0]), ['wall.png is 8', 'godot.png is 8', 'heavy.glb has 2', 'film.mp4 is 150 MB', 'rain.wav is a sound of 60 MB without compression']);
    assert.match(big[0]!, /^wall\.png is 8,192 × 8,192 pixels, more than 4,096 on a side/);
    assert.deepEqual(unmeasured, ['fox.fbx']);
    assert.deepEqual(tooBig(['wall.png', 'film.mp4', 'heavy.glb'], { limits: { picture: 8192, triangles: false }, inLfs: (f) => f === 'film.mp4' }).big, []);
  });
});
