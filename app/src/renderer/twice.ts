/** Within this time and this close by, a second press belongs to the first one: a double click. */
const TWICE = 400, NEAR = 6;
interface Press { on: unknown; at: number; x: number; y: number }

/** Whether this press is the second half of a double click that lands on something else, because the first half put another button there. */
export const strays = (last: Press | null, now: Press) => Boolean(last?.on && now.on && last.on !== now.on && now.at - last.at < TWICE && Math.abs(now.x - last.x) <= NEAR && Math.abs(now.y - last.y) <= NEAR);

/** Many people double click everything. The second press would answer a question that just came, or open the tab that took the place of the button. */
export function keepOffStrays(page: Window) {
  let last: Press | null = null;
  page.addEventListener('click', (e) => {
    // a key press on a button is a click without a count
    if (!e.detail) return;
    // a press beside a window that lies on top closes it, so that counts as something to press too
    const near = (e.target as Element).closest('button, a, summary, label, input, [role="option"], dialog, [role="dialog"]');
    // the browser presses the box itself right after the words beside it, so those two are one thing
    const now = { on: near instanceof HTMLLabelElement ? near.control ?? near : near, at: e.timeStamp, x: e.clientX, y: e.clientY };
    if (strays(last, now)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    last = now;
  }, true);
}

const REMOTE = /^Error invoking remote method '[^']*': (?:\w*Error: )?/;
/** What the person reads when a button didn't work and nothing on the page says so. Null for what no button asked. */
export function silent(reason: unknown): string | null {
  const text = reason instanceof Error ? reason.message : String(reason);
  if (!REMOTE.test(text)) return null;
  const why = text.replace(REMOTE, '');
  // what a program says to its makers helps nobody here
  return why.length > 240 || /\b(?:E[A-Z]{4,}|undefined|null|not a function|object)\b/.test(why) ? 'That didn’t work. Try it again.' : why;
}
