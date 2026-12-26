import { cleared } from './clear';
import { plainWords } from './sounds-like';

/** What somebody says while their words go into the prompt. All of it is text, except these few sentences. */
export type ForPrompt = { is: 'order'; do: 'send' | 'undo' | 'off' } | { is: 'board' } | { is: 'text'; text: string; /** It took the place of all that stood there. */ clears?: true } | { is: 'clear?'; before: string; rest: string };
const LEAD = '^(?:(?:ok|okay|now|please|and|then|yes|cairvio) )*', TAIL = '(?: (?:please|now|then))*$', whole = (what: string) => new RegExp(`${LEAD}(?:${what})${TAIL}`);
const SEND = whole('send|send (?:it|that|this|the prompt|my prompt|the message)(?: off)?'), UNDO = whole('undo|undo (?:that|it)|take that back|scratch that'), OFF = whole('stop listening|microphone off');
const BOARD = whole('(?:go |switch )?back to the (?:board|map)|(?:to|for|on) the (?:board|map)|(?:thats|that is) (?:it|all|my prompt)(?: for (?:the|my) prompt)?|(?:close|leave|park) (?:the|my) prompt');
/** The other way: from now on the words are for the prompt. */
const PROMPT = whole('(?:go to |open |switch to |write |start |to |for )(?:the |my |a )?(?:new )?prompt');
export const wantsPrompt = (text: string) => PROMPT.test(plainWords(text).join(' '));
export function forPrompt(text: string): ForPrompt {
  const t = plainWords(text).join(' ');
  if (SEND.test(t)) return { is: 'order', do: 'send' };
  if (UNDO.test(t)) return { is: 'order', do: 'undo' };
  if (OFF.test(t)) return { is: 'order', do: 'off' };
  if (BOARD.test(t)) return { is: 'board' };
  const c = cleared(text);
  if (c.gone !== undefined) return { is: 'text', text: c.text, clears: true };
  return c.asks ? { is: 'clear?', before: c.text, rest: c.asks.rest } : { is: 'text', text };
}
