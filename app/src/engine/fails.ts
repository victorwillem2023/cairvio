import { readChecks } from './report';
import { stepFor, type Command } from './steps';

/** What failed, and how often in the same way. */
export type Fails = Record<string, { what: string; times: number }>;

const TRIES = 3;
/** Numbers differ between two runs that fail the same way: times, ports, counts. */
const same = (output: string) => output.replace(/\d+(?:[.,:]\d+)*/g, '#').trim().slice(-800);
/** Counts how often the same thing fails the same way. */
export function counted(fails: Fails, { command, ran }: { command: Pick<Command, 'gate'> | null; ran: string }, output: string, failed: boolean): Fails {
  const next = { ...fails };
  const more = (key: string, what: string) => { next[key] = { what, times: (next[key]?.times ?? 0) + 1 }; };
  if (command?.gate) {
    for (const c of readChecks(output)) if (c.state === 'failed') more(`check ${c.name}`, c.label); else delete next[`check ${c.name}`];
    return next;
  }
  const own = `run ${ran}\n`;
  const key = own + same(output);
  for (const k of Object.keys(next)) if (k.startsWith(own) && k !== key) delete next[k];
  if (failed && output.trim()) more(key, stepFor('', 'Bash', { command: ran }).label); else delete next[key];
  return next;
}
/** The check or command that keeps failing the same way. */
export const stuckOn = (t: { fails: Fails }): string | undefined => Object.values(t.fails).find((f) => f.times >= TRIES)?.what;
