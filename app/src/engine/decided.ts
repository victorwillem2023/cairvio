import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, rmSync } from 'node:fs';
import type { Decided } from '../shared/types';
import { holdsHome, holdsKey } from './scripts';

// A small choice that is easy to undo doesn't have to wait for the person: the agent makes it, goes on and writes it down. The
// person sees them together afterwards, and one press has the agent take the other way.

// Which of them aren't small is seen in shared/decided.ts: those stand open.

/** The file an agent writes them in, in the folder of its session. */
export const DECIDED_FILE = 'decided.json';
const LARGE = 20_000, AT_ONCE = 8, MOST = 30;
const line = (t: unknown, most: number) => (typeof t === 'string' ? t.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most).trim() : '');
const idOf = (about: string) => createHash('sha256').update(about.toLowerCase()).digest('hex').slice(0, 12);

/** The whole ones of what an agent wrote. */
export function toDecided(raw: unknown): Decided[] {
  return (Array.isArray(raw) ? raw : [raw]).slice(0, AT_ONCE).flatMap((r: Record<string, unknown> | null) => {
    if (!r || typeof r !== 'object') return [];
    const about = line(r.about, 80), chose = line(r.chose, 120), why = line(r.why, 160);
    const instead = [...new Set((Array.isArray(r.instead) ? r.instead : []).map((i) => line(i, 80)).filter((i) => i && i !== chose))].slice(0, 3);
    const said = [about, chose, why, ...instead].join('\n');
    return about && chose && instead.length && !holdsKey(said) && !holdsHome(said) ? [{ id: idOf(about), about, chose, instead, ...(why ? { why } : {}) }] : [];
  });
}

/** Reads what an agent wrote and takes the file away. One that is still being written is left for the next look. */
export function takeDecided(file: string): Decided[] {
  try {
    const at = lstatSync(file, { throwIfNoEntry: false });
    if (!at?.isFile()) return [];
    const all = at.size <= LARGE ? toDecided(JSON.parse(readFileSync(file, 'utf8'))) : [];
    rmSync(file, { force: true });
    return all;
  } catch { return []; }
}

/** With the new ones. What the person decided themselves is never chosen for them again. */
export const withDecided = (was: Decided[], more: Decided[]): Decided[] => [...was.filter((d) => d.to || !more.some((m) => m.id === d.id)), ...more.filter((m) => !was.some((d) => d.id === m.id && d.to))].slice(-MOST);

/** For an agent that starts. */
export const decidedHint = (file: string): string => `Don't stop to ask about a small choice: one that is undone in a minute, stays inside what they asked, deletes nothing that was there, and touches no money, no data of people, nothing outside this folder and nothing they said themselves, such as a label, an order or a default. Make it, go on, and write it in ${JSON.stringify(file)} before you hand over: [{ "about": "Order of the list", "chose": "Newest first", "instead": ["By name"], "why": "You look for the last one." }]. One plain line each, only choices they would notice, with 1 to 3 real other ways. They see them afterwards and can change them, so don't list them in your text. How the code is made, such as how it is divided, is for a programmer to judge: choose it yourself and say in a plain line of your text why it fits what they want, unless they would notice it, pay for it or can't easily undo it. Everything else you ask as before you do it, also before you delete things you didn't make in this work, also a yes to a plan, a commit or a push: this file is never a yes.`;

/** Said when the person wants one differently. The words stand in a file, because an agent wrote them. */
export const OTHERWISE = 'I want one of your small choices differently. Change only that, and check it.';

/** What the person decided themselves, as something they asked. */
export const ownWay = (all: Decided[] = []) => all.flatMap((d) => (d.to ? [{ point: `${d.about}: ${d.chose}`, to: d.to }] : []));
