import { lstatSync, readFileSync, rmSync } from 'node:fs';
import { BECOMES, becomesOf, type BecomesNow } from '../shared/becomes';
import { words } from './reader';
import { holdsHome, holdsKey } from './scripts';

// What new words turn into: a part of the app, a card, a script, a skill or a plugin. The agent reads them anyway, so it says which in
// a small file of its own session, and nothing reads along while the person types.

export const BECOMES_FILE = 'becomes.json';
const LARGE = 4_000;

export const becomesHint = (file: string): string => `The person says what they want, not what it has to become. When their first words ask you to make something, choose that before you begin and write it to ${JSON.stringify(file)}, once: { "kind": "app", "why": "Only this app needs it." }
- "app": a part of this app, and the usual one. "card": something for later. "script": a job to run again in this project. "skill": how you should do some kind of work, also in other projects. "plugin": something you can’t do yet and would need in more than one project.
- "why": one short plain sentence to them.
- Then make it as that: a card with the idea skill, a skill or a plugin with the plugin skill. For a question, a repair or a small change to what is there, write nothing.
- They see it above your work and can change it, so don’t bring it up.`;

/** What the agent wrote, or null when it isn't a choice. */
export function toBecomes(raw: unknown): BecomesNow | null {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}, b = becomesOf(r.kind);
  if (!b) return null;
  const why = words(typeof r.why === 'string' ? r.why.replace(/\s+/g, ' ') : '', 140);
  return { kind: b.kind, by: 'agent', ...(why && !holdsKey(why) && !holdsHome(why) ? { why } : {}) };
}
/** Takes it out of the folder of the session, so it is read once. A file that is written this moment is left for the next look. */
export function takeBecomes(file: string): BecomesNow | null {
  try {
    const at = lstatSync(file, { throwIfNoEntry: false });
    if (!at?.isFile()) return null;
    const got = at.size <= LARGE ? (JSON.parse(readFileSync(file, 'utf8')) as unknown) : null;
    rmSync(file, { force: true });
    return toBecomes(got);
  } catch { return null; }
}
export const isBecomes = (v: unknown): v is BecomesNow => { const b = v as BecomesNow | null; return Boolean(b && BECOMES.some((x) => x.kind === b.kind) && (b.by === 'agent' || b.by === 'you') && (b.why === undefined || typeof b.why === 'string')); };
