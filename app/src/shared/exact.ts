import { plainWords } from './sounds-like';
import type { Do } from './spoken';
import type { Asks } from './talking';

// The few words that work without a model: they have to work at once, and also when Claude can't be reached.

const WORDS: [RegExp, Do][] = [
  [/^(?:stop|stop listening|stop talking|stop it)$/, { do: 'off' }],
  [/^(?:undo|undo it|undo that|undo this|take it back|take that back)$/, { do: 'undo' }],
  [/^(?:send|send it|send that|send this)$/, { do: 'send' }],
];
const YES = /^(?:(?:yes|yeah|yep|yup|sure|ok|okay|do it|go ahead)(?: |$))+/, NO = /^(?:no|nope|never mind|nevermind|cancel|not now|leave it|keep it|keep them|dont)(?: (?:no|thanks|thank you|please))?$/;
/** A yes that also says to what: a cough is never that. */
const SURE = /^(?:(?:delete|remove|send|throw|press|run|do|clear|make)(?: |$)(?:(?:it|that|this|them|these|those|all|all of them|all of it|one|away|everything|please)(?: |$))*)?$/;
export type Exact = { is: 'do'; d: Do } | { is: 'yes'; /** With what it is about. */ sure: boolean } | { is: 'no' };
/** `waits`: what Cairvio asked. Without a question a yes means nothing here. */
export function exactly(text: string, waits: Asks | null): Exact | null {
  const t = plainWords(text).join(' ').replace(/^(?:(?:um|uh|please|now|cairvio) )+/, '').replace(/(?: (?:please|now))+$/, '');
  if (waits && NO.test(t)) return { is: 'no' };
  const yes = waits?.ask === 'sure' ? YES.exec(t)?.[0] : undefined;
  if (yes !== undefined) { const about = t.slice(yes.length).trim(); if (SURE.test(about)) return { is: 'yes', sure: about !== '' }; }
  const word = WORDS.find(([is]) => is.test(t));
  return word ? { is: 'do', d: word[1] } : null;
}
