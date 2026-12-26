#!/usr/bin/env node
// The recorded instruments that `tune.mjs` plays with. They are fetched once, for all projects on this computer.
//   node instruments.mjs        says whether they are here, and which instruments there are
//   node instruments.mjs get    fetches them (76 MB)
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { zstdDecompress } from 'node:zlib';

// MuseScore General HQ: MIT, with parts that are CC0 or public domain. LICENSES.txt has the whole text, for a game that is sold too.
const NAME = 'MuseScore_General_Full.sf3', SIZE = 85967135, HASH = 'fd4c6eac0f4e3fb352c373eb2ee2d1413cdbdd278c48a8159136992d8355c4cf';
const PACKAGE = 'musescore-general-soundfont_0.2.1-1build1_all.deb', PACKED = 75544004;
const FROM = [`https://archive.ubuntu.com/ubuntu/pool/universe/m/musescore-general-soundfont/${PACKAGE}`, `https://launchpad.net/ubuntu/+archive/primary/+files/${PACKAGE}`];

const folder = () => join(resolve(process.env.CAIRVIO_HOME || join(homedir(), '.cairvio')), 'instruments');
export const instrumentsFile = () => join(folder(), NAME);
export const instrumentsThere = () => statSync(instrumentsFile(), { throwIfNoEntry: false })?.size === SIZE;
export function readInstruments() {
  if (!instrumentsThere()) throw Error('The recorded instruments aren’t on this computer yet. Fetch them once: node instruments.mjs get');
  const b = readFileSync(instrumentsFile());
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

/** Every instrument there is, also before they are fetched. */
export const instrumentList = async () => (await import('./band.mjs')).instruments;

/** Takes a file out of an archive of `ar`, which is what a package of Debian is. */
function partOf(ar, name) {
  for (let at = 8; at + 60 <= ar.length;) {
    const size = Number(ar.toString('latin1', at + 48, at + 58));
    if (!Number.isInteger(size) || size < 0) break;
    if (ar.toString('latin1', at, at + 16).trim().replace(/\/$/, '') === name) return ar.subarray(at + 60, at + 60 + size);
    at += 60 + size + size % 2;
  }
  throw Error(`There is no ${name} in it.`);
}
/** Takes a file out of a tar, by the end of its path. */
function fileIn(tar, end) {
  for (let at = 0; at + 512 <= tar.length;) {
    const name = tar.toString('utf8', at, at + 100).replace(/\0.*$/s, ''), size = parseInt(tar.toString('latin1', at + 124, at + 136), 8) || 0;
    if (name.endsWith(end)) return tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  throw Error(`There is no ${end} in it.`);
}
export async function unpack(deb) {
  const file = fileIn(await promisify(zstdDecompress)(partOf(deb, 'data.tar.zst')), `/${NAME}`);
  if (createHash('sha256').update(file).digest('hex') !== HASH) throw Error('It isn’t the file it should be.');
  return file;
}
async function fetched(url, tell) {
  const stop = new AbortController();
  let late = setTimeout(() => stop.abort(), 30_000);
  try {
    const answer = await fetch(url, { signal: stop.signal });
    if (!answer.ok || !answer.body) throw Error(`The answer was ${answer.status}.`);
    const parts = [];
    let got = 0;
    for await (const part of answer.body) {
      // it only stops when nothing comes anymore, not because a line is slow
      clearTimeout(late); late = setTimeout(() => stop.abort(), 30_000);
      parts.push(part); got += part.length;
      if (got > PACKED) throw Error('It is larger than it should be.');
      tell(got / PACKED);
    }
    return Buffer.concat(parts);
  } finally { clearTimeout(late); }
}
/** `tell` hears how far it is, from 0 to 1. */
export async function getInstruments(tell = () => {}, from = FROM) {
  if (instrumentsThere()) return;
  const whys = [];
  for (const url of from) {
    try {
      const file = await unpack(await fetched(url, tell)), next = join(folder(), `${randomUUID()}.next`);
      mkdirSync(folder(), { recursive: true });
      try {
        writeFileSync(next, file);
        copyFileSync(join(dirname(fileURLToPath(import.meta.url)), 'LICENSES.txt'), join(folder(), 'LICENSES.txt'));
        renameSync(next, instrumentsFile());
      } finally { rmSync(next, { force: true }); }
      return;
    } catch (e) { whys.push(`${new URL(url).host}: ${e.name === 'AbortError' ? 'Nothing came for half a minute.' : e.cause?.message ?? e.message}`); }
  }
  throw Error(`The recorded instruments couldn’t be fetched. ${whys.join(' ')}`);
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    if (process.argv[2] === 'get') {
      let said = -1;
      await getInstruments((far) => { const now = Math.floor(far * 10) * 10; if (now > said) { said = now; console.log(`${now}%`); } });
    }
        console.log(instrumentsThere() ? `The recorded instruments are here: ${instrumentsFile()}` : 'The recorded instruments aren’t on this computer yet. Fetch them once (76 MB): node instruments.mjs get');
    for (const i of await instrumentList()) console.log(`${i.id.padEnd(18)} ${i.title}${i.family === 'drums' ? '' : `, keys ${i.low} to ${i.high}`}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
