import { setTo, theBox } from './callin';
import type { Done } from './hands';

// The box of the prompt, as if somebody types in it.

function box() {
  const at = theBox();
  if (!at) throw Error('There is no message box on this page.');
  const put = (v: string) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(at, v); at.dispatchEvent(new Event('input', { bubbles: true })); };
  return { at, was: at.value, put };
}
/** As if it was typed there. */
export function type(text: string): Done {
  const { was, put } = box();
  put([was.trimEnd(), text].filter(Boolean).join(' '));
  return { say: 'Added to your prompt. It waits until you send it', undo: () => put(was) };
}
export const EMPTY = 'Your prompt is empty already.';
export function clear(): Done {
  const { was, put } = box();
  if (!was.trim()) throw Error(EMPTY);
  put('');
  return { say: 'Cleared your prompt', undo: () => put(was) };
}
export async function send(): Promise<Done> {
  // words that were just put there have to stand there first
  await new Promise((d) => setTimeout(d, 30));
  const button = theBox()?.closest('.composer')?.querySelector<HTMLButtonElement>('button[aria-label="Send"]');
  if (!button || button.disabled) throw Error('There is nothing to send here.');
  button.click(); setTo('board');
  return { say: 'Sent' };
}
