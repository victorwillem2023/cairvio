import { careOf, type Button } from '../shared/pressing';
import { plainWords } from '../shared/sounds-like';
import type { Way } from '../shared/spoken';
import type { Setting } from '../shared/spoken-set';
import type { Done } from './hands';
import { ON_OFF } from './useSettings';

// What can be pressed is read from the window itself. Two marks in the page change how a voice may use what is inside:
// `data-by-hand`: it guards the work or gives something free, so only a hand presses it. `data-then`: what still has to happen before a change counts.

const PRESS = 'button, a[href], summary, [role="button"], [role="tab"], input[type="checkbox"], input[type="radio"], [aria-keyshortcuts]';
/** The voice's own buttons have their own words. */
const OWN = '.voice, .talkone, .voicesays, .trysay';
const ids = new WeakMap<Element, string>(), byId = new Map<string, WeakRef<HTMLElement>>();
let count = 0;
export function idOf(at: HTMLElement): string {
  let id = ids.get(at);
  if (!id) { id = `press ${++count}`; ids.set(at, id); byId.set(id, new WeakRef(at)); }
  return id;
}
export const inSight = (at: Element) => at.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !at.closest('[inert], [aria-hidden="true"]');
const flat = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
/** Its name without the line under it. */
function wordsIn(at: Element): string {
  const copy = at.cloneNode(true) as Element;
  for (const x of copy.querySelectorAll('small, svg, kbd, .after, .tag, .soft, .dim')) x.remove();
  return flat(copy.textContent) || flat(at.textContent);
}
export const nameOf = (at: HTMLElement) => flat(at.getAttribute('aria-label')) || flat(at.getAttribute('aria-labelledby')?.split(' ').map((x) => document.getElementById(x)?.textContent).join(' ')) || (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement ? flat(at.labels?.[0]?.textContent) : wordsIn(at)) || flat(at.title);
/** What it stands with, for when more than one has the same name. */
function besides(at: Element, name: string): string {
  for (let up = at.parentElement; up && up !== document.body; up = up.parentElement) {
    const head = [...up.querySelectorAll('h1, h2, h3, strong, .name')].find((h) => !at.contains(h) && !h.closest('button') && flat(h.textContent) && flat(h.textContent) !== name);
    if (head) return flat(head.textContent).slice(0, 48);
  }
  return '';
}
/** A window on top hides what is under it. */
const top = (): ParentNode => [...document.querySelectorAll('dialog:modal')].at(-1) ?? document;
export const seenIn = <T extends HTMLElement>(what: string) => [...top().querySelectorAll<T>(what)].filter((at) => !at.closest(OWN) && inSight(at));
const seen = () => seenIn(PRESS);
const shows = (at: HTMLElement) => at.matches('summary, [role="tab"], [aria-current], [aria-expanded], [aria-haspopup], [popovertarget]') || Boolean(at.closest('nav, header.top .switch'));
const isOff = (at: HTMLElement) => at.matches(':disabled, [aria-disabled="true"]');

/** Every button in sight, with the name somebody would say. */
/** What stands on the page to read, so a question about it can be answered. The talk itself isn't in it. */
export function textNow(): string {
  const page = document.querySelector<HTMLElement>('.pagehere');
  return (page?.innerText ?? '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 2400);
}
export function buttonsNow(): Button[] {
  const all = seen().flatMap((at) => { const name = nameOf(at); return plainWords(name).length ? [{ at, name }] : []; });
  return all.map(({ at, name }) => {
    const twice = all.some((x) => x.at !== at && x.name === name), by = twice ? besides(at, name) : '';
    // “Thinking of Claude: High” is also just “Thinking of Claude”
    const also = [...(by ? [`${name} ${by}`, `${name} of ${by}`] : []), ...(at.matches('[aria-haspopup]') && name.includes(': ') ? [name.split(': ')[0]!] : [])];
    return { id: idOf(at), name, care: careOf(name, { hand: at.closest('[data-by-hand]') !== null, shows: shows(at) }), ...(also.length ? { also } : {}), ...(by ? { show: `${name} · ${by}` } : {}), ...(isOff(at) ? { off: true as const } : {}), ...(keysOf(at).length ? { keys: keysOf(at) } : {}) };
  });
}
const ARROWS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' } as const, BACK = { left: 'right', right: 'left', up: 'down', down: 'up' } as const;
/** The arrow keys it says itself that it takes, in the page: `aria-keyshortcuts`. */
const keysOf = (at: HTMLElement) => (Object.keys(ARROWS) as Way[]).filter((w) => at.getAttribute('aria-keyshortcuts')?.split(' ').includes(ARROWS[w]));
/** Where it stands and what it says, to see whether a key did something. `data-at`: for what moves without changing place, such as a figure that turns. */
const stateOf = (at: HTMLElement) => { const r = at.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join() + (at.dataset.at ?? '') + (at.ariaLabel ?? '') + (at.ariaValueNow ?? ''); };
/** Moves something a few steps with the arrow keys, the way a hand on the keyboard does, and looks whether it moved. */
export async function nudge(id: string, name: string, way: Way, times = 1): Promise<Done> {
  const at = byId.get(id)?.deref();
  if (!at?.isConnected || !inSight(at) || nameOf(at) !== name) throw Error(`“${name}” isn’t there any more.`);
  if (at.closest('[data-by-hand]')) throw Error(`“${name}” is for your own hand.`);
  if (!keysOf(at).includes(way)) throw Error(keysOf(at).length ? `“${name}” only moves ${keysOf(at).join(' or ')}.` : `“${name}” can’t be moved with the keys.`);
  const n = Math.max(1, Math.min(60, Math.round(times) || 1)), was = stateOf(at);
  const keys = async (to: Way) => { const now = byId.get(id)?.deref(); if (!now?.isConnected) throw Error(`“${name}” isn’t there any more.`); now.focus(); for (let i = 0; i < n; i++) { now.dispatchEvent(new KeyboardEvent('keydown', { key: ARROWS[to], code: ARROWS[to], bubbles: true, cancelable: true })); await new Promise((d) => setTimeout(d, 45)); } };
  await keys(way);
  await new Promise((d) => setTimeout(d, 80));
  const now = byId.get(id)?.deref();
  if (now?.isConnected && stateOf(now) === was) throw Error(`“${name}” didn’t move. It may be at its end.`);
  return { say: `Moved “${name}” ${way}${n > 1 ? `, ${n} steps` : ''}`, undo: () => keys(BACK[way]) };
}
/** Presses it, when it still is the same one. */
export function press(id: string, name: string): Done {
  const at = byId.get(id)?.deref();
  if (!at?.isConnected || !inSight(at) || nameOf(at) !== name) throw Error(`“${name}” isn’t there any more.`);
  if (isOff(at)) throw Error(`“${name}” can’t be pressed now.`);
  if (at.closest('[data-by-hand]')) throw Error(`“${name}” is for your own hand.`);
  // a press on the button of a menu opens it only when it comes from the button itself
  at.click();
  return { say: `Pressed “${name}”` };
}

interface OnPage extends Setting { at: HTMLElement; read: () => string; put: (to: string) => void }
/** The switches and menus in sight, as settings: “set How it talks to you to every detail”. */
const picks = () => seenIn<HTMLSelectElement>('select').filter((at) => !at.disabled && nameOf(at)).map((at): OnPage => {
  const options = [...at.options].filter((o) => !o.disabled).map((o) => ({ id: o.value, name: flat(o.textContent) }));
  return { id: idOf(at), name: nameOf(at), options, now: at.value, at, read: () => at.value, put: (to) => { at.value = to; at.dispatchEvent(new Event('change', { bubbles: true })); }, ...(at.closest('[data-by-hand]') ? { byHand: options.map((x) => x.id) } : {}) };
});
function settingsHere(): OnPage[] {
  return [...picks(), ...seen().flatMap((at): OnPage[] => {
    const hand = at.closest('[data-by-hand]') !== null;
    if (isOff(at)) return [];
    if (at.matches('[role="switch"], input[type="checkbox"]')) {
      const read = () => ((at instanceof HTMLInputElement ? at.checked : at.ariaChecked === 'true') ? 'on' : 'off');
      return [{ id: idOf(at), name: nameOf(at), options: ON_OFF, now: read(), at, read, put: () => at.click(), ...(hand ? { byHand: ['on', 'off'] } : {}) }];
    }
    const list = at.matches('[aria-haspopup="menu"]') ? document.getElementById(at.getAttribute('popovertarget') ?? '') : null, rows = () => [...(list?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]:enabled') ?? [])];
    // a menu that does things is no setting: it opens, and what is in it can be pressed
    if (!list || !rows().length || list.querySelector('[role="menuitem"]')) return [];
    const row = (r: Element) => flat(r.querySelector('.name')?.firstChild?.textContent) || flat(r.textContent), read = () => { const on = rows().find((r) => r.ariaChecked === 'true'); return on ? row(on) : ''; };
    const options = rows().map((r) => ({ id: row(r), name: row(r) }));
    return [{ id: idOf(at), name: flat(list.ariaLabel), options, now: read(), at, read, put: (to) => rows().find((r) => row(r) === to)?.click(), ...(hand ? { byHand: options.map((o) => o.id) } : {}) }];
  })].filter((s) => plainWords(s.name).length);
}
/** `known`: those that work on every page. They go first, except the ones that are saved with more than one on a page that is open. */
export function settingsNow(known: Setting[]): Setting[] {
  const here = settingsHere(), named = (n: string) => here.some((h) => h.name === n), first = known.filter((k) => !(k.first && named(k.name)));
  return [...first, ...here.filter((s) => !first.some((k) => k.name === s.name)).map(({ at: _at, read: _read, put: _put, ...s }) => s)];
}
/** How long a switch may take to show what it became. */
const TURNS = 2500;
export async function setHere(id: string, to: string): Promise<Done | null> {
  const it = settingsHere().find((s) => s.id === id);
  if (!it) return null;
  if (it.byHand?.includes(to)) throw Error(`“${it.name}” is for your own hand.`);
  const name = (o: string) => it.options.find((x) => x.id === o)?.name ?? o, was = it.now, now = () => settingsHere().find((s) => s.id === id)?.read() ?? it.read();
  if (was === to) return { say: `${it.name}: ${name(to)} already` };
  const turn = async (o: string) => { it.put(o); for (const end = Date.now() + TURNS; Date.now() < end && now() !== o;) await new Promise((d) => setTimeout(d, 40)); return now() === o; };
  if (!await turn(to)) throw Error(`${it.name} is still ${name(now())}. It couldn’t be changed.`);
  const then = it.at.closest<HTMLElement>('[data-then]')?.dataset.then;
  return { say: then ? `${it.name}: ${name(to)} is chosen. ${then}` : `${it.name}: ${name(to)} now, it was ${name(was)}`, undo: async () => { if (!await turn(was)) throw Error(`${it.name} couldn’t be put back.`); } };
}
