/** Whether Claude knows the person on this computer. */
export interface AccountNow {
  /** Nobody is signed in. Null: Cairvio doesn't know yet, or couldn't find out. */
  out: boolean | null;
  /** Claude refused some work because of it, so it is more than a thing to do some day. */
  refused: boolean;
  /** The page to sign in on is open in their browser. */
  busy: boolean;
}

/** What stands wherever Claude refused work because it doesn't know who asks. It has to be right for who never signed in too. */
export const SIGN_IN = 'Claude needs you to sign in first.';
export const HOW_TO_SIGN_IN = 'You sign in on Claude’s own page, in your browser. Cairvio never sees your password.';
/** What older versions said, and what can still stand in a project from then. */
const BEFORE = 'Claude doesn’t know you anymore.';
export const isSignIn = (why: string | undefined | null) => !!why && [SIGN_IN, HOW_TO_SIGN_IN, BEFORE].some((t) => why.includes(t));
export const needsYou = (now: AccountNow | null) => Boolean(now && (now.out || now.refused));

const ASKS = /^(?:(?:hey|hi|hello|ok|and|but|so)[, ]+)?(?:how|where|why|who|when|what|which|is|are|do|does|did|will|can i|could i|may i|should i|must i|shall i)\b/i;
/** A wish that only sounds like a question, such as “What about a darker look?” or “Is it possible to make it blue?”. */
const WISH = /^(?:\w+[, ]+)?(?:what|how) about\b|\bwhat if\b|\bpossible\b/i;
/** Whether they ask something, instead of saying what they want. It misses some, and those are taken as a wish, as everything was before. */
export const asksSomething = (text: string) => { const t = text.trim(); return t.length < 400 && ASKS.test(t) && !WISH.test(t) && (t.endsWith('?') || asksToSignIn(t)); };
/** “How can I sign in?”. Words about a screen to sign in on, in their own app, are a wish. */
export const asksToSignIn = (text: string) => /^\W*(?:how|where|can|do|must|should|why)\b.{0,24}\b(?:i|me|my)\b.{0,24}\b(?:sign(?:ed)?|log(?:ged)?)[ -]?(?:in|on)\b/i.test(text) && !/\b(?:app|screen|page|users?|people|customers?)\b/i.test(text);
