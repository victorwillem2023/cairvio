import { useEffect, useRef, useState } from 'react';
import type { Named } from '../shared/sounds-like';
import type { Do, Scene } from '../shared/spoken';
import { isNothing, lastOf, next, type Asks, type Next } from '../shared/talking';
import type { Project } from '../shared/types';
import { handsNow, type Done } from './hands';
import { said } from './Notes';
import { MENUS, type Where } from './Sidebar';

const { cairvio } = window;
const ALSO: Partial<Record<Where, string[]>> = { project: ['map', 'the project'], board: ['the board', 'my cards', 'cards', 'whats next'], storm: ['ideas board', 'brainstorm'], ideas: ['how it works'] };
/** The box on the page that words go in. */
function theBox() {
  const at = document.activeElement, box = at instanceof HTMLTextAreaElement ? at : document.querySelector<HTMLTextAreaElement>('.composer textarea');
  if (!box) throw Error('There is no box to type in on this page.');
  const put = (v: string) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, v); box.dispatchEvent(new Event('input', { bubbles: true })); };
  return { was: box.value, put };
}
/** As if it was typed there. */
function type(text: string): Done {
  const { was, put } = theBox();
  put([was.trimEnd(), text].filter(Boolean).join(' '));
  return { say: 'Typed it. You send it', undo: () => put(was) };
}
const EMPTY = 'The message box is empty already.';
function clear(): Done {
  const { was, put } = theBox();
  if (!was.trim()) throw Error(EMPTY);
  put('');
  return { say: 'Cleared the message box', undo: () => put(was) };
}
function send(): Done {
  const button = document.querySelector<HTMLButtonElement>('.composer button[aria-label="Send"]');
  if (!button || button.disabled) throw Error('There is nothing to send here.');
  button.click();
  return { say: 'Sent' };
}
const WHAT: Partial<Record<Do['do'], string>> = { ring: 'Circling', keep: 'Keeping', think: 'Thinking along', sign: 'Drawing signs', draw: 'Drawing', tie: 'Connecting', note: 'Notes', part: 'Making a part', call: 'Calling an agent', idea: 'Ideas', move: 'Moving', zoom: 'Zooming', drop: 'Deleting' };

/** A press on Clear asks first, like the words do. */
export const CLEAR: Next = { then: 'ask', asks: { ask: 'sure', all: [{ do: 'clear' }], hard: false } };
/** What Cairvio asks before it does this. */
export const asksSure = (all: Do[], name: (id: string) => string) => all.map((d) => (d.do === 'drop' ? `Delete ${name(d.on)}?` : d.do === 'send' ? 'Send what stands in the box?' : d.do === 'clear' ? 'Clear the text in the message box?' : d.do === 'card' ? `Make this card? “${d.text}”` : '')).filter(Boolean).join(' ');

export interface Shown { heard: string; says?: string; tone?: 'no' | 'busy'; undo?: true; /** Words went into the box, so they can be cleared. */ typed?: true; asks?: Asks; free?: true }
export interface Orders { project: Project; places: Where[]; onPlace: (to: Where) => void; /** Stops listening. */ off: () => void }
/** What was heard becomes what is done: one order after the other, each with its way back. */
export function useOrders({ project, places, onPlace, off }: Orders) {
  const [shown, setShown] = useState<Shown | null>(null), [helps, setHelps] = useState(false);
  const waits = useRef<Asks | null>(null), last = useRef<string[]>([]), back = useRef<Done[]>([]), queue = useRef(Promise.resolve());
  const names: Named[] = places.flatMap((id) => { const m = MENUS.find((x) => x[0] === id); return m ? [{ id, name: m[2], ...(ALSO[id] ? { also: ALSO[id] } : {}) }] : []; });
  const scene = (): Scene => { const h = handsNow(); return { things: h?.things ?? [], places: names, roles: h?.roles ?? [], ...(h?.kinds ? { kinds: h.kinds } : {}), picked: h?.picked ?? [], last: last.current.filter((id) => h?.things.some((t) => t.id === id)) }; };
  const nameOf = (id: string) => `“${handsNow()?.things.find((t) => t.id === id)?.name ?? names.find((n) => n.id === id)?.name ?? id}”`;

  const one = async (d: Do): Promise<Done | null> => {
    if (d.do === 'undo') { const done = back.current.pop(); if (!done) throw Error('There is nothing to take back.'); await done.undo!(); return { say: 'Took it back' }; }
    if (d.do === 'off') { off(); return null; }
    if (d.do === 'help') { setHelps(true); return null; }
    if (d.do === 'yes' || d.do === 'no') return null;
    if (d.do === 'go') { onPlace(d.to as Where); return { say: `This is ${nameOf(d.to)}` }; }
    if (d.do === 'type') return type(d.text);
    if (d.do === 'clear') return clear();
    if (d.do === 'send') return send();
    if (d.do === 'card') { const l = await cairvio.addCard(project.path, { title: d.text, kind: 'feature' }); if (!l.ok) throw Error('The card couldn’t be made.'); return { say: 'The card is on your board' }; }
    const can = handsNow()?.can[d.do] as ((d: Do) => Promise<Done> | Done) | undefined;
    if (!can) throw Error(`${WHAT[d.do] ?? 'That'} doesn’t work on this page yet.`);
    return can(d);
  };
  const go = async (n: Next, heard: string): Promise<void> => {
    // no question about a box that is empty
    if (n.then === 'ask' && n.asks.ask === 'sure' && n.asks.all[0]?.do === 'clear' && !document.querySelector<HTMLTextAreaElement>('.composer textarea')?.value.trim()) { waits.current = null; return setShown({ heard, says: EMPTY, tone: 'no' }); }
    waits.current = n.then === 'ask' ? n.asks : null;
    if (n.then === 'ask') return setShown({ heard, asks: n.asks });
    if (n.then === 'let go') return setShown({ heard, says: 'Never mind then' });
    if (n.then === 'none') return setShown({ heard, says: `I see nothing here called “${n.name}”.`, tone: 'no' });
    if (n.then === 'unknown') return setShown({ heard, free: true });
    const says: string[] = [];
    let undo = false;
    setShown({ heard, tone: 'busy' });
    try {
      for (const d of n.all) { const done = await one(d); if (!done) continue; says.push(done.say); if (done.undo) { undo = true; back.current = [...back.current, done].slice(-30); } }
      last.current = lastOf(n.all, last.current);
      setShown(says.length ? { heard, says: `${says.join('. ')}.`, ...(undo ? { undo: true as const } : {}), ...(n.all.at(-1)?.do === 'type' ? { typed: true as const } : {}) } : null);
    } catch (e) { setShown({ heard, says: [...says, said(e)].join('. '), tone: 'no', ...(undo ? { undo: true as const } : {}) }); }
  };
  /** One after the other, so the second sentence finds what the first one made. */
  const hear = (text: string) => { if (isNothing(text)) return; queue.current = queue.current.then(() => go(next(text, scene(), waits.current), text)); };
  // another project has other things to take back
  useEffect(() => { back.current = []; last.current = []; waits.current = null; setShown(null); }, [project.path]);
  // what was done stays a while, a question stays until it is answered
  useEffect(() => { if (!shown || shown.asks || shown.tone === 'busy') return; const t = setTimeout(() => setShown(null), 9000); return () => clearTimeout(t); }, [shown]);

  const onPage = () => [...(handsNow()?.things ?? []), ...(handsNow()?.roles ?? []), ...names].map((n) => n.name);
  return { shown, setShown, helps, setHelps, go, hear, scene, nameOf, onPage };
}
