import { plainWords } from '../shared/sounds-like';
import type { Scene } from '../shared/spoken';

/** How long something new may take to stand on the page, before the next step can be about it. */
export const THERE = 1500;
/** Another page stands there once nothing changes in it for a moment. */
export const settled = () => new Promise<void>((done) => {
  let still: ReturnType<typeof setTimeout>;
  const over = () => { clearTimeout(still); clearTimeout(most); watch.disconnect(); done(); }, wait = () => { clearTimeout(still); still = setTimeout(over, 220); };
  const watch = new MutationObserver(wait), most = setTimeout(over, THERE);
  watch.observe(document.querySelector('.place') ?? document.body, { childList: true, subtree: true });
  wait();
});
/** What is called by its name, letter by letter: that is what it is about, whatever they want with it. */
export const namedIn = (text: string, s: Scene) => { const all = ` ${plainWords(text).join(' ')} `; return s.things.filter((t) => { const name = plainWords(t.name).join(' '); return name.length > 2 && all.includes(` ${name} `); }).map((t) => t.id); };
