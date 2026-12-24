import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, open, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

type Kinds = Record<string, { most: number; starts?: string[]; at?: number }>;
/** What a phone may send. Everything else is refused, whatever it calls itself: `starts` is how such a file begins, `at` that byte. */
const KINDS: Kinds = {
  jpg: { most: 30, starts: ['\xff\xd8\xff'] }, png: { most: 30, starts: ['\x89PNG'] }, webp: { most: 30, starts: ['WEBP'], at: 8 },
  pdf: { most: 60, starts: ['%PDF-'] },
  // rooms and houses that another app made: a room scanned in 3D, or a drawing of the architect
  glb: { most: 300, starts: ['glTF'] }, usdz: { most: 300, starts: ['PK\x03\x04'] }, ply: { most: 300, starts: ['ply'] }, ifc: { most: 300, starts: ['ISO-10303-21'] }, dwg: { most: 100, starts: ['AC10'] },
  obj: { most: 300 }, stl: { most: 300 }, dxf: { most: 100 }, gltf: { most: 100 },
};
/** What the person can add on this computer besides those: words, tables, moving pictures, film and sound. */
const MORE: Kinds = {
  gif: { most: 30, starts: ['GIF8'] }, svg: { most: 10 },
  txt: { most: 10 }, md: { most: 10 }, csv: { most: 30 }, json: { most: 30 }, log: { most: 30 }, html: { most: 10 },
  docx: { most: 60, starts: ['PK\x03\x04'] }, xlsx: { most: 60, starts: ['PK\x03\x04'] }, pptx: { most: 100, starts: ['PK\x03\x04'] },
  mp4: { most: 300, starts: ['ftyp'], at: 4 }, mov: { most: 300, starts: ['ftyp', 'wide', 'moov', 'mdat', 'free', 'skip'], at: 4 }, webm: { most: 300, starts: ['\x1a\x45\xdf\xa3'] },
  mp3: { most: 100 }, wav: { most: 100, starts: ['RIFF'] },
};
export const PICTURES = ['jpg', 'png', 'webp'];
/** For the button on the phone. */
export const ACCEPTS = ['image/*', ...Object.keys(KINDS).map((k) => `.${k}`)].join(',');

/** What goes as it is; a photo is drawn again first. */
export const AS_IS = new RegExp(`\\.(?:${Object.keys(KINDS).filter((k) => !PICTURES.includes(k)).join('|')})$`, 'i');

/** Why a file isn't taken, in words for on the phone. */
export class Refused extends Error {}

export interface Kept { id: string; label: string; ext: string; files: string[] }

/** The kind of a file, by its name. */
export const kindOf = (name: string) => { const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ''; return ext === 'jpeg' ? 'jpg' : ext; };
/** The name as the person knows it, without what could look like something else. */
export const nameOf = (name: string) => name.replace(/[^\p{L}\p{N} ._()-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * Keeps what a phone sent. The file gets a name of ours: its path is in the message to the agent, and only the person's own words may
 * count there. What the phone called it stands in a file beside it. `here`: the person added it on this computer.
 */
export async function keepScan(from: Readable, folder: string, name: string, label: string, here = false): Promise<Kept> {
  const kinds = here ? { ...KINDS, ...MORE } : KINDS, ext = kindOf(name), kind = Object.hasOwn(kinds, ext) ? kinds[ext] : undefined;
  if (!kind) throw new Refused(here && /^hei[cf]$/.test(ext) ? 'Cairvio can’t read a HEIC photo. Save it as JPG first, or send it with your phone.'
      : `Cairvio can’t use this kind of file. Photos, PDFs, drawings (DXF, DWG, IFC)${here ? ', 3D files (GLB, USDZ, OBJ, STL, PLY), text, tables, film and sound' : ' and 3D scans (GLB, USDZ, OBJ, STL, PLY)'} work.`);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const id = randomUUID(), file = join(folder, `${here ? 'file' : 'scan'}-${id.slice(0, 8)}.${ext}`), note = file.replace(/\.\w+$/, here ? '.name.json' : '.json');
  let size = 0;
  try {
    await pipeline(from, async function* (parts: AsyncIterable<Buffer>) {
      for await (const part of parts) {
        size += part.length;
        if (size > kind.most * 1024 * 1024) throw new Refused(`This file is too big. ${ext.toUpperCase()} files can be ${kind.most} MB.`);
        yield part;
      }
    }, createWriteStream(file, { flags: 'wx', mode: 0o600 }));
    if (!size) throw new Refused('This file is empty.');
    const at = await open(file), head = Buffer.alloc(32);
    try { await at.read(head, 0, 32, 0); } finally { await at.close(); }
    if (kind.starts && !kind.starts.some((s) => head.subarray(kind.at ?? 0).toString('latin1').startsWith(s))) throw new Refused(`This isn’t a real ${ext.toUpperCase()} file.`);
    if (!here && PICTURES.includes(ext)) return { id, label, ext, files: [file] };
    await writeFile(note, JSON.stringify({ file: basename(file), [here ? 'nameOnTheComputer' : 'nameOnThePhone']: nameOf(name), bytes: size }, null, 2), { mode: 0o600 });
  } catch (e) { for (const f of [file, note]) await rm(f, { force: true }).catch(() => undefined); throw e; }
  return { id, label: nameOf(name) || label, ext, files: [note, file] };
}
