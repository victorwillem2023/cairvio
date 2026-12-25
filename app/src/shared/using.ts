import { keyOf } from './keys';

// What an agent does in the app, in words for the person and for the agent. The window reads this too, so nothing here leans on a package.

export type UseDo = 'press' | 'fill' | 'key' | 'scroll' | 'drag' | 'wait' | 'back';
/** One thing to do. A place is counted from 0 to 1 over the picture, from the left and from the top. */
export interface UseStep { do: UseDo; on?: string | undefined; at?: number[] | undefined; to?: number[] | undefined; text?: string | undefined; by?: number | undefined; ms?: number | undefined; right?: boolean | undefined; /** The field turned out to be one for a secret. */ secret?: boolean | undefined }
/** `sends`: the app asked for something at that step that could save or send, and that was held back. */
export interface UsedStep { say: string; shot?: string; sends?: true; failed?: true; /** The screen looked exactly the same afterwards. */ same?: true }
/** What stays of one look or try, for the talk. `can`: whether the person can have it done in their own app too. */
export interface Used { kind: 'look' | 'use'; page: string; steps: UsedStep[]; shot?: string; held: string[]; errors: number; near: Near; can: boolean }
/** How much the copy looked like the person's screen when it began. `new`: it began at the start of a page, on purpose or because nothing was open. */
export type Near = 'same' | 'differs' | 'new';

const WAITED = 'Waited a moment';
/** What was held back at a step, as the person reads it. While it only waits, that came from the app itself and not from the step. */
export const heldSays = (s: UsedStep): string => (!s.sends ? '' : s.say === WAITED ? 'your app wanted to save or send something by itself, and a copy doesn’t do that' : 'held back: this could save or send');

const cut = (s: string, most = 50) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > most ? `${t.slice(0, most - 1)}…` : t; };
const part = (s: UseStep) => (s.on ? `“${cut(s.on)}”` : s.at ? 'a spot in the picture' : 'the page');
/** A field for a secret, by its name: what is typed there is kept nowhere. */
export const isSecret = (s: UseStep) => s.do === 'fill' && (s.secret === true || /pass ?(?:word|code|phrase)|wachtwoord|\bpin\b|secret|card number|kaartnummer|\bcvc\b|\biban\b|one.?time|\bcode\b/i.test(s.on ?? ''));
/** A step as the person reads it. */
export function useSays(s: UseStep): string {
  switch (s.do) {
    case 'press': return `Pressed ${part(s)}`;
    case 'fill': return isSecret(s) ? `Typed something secret in ${part(s)}` : `Typed “${cut(s.text ?? '', 40)}” in ${part(s)}`;
    case 'key': return `Pressed the key ${keyOf(s.on ?? '')?.name ?? cut(s.on ?? '', 20)}`;
    case 'scroll': return s.on ? `Scrolled to ${part(s)}` : `Scrolled ${(s.by ?? 0) < 0 ? 'up' : 'down'}`;
    case 'drag': return s.right ? 'Dragged with the right button' : 'Dragged';
    case 'wait': return WAITED;
    case 'back': return 'Went back a page';
  }
}

const place = (p: number[] | undefined) => p !== undefined && p.length === 2 && p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1);
/** Why this step can't be done as it is asked, for the agent. Null when it can. */
export function useFault(s: UseStep): string | null {
  if (s.at && !place(s.at)) return '"at" is two numbers from 0 to 1: how far from the left and from the top of the picture.';
  if (s.to && !place(s.to)) return '"to" is two numbers from 0 to 1.';
  switch (s.do) {
    case 'press': return s.on || s.at ? null : '"press" needs "on" (the words on it) or "at".';
    case 'fill': return (s.on || s.at) && s.text !== undefined ? null : '"fill" needs "text", and "on" (the name of the field) or "at".';
    case 'key': return s.on && keyOf(s.on) ? null : `"key" needs "on": a key such as ArrowLeft, Space, Enter, Escape or W.`;
    case 'scroll': return s.on || s.by ? null : '"scroll" needs "by" (pixels, down is more than 0) or "on" (words to scroll to).';
    case 'drag': return s.at && s.to ? null : '"drag" needs "at" and "to".';
    default: return null;
  }
}

/** The first line of every answer of these tools. By it the talk finds the pictures again, also after closing. */
export const markUsed = (id: string) => `[seen ${id}]`;
export const usedIn = (output: string | undefined): string | null => /^\[seen ([0-9a-f]{8})\]/.exec(output ?? '')?.[1] ?? null;

/** Each agent writes the name of a tool in its own way. Null for a tool that isn't one of these. */
export const appTool = (name: string): 'look' | 'use' | null => (/^(?:mcp__)?cairvio(?:__|[_/.:])(look|use)$/.exec(name)?.[1] as 'look' | 'use' | undefined) ?? null;
