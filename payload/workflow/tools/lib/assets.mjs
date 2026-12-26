// What a model, picture or sound says about itself, read from the file's own first bytes: how big it is (pixels, triangles, bytes) and
// the licence its maker wrote inside. Nothing is opened in a program, and what can't be read is said to be unmeasured, never fine.
// Used by the gate's *assets* and *licences* checks (lib/policy.mjs), `licences.mjs` and `assets.mjs`.
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { extname } from 'node:path';
import { ASSET_FILE, isOwn } from './licences.mjs';
import { inMode } from './standalone.mjs';

const MB = 1024 * 1024;
/** What is far too big for one file, unless the project says otherwise (`assets` in the settings; false for one turns it off). GitHub refuses a file over 100 MB that Git LFS doesn't keep. */
export const LIMITS = { picture: 4096, sky: 8192, triangles: 1_000_000, sound: 50, megabytes: 100 };
const PICTURE = /\.(png|jpe?g|webp|gif|bmp|tga|psd|exr|hdr)$/i, SKY = /\.(exr|hdr)$/i, MODEL = /\.(glb|gltf|fbx|obj|dae|stl|usd[acz]?)$/i, SOUND = /\.(wav|aiff?)$/i;
const GLTF = /\.(glb|gltf)$/i;
const MOST_JSON = 32 * MB;

function bytes(file, length, at = 0) {
  const b = Buffer.alloc(length), fd = openSync(file, 'r');
  try { return b.subarray(0, readSync(fd, b, 0, length, at)); } finally { closeSync(fd); }
}

/** The sizes in a JPEG stand after its other parts (a camera's notes, a colour profile), so walk over those. */
function jpeg(b) {
  for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const kind = b[i + 1];
    if (kind === 0xff) { i++; continue; }
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
function webp(b) {
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)]; }
  return null;
}
function exr(b) {
  const name = 'dataWindow\0box2i\0', at = b.indexOf(name, 0, 'latin1');
  if (at < 0) return null;
  const [left, top, right, bottom] = [0, 4, 8, 12].map((n) => b.readInt32LE(at + name.length + 4 + n));
  return [right - left + 1, bottom - top + 1];
}
const starts = (b, text) => b.toString('latin1', 0, text.length) === text;

/** [width, height] in pixels, or null when the file doesn't say it in a way this reads. */
export function pixels(file) {
  try {
    const b = bytes(file, MB);
    let size = null;
    if (starts(b, '\x89PNG')) size = [b.readUInt32BE(16), b.readUInt32BE(20)];
    else if (starts(b, '\xff\xd8')) size = jpeg(b);
    else if (starts(b, 'RIFF') && b.toString('latin1', 8, 12) === 'WEBP') size = webp(b);
    else if (starts(b, 'GIF8')) size = [b.readUInt16LE(6), b.readUInt16LE(8)];
    else if (starts(b, 'BM')) size = [Math.abs(b.readInt32LE(18)), Math.abs(b.readInt32LE(22))];
    else if (starts(b, '8BPS')) size = [b.readUInt32BE(18), b.readUInt32BE(14)];
    else if (starts(b, '\x76\x2f\x31\x01')) size = exr(b);
    else if (starts(b, '#?')) { const m = /[-+]Y (\d+) [-+]X (\d+)/.exec(b.toString('latin1', 0, 8192)); size = m && [Number(m[2]), Number(m[1])]; }
    // (a TGA has no mark of its own: only its name says what it is)
    else if (extname(file).toLowerCase() === '.tga' && [1, 2, 3, 9, 10, 11].includes(b[2])) size = [b.readUInt16LE(12), b.readUInt16LE(14)];
    return size?.every((n) => n > 0) ? size : null;
  } catch { return null; }
}

/** The description in a glTF model (.gltf, or the first part of a .glb), or null. */
function gltf(file) {
  try {
    if (/\.gltf$/i.test(file)) return statSync(file).size > MOST_JSON ? null : JSON.parse(readFileSync(file, 'utf8'));
    const head = bytes(file, 20);
    if (!starts(head, 'glTF') || head.toString('latin1', 16, 20) !== 'JSON' || head.readUInt32LE(12) > MOST_JSON) return null;
    return JSON.parse(bytes(file, head.readUInt32LE(12), 20).toString('utf8'));
  } catch { return null; }
}

/** How many triangles a glTF model has, each of its meshes once, or null. */
export function triangles(file) {
  const g = GLTF.test(file) ? gltf(file) : null;
  if (!g) return null;
  try {
    return (g.meshes ?? []).flatMap((m) => m.primitives).reduce((n, p) => {
      const mode = p.mode ?? 4, points = g.accessors[p.indices ?? p.attributes.POSITION].count;
      return n + (mode === 4 ? Math.floor(points / 3) : mode === 5 || mode === 6 ? Math.max(0, points - 2) : 0);
    }, 0);
  } catch { return null; }
}

/** What the maker wrote inside a glTF model about whose it is ("copyright", and the "license" a site such as Sketchfab adds), or ''. */
export function insideOf(file) {
  const a = GLTF.test(file) ? gltf(file)?.asset : null;
  return [a?.copyright, ...['license', 'licence', 'author', 'source'].map((k) => a?.extras?.[k])].filter((t) => typeof t === 'string' && t.trim()).join('; ');
}

/** The most pixels the engine lets through for this picture (Unity's .meta, Godot's .import), or null when it doesn't say. */
function cappedAt(file) {
  const said = (path, re) => (existsSync(path) && statSync(path).size < 2_000_000 ? Array.from(readFileSync(path, 'utf8').matchAll(re), (m) => Number(m[1])) : []);
  const all = [...said(`${file}.meta`, /^\s*maxTextureSize: (\d+)/gm), ...said(`${file}.import`, /^process\/size_limit=([1-9]\d*)/gm)];
  return all.length ? Math.max(...all) : null;
}

const n = (x) => x.toLocaleString('en-US');
/**
 * What is far too big among these files: { big: [line], unmeasured: [path] }. `limits` is `assets` from the settings, `inLfs(path)` whether
 * Git LFS keeps it. A picture the engine makes smaller itself is not named for its pixels.
 */
export function tooBig(paths, { limits = {}, inLfs = () => false } = {}) {
  const most = { ...LIMITS, ...limits }, big = [], unmeasured = [];
  for (const f of paths.filter((p) => ASSET_FILE.test(p) && isOwn(p))) {
    let size;
    try { size = statSync(f).size; } catch { continue; }
    const say = (what) => big.push(`${f} ${what}`);
    if (most.megabytes && size > most.megabytes * MB && !inLfs(f)) say(`is ${n(Math.round(size / MB))} MB, more than ${most.megabytes} MB in one file${most.megabytes >= 100 ? ', and GitHub refuses that' : ''}: make it lighter, or let Git LFS keep it`);
    else if (most.sound && SOUND.test(f) && size > most.sound * MB) say(`is a sound of ${n(Math.round(size / MB))} MB without compression: save it as .ogg or .flac, or cut it into parts`);
    if (PICTURE.test(f)) {
      const at = pixels(f), sky = SKY.test(f), limit = sky ? most.sky : most.picture;
      if (!at) unmeasured.push(f);
      else if (limit && Math.max(...at) > limit && (cappedAt(f) ?? Infinity) > limit) say(`is ${n(at[0])} × ${n(at[1])} pixels, more than ${n(limit)} on a side: make it smaller, or set a largest size in the engine's import settings`);
    } else if (MODEL.test(f)) {
      const count = triangles(f);
      if (count === null) unmeasured.push(f);
      else if (most.triangles && count > most.triangles) say(`has ${n(count)} triangles, more than ${n(most.triangles)}: make a lighter one of it, for example in Blender with Decimate`);
    }
  }
  return { big, unmeasured };
}

/** The gate's step: what a change brings in that is far too big is named, and stops nothing. */
export const assetsStep = ({ limits, git, gitOk, base, advise }) => limits !== null && ['assets', () => {
  const changed = [...git('diff', '-z', '--name-only', base).split('\0'), ...git('ls-files', '-z', '--others', '--exclude-standard').split('\0')].filter((f) => f && existsSync(f));
  const { big, unmeasured } = tooBig(changed, { limits, inLfs: (f) => /: lfs$/.test((gitOk('check-attr', 'filter', '--', f) ?? '').trim()) });
  for (const line of big.slice(0, 5)) advise(`advice: assets: ${line}`);
  if (big.length > 5) advise(inMode`advice: assets: ${big.length - 5} more are far too big: npm run assets names them all`);
  return { ok: true, note: [big.length ? `${big.length} far too big` : '', unmeasured.length ? `${unmeasured.length} not measured` : ''].filter(Boolean).join('; ') };
}];
