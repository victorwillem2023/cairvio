import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Item, Made } from '../shared/types';
import { applyLine, empty, type Line, type Running } from './timeline';

const markOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
/** The mark of a picture, by its id in the timeline, so its bytes are read only once. */
const marks = new WeakMap<Map<string, string>, Map<string, string>>();
const ARTIFACT = /(?:\[([^\]\n]+)\]\()?(https:\/\/claude\.ai\/(?:code\/)?(?:public\/)?artifacts?\/[\w-]+)/g;

/** What came out of a session and is worth finding again: its pictures, the plans you approved, and the pages it made on claude.ai. */
export function madeOf(items: Item[], album: Map<string, string>): Made[] {
  const seen = marks.get(album) ?? new Map<string, string>();
  marks.set(album, seen);
  const found = new Map<string, Made>();
  for (const it of items) {
    if (it.kind === 'pictures') {
      for (const p of it.pictures) {
        const mark = seen.get(p.id) ?? markOf(album.get(p.id) ?? '');
        seen.set(p.id, mark);
        found.set(`picture ${mark}`, { id: `picture ${mark}`, kind: 'picture', name: p.name });
      }
    } else if (it.kind === 'plan' && it.state === 'approved') {
      const id = `plan ${markOf(it.text)}`;
      const first = it.text.split('\n').map((l) => l.replace(/[#*_`>]/g, '').trim()).find(Boolean) ?? 'Plan';
      found.set(id, { id, kind: 'plan', name: first.split(/(?<=[.!?])\s/)[0]!.slice(0, 90) });
    } else if (it.kind === 'say') {
      for (const [, label, url] of it.text.matchAll(ARTIFACT)) found.set(`link ${url}`, { id: `link ${url}`, kind: 'link', name: label && !label.startsWith('http') ? label : found.get(`link ${url}`)?.name ?? 'A page on claude.ai', url: url! });
    }
  }
  return [...found.values()];
}

/** What was known stays, also when the timeline lets go of its oldest part. */
export const together = (known: Made[] | undefined, now: Made[]): Made[] => {
  const all = new Map((known ?? []).map((m) => [m.id, m]));
  for (const m of now) all.set(m.id, m);
  return [...all.values()];
};

/**
 * A copy of each picture and plan. The agent's own saved session drops the oldest part from what it gives back once it got long,
 * and the pictures with it.
 */
export class Shelf {
  constructor(private readonly folder: string) {}
  private at(session: string, id: string) {
    if (!/^[\w-]+$/.test(session) || !/^(?:picture|plan) \w+$/.test(id)) return null;
    return join(this.folder, session, id.replace(' ', '-'));
  }
  keep(session: string, id: string, src: string) {
    const file = this.at(session, id);
    if (!file || !src || existsSync(file)) return;
    // without room on the disk the work itself goes on
    try { mkdirSync(join(this.folder, session), { recursive: true }); writeFileSync(file, src); } catch { /* it is still in the saved session */ }
  }
  async get(session: string, id: string): Promise<string> {
    const file = this.at(session, id);
    return file ? readFile(file, 'utf8').catch(() => '') : '';
  }
}

/** One thing itself, read back from the saved session: a picture as a data address, a plan as text. Empty when it is gone. */
export function reopen(lines: Line[], id: string): string {
  let t = empty();
  const running: Running = new Map();
  for (const l of lines) t = applyLine(t, l, running);
  return find(t.items, t.album, id);
}

export function find(items: Item[], album: Map<string, string>, id: string): string {
  const [kind, mark] = id.split(' ');
  if (kind === 'picture') return [...album.values()].find((src) => markOf(src) === mark) ?? '';
  return items.flatMap((it) => (it.kind === 'plan' && markOf(it.text) === mark ? [it.text] : []))[0] ?? '';
}
