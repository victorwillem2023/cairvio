import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Item } from '../shared/types';
import { opens } from './ports';
import { startsQuietly } from './seen';
import { doesToApp } from './steps';
import { wayOf, type Way } from './workshop';

/** The agent's own ways to end a program it started. */
const ENDS = /^(?:TaskStop|KillShell|KillBash)$/;
/** Whether the agent closed the app itself since the person last said something, and didn't start it again. Words that came in while it worked don't count. */
export function closedBy(items: Item[]): { how: 'ended' | 'stopped'; /** The step that did it. */ step: string; /** That step has ended. */ over: boolean } | null {
  const said = items.findLastIndex((it) => it.kind === 'you' && !it.heard);
  const did = items.slice(said + 1).flatMap((it) => (it.kind === 'work' ? it.steps : [])).filter((s) => s.state !== 'failed')
    .flatMap((s) => { const how = s.kind === 'run' && s.detail ? doesToApp(s.detail) : ENDS.test(s.label) ? 'stopped' as const : null; return how ? [{ how, step: s.id, over: s.state !== 'busy' }] : []; }).at(-1);
  return did && did.how !== 'started' ? { ...did, how: did.how } : null;
}

/** So long an app can take to close after it was told to. */
const CLOSES = 3000;
/** Which step can have closed the app. One that ended a while ago while the app still answered closed something else, or the app came back from it. */
export class Closer {
  private spent = '';
  private seen = { step: '', at: 0 };
  /** The app answers. */
  up(by: ReturnType<typeof closedBy>, now: number, back = false) {
    if (!by || by.step === this.spent) return;
    // while it finishes work the app can start anew, because main comes into its folder first
    if (!by.over) return;
    if (back) { this.spent = by.step; return; }
    if (this.seen.step !== by.step) this.seen = { step: by.step, at: now };
    else if (now - this.seen.at >= CLOSES) this.spent = by.step;
  }
  /** The app is gone. A step that isn't over while the agent stands still only waits for a yes, so it did nothing yet. */
  gone(by: ReturnType<typeof closedBy>, working: boolean) { return by && by.step !== this.spent && (by.over || working) ? by.how : null; }
}

/** How the app stands that doesn't answer. `down`: for so long; `meant`: it was closed on purpose; `watched`: what watches it still runs; `starting`: the window is starting the copy of this talk. */
interface Down { down: number; meant: boolean; watched: boolean; committed: boolean; working: boolean; starting: boolean }
/**
 * Whether it can still come back without a press. An agent at work starts it again, also when it waits for an answer on the way, and the window
 * starts the copy of one talk. What watches an app can be building it anew, and that takes longer.
 */
export const comesBack = ({ down, meant, watched, committed, working, starting }: Down): boolean => (meant ? down < 1200 : down < (watched ? 20_000 : 8000) || (!committed && (working || starting)));

/** How the finished app starts, in the project's own folder: as while it is made, or with its plain start. A program with a window of its own is not for here. */
export function mainWay(project: string): Way | null {
  const read = (file: string) => { try { return JSON.parse(readFileSync(join(project, file), 'utf8')) as { scripts?: { start?: unknown }; session?: { mainPort?: unknown } }; } catch { return null; } };
  const plain = { command: 'npm run start' };
  const way = wayOf(project) ?? (typeof read('package.json')?.scripts?.start === 'string' && startsQuietly(project, plain) ? plain : null);
  // Cairvio gives the finished app an address of its own, and that is the one the agent names
  const own = read('cairvio.json'), port = own && (own.session?.mainPort ?? 8787);
  return way && typeof port === 'number' && opens(port) ? { ...way, port } : way;
}

/** For the agent: nobody has to open a terminal for the app. */
export const startHint = (project: string) => (mainWay(project) ? 'The person sees the app in this window. When they press its address in your message, it opens beside the chat, and Cairvio starts it if it isn’t running, also the finished one in the project’s own folder. So give the address, and never ask them to open a terminal or type a command to start or see the app.' : '');
