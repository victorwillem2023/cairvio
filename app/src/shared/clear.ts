import { plainWords } from './sounds-like';

const POLITE = '(?:(?:ok|okay|no|oh|wait|so|well|now|hey|actually|sorry|cairvio|please|just|can we|can you|can i|could we|could you|will you|would you|shall we|we should|lets|let us|let me|i want to|i would like to|id like to|we can) )*';
const TEXT = '(?:(?:all )?(?:of )?(?:the|my|this|that) (?:text|words|box|message|message box|whole thing|whole text)|the whole thing)', ALL = `(?:everything|all|it all|all of it|all of that|all of this|all that|all this|${TEXT})`, IT = '(?:it|that|this)';
const AWAY = '(?:delete|remove|erase|drop|take out|take away|throw away|throw out|get rid of|forget|ditch|discard|undo)';
/** Said of the text, wherever it is said. */
const WHAT = [
  `(?:clear|wipe|empty|reset|scrap|scratch|clean)(?: out| up| away)?(?: (?:${ALL}|${IT}))?(?: (?:out|away|clean))?`, `${AWAY} ${ALL}`, `(?:throw|take) ${ALL} (?:away|out)`,
  '(?:start|begin)(?: all)?(?: it| this)? (?:again|over|over again|anew|fresh|afresh|from scratch|from zero|from the (?:start|beginning|top))', '(?:start|begin|make) (?:with )?a (?:fresh|new|clean) (?:start|one|page|slate)', '(?:a )?(?:fresh|new|clean) (?:start|slate)', 'go back to the (?:start|beginning)',
].join('|');
/** Only while talking into a box: on a map “delete it” is about a thing there. */
const HERE = `${WHAT}|${AWAY} ${IT}|(?:throw|take) ${IT} (?:away|out)|(?:do|try)(?: it| that)?(?: all)? (?:again|over)`;
const whole = (what: string) => new RegExp(`^${POLITE}(?:${what})(?: (?:and|or|and then|then) ${POLITE}(?:${what}))*(?: (?:please|now|again|thanks|thank you|for me))*$`);
const ANYWHERE = whole(WHAT), IN_BOX = whole(HERE);
const said = (sentence: string) => plainWords(sentence).join(' ');
/** Whether a whole sentence asks to empty the text. `box`: it was said into that text. */
export const asksClear = (sentence: string, box = false) => (box ? IN_BOX : ANYWHERE).test(said(sentence));
const YES = /^(?:(?:oh|ok|okay|um|uh) )*(?:yes|yeah|yep|yup|sure|do it|go ahead|correct|ok|okay)(?: (?:yes|please|do it|clear it|clear everything|thats right|im sure|sure|go ahead|thanks))*$/, NO = /^(?:(?:oh|um|uh) )*(?:no|nope|dont|never mind|nevermind|cancel|keep it|leave it)(?: (?:no|dont|thanks|please|do it|dont do it|keep it|leave it|never mind))*$/;

export interface Cleared {
  /** What stands in the box now. */ text: string;
  /** Somebody asked to clear it and nobody answered yet. `rest`: what was said since, and stays after a yes. `nth`: which one it is. */ asks?: { nth: number; rest: string };
  /** After a yes: what was said before it. Then what stood in the box goes too. */ gone?: string;
}
/**
 * Reads a talk into a box for “clear everything” or “start again”. It only counts as a sentence of its own: “this button should clear everything” is what somebody wants to write.
 * Nothing goes before a yes, said right behind it or pressed. `pressed`: the answers that were pressed, by the number of the question.
 */
export function cleared(words: string, pressed: (boolean | undefined)[] = []): Cleared {
  let kept: string[] = [], gone: string[] | null = null, open: { nth: number; at: number } | null = null, nth = -1, just = false;
  const yes = () => { gone = [...(gone ?? []), ...kept.slice(0, open!.at)]; kept = kept.slice(open!.at); open = null; };
  for (const s of words.match(/(?:[^.!?…]|\.(?=\d))+[.!?…]*\s*/g) ?? []) {
    if (asksClear(s, true)) {
      // said twice it still is one question
      if (!(just && open)) nth++;
      open = { nth, at: kept.length }; just = true;
      if (pressed[nth] === true) yes(); else if (pressed[nth] === false) open = null;
      continue;
    }
    if (just && open && YES.test(said(s))) yes(); else if (just && open && NO.test(said(s))) open = null; else kept.push(s);
    just = false;
  }
  const now = open as { nth: number; at: number } | null, join = (x: string[]) => x.join('').trim();
  if (nth < 0) return { text: words };
  return { text: join(kept), ...(now ? { asks: { nth: now.nth, rest: join(kept.slice(now.at)) } } : {}), ...(gone ? { gone: join(gone) } : {}) };
}
/** Whether a whole talk only answers the question. */
export const answers = (words: string) => (YES.test(said(words)) ? true : NO.test(said(words)) ? false : null);
