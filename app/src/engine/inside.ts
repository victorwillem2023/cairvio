import type { Inside, InsideFact } from '../shared/types';

/**
 * What a running app tells Cairvio about itself, when it wants to. While it is being built, the app may put one thing on its window:
 *
 *   window.__cairvio = {
 *     state: () => ({ level: 3, player: { health: 80 }, paused: false }),
 *     actions: [
 *       { name: 'No internet', on: () => offline, run: () => setOffline(!offline) },   // a switch: it says whether it is on
 *       { name: 'Go to level 3', run: () => goTo(3) },                                 // a jump
 *     ],
 *   };
 *
 * All of it is data from the app. It is shown and handed to the agent as a file, and never counts as something the person said.
 * A window outside Cairvio can send the same later: whatever brings it in only has to end at `readInside`.
 */
export const HOOK = '__cairvio';
export const HOOK_WORDS = `So Cairvio can show it beside the app too, put this on the window: window.${HOOK} = { state, actions }. "state" is a function that gives a small plain object with that same state, quickly and without changing anything. "actions" is a list of { name, run } for the jumps, and of { name, on, run } for the switches, where "on" is a function that says whether it is on. The names are short everyday words, with the unit in them when a number has one, because I read them.`;

const MOST = { facts: 40, actions: 24, deep: 3, name: 40, text: 80 };

/**
 * Runs inside the page, where the app's own things are. Everything it uses must stand inside this function, because it travels as text.
 * It takes over only plain values and no more than fits a small panel, however much the app hands it.
 */
export function insidePage(hook: string, most: { facts: number; actions: number; deep: number }): unknown {
  const h = (window as unknown as Record<string, unknown>)[hook] as { state?: unknown; actions?: unknown } | undefined;
  if (!h || typeof h !== 'object') return null;
  let left = most.facts * 3;
  const plain = (v: unknown, deep: number): unknown => {
    if (v === null || v === undefined || typeof v === 'boolean') return v ?? null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : String(v);
    if (typeof v === 'string') return v.slice(0, 200);
    if (typeof v === 'bigint') return String(v).slice(0, 40);
    if (Array.isArray(v)) return { many: v.length };
    if (v instanceof Map || v instanceof Set) return { many: v.size };
    if (typeof v !== 'object' || deep <= 0) return null;
    const part: [string, unknown][] = [];
    for (const k in v) {
      if (left-- <= 0) break;
      try { part.push([k.slice(0, 80), plain((v as Record<string, unknown>)[k], deep - 1)]); } catch { part.push([k.slice(0, 80), null]); }
    }
    return { part };
  };
  let state: unknown = null, bad = '';
  try { state = plain(typeof h.state === 'function' ? (h.state as () => unknown)() : h.state, most.deep); } catch (e) { try { bad = String((e as Error)?.message ?? e).slice(0, 200); } catch { bad = '?'; } }
  const actions: unknown[] = [];
  try {
    const all = h.actions as { name?: unknown; on?: unknown; run?: unknown }[];
    for (let i = 0; Array.isArray(all) && i < Math.min(all.length, most.actions); i++) {
      try {
        const a = all[i]!;
        if (typeof a.run !== 'function') continue;
        let on: boolean | undefined;
        try { on = typeof a.on === 'function' ? Boolean((a.on as () => unknown)()) : typeof a.on === 'boolean' ? a.on : undefined; } catch { on = undefined; }
        actions.push({ nth: i, name: String(a.name).slice(0, 80), ...(on === undefined ? {} : { on }) });
      } catch { /* the next one may work */ }
    }
  } catch { /* no list */ }
  return { state, actions, ...(bad ? { bad } : {}) };
}

/** Runs inside the page: presses one of the app's own switches or jumps, when it is still the one the person saw. Says what went wrong. */
export async function pressPage(hook: string, nth: number, name: string): Promise<string | null> {
  try {
    const a = (window as unknown as Record<string, { actions?: { name?: unknown; run?: () => unknown }[] } | undefined>)[hook]?.actions?.[nth];
    if (!a || typeof a.run !== 'function' || String(a.name).slice(0, 80) !== name) return 'gone';
    // some wait for a whole level to load, and the panel doesn't wait with them
    await Promise.race([a.run(), new Promise((r) => setTimeout(r, 1000))]);
    return null;
  } catch (e) { return String((e as Error)?.message ?? e).slice(0, 200); }
}
export const lookInside = () => `(${insidePage.toString()})(${JSON.stringify(HOOK)}, ${JSON.stringify(MOST)})`;
export const pressInside = (nth: number, name: string) => `(${pressPage.toString()})(${JSON.stringify(HOOK)}, ${Number(nth)}, ${JSON.stringify(String(name))})`;

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v ? v as Record<string, unknown> : {});
/** One line, without marks that could make it look like something else. */
const line = (v: unknown, most: number) => { const s = String(v).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim(); return s.length > most ? `${s.slice(0, most - 1)}…` : s; };
/** "routesFound" reads as "Routes found". */
const spoken = (name: string) => { const s = line(name.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/[_-]+/g, ' '), MOST.name).toLowerCase(); return `${s.slice(0, 1).toUpperCase()}${s.slice(1)}`; };

const SECRET = /pass(?:word|wd|code|phrase)|secret|token|api ?key|private ?key|credential|cookie|auth(?!or)|jwt|\bpin\b|e ?mail|phone|iban|card ?number|\bkey\b|address|contact|birth|surname|last ?name/i;
const LOOKS_SECRET = /\w+:\/\/[^\s/@]+@[^\s]*|[\w.+-]+@[\w-]+\.\w+|\beyJ[\w-]{8,}|\b(?:sk|pk|ghp|gho|xox[a-z]|AKIA)[-_\w]{12,}|\b[A-Za-z\d_-]{32,}\b|(?:\+|\b00)\d[\d ().-]{7,}\d|\b(?:\d[ -]?){12,18}\d\b/g;
const HIDDEN = 'hidden';
const looksSecret = (s: string) => s.search(LOOKS_SECRET) >= 0;
/** Words from the app, without what looks like a key or like somebody's own. */
const safe = (s: string) => s.replace(LOOKS_SECRET, HIDDEN);

/** What the page gave, made safe to show and to hand over. Null when it isn't what an app should offer. */
export function readInside(from: unknown): Inside | null {
  if (typeof from !== 'object' || !from) return null;
  const said = obj(from);
  const state: InsideFact[] = [];
  const add = (name: string, v: unknown, under: string, secret: boolean) => {
    if (state.length >= MOST.facts) return;
    const inner = obj(v);
    const own = looksSecret(name) ? 'Hidden' : spoken(name), hide = secret || SECRET.test(own);
    if (Array.isArray(inner.part)) { for (const p of inner.part) if (Array.isArray(p)) add(String(p[0]), p[1], under ? `${under}, ${own.toLowerCase()}` : own, hide); return; }
    const at = { name: own, ...(under ? { under: line(under, MOST.name) } : {}) };
    if (hide) state.push({ ...at, kind: 'text', value: HIDDEN });
    else if (typeof inner.many === 'number') state.push({ ...at, kind: 'many', value: inner.many });
    else if (typeof v === 'number') state.push({ ...at, kind: 'number', value: Math.round(v * 100) / 100 });
    else if (typeof v === 'boolean') state.push({ ...at, kind: 'yes', value: v });
    else state.push({ ...at, kind: 'text', value: typeof v === 'string' ? (looksSecret(v) ? HIDDEN : line(v, MOST.text)) : 'nothing' });
  };
  const top = obj(said.state).part;
  for (const p of Array.isArray(top) ? top : []) if (Array.isArray(p)) add(String(p[0]), p[1], '', false);
  const actions = (Array.isArray(said.actions) ? said.actions : []).slice(0, MOST.actions).flatMap((a) => {
    const { nth, name, on } = obj(a);
    return typeof nth === 'number' && Number.isInteger(nth) && typeof name === 'string' && line(name, MOST.name) ? [{ nth, id: name, name: line(safe(name), MOST.name), ...(typeof on === 'boolean' ? { on } : {}) }] : [];
  });
  return { state, actions, ...(typeof said.bad === 'string' ? { bad: line(safe(said.bad), 160) } : {}) };
}

/** For the file the agent reads: what the app said about itself, and that it was the app that said it. */
export const insideNote = (i: Inside | null) => (i && (i.state.length || i.actions.length) ? {
  whatTheAppSaysAboutItself: Object.fromEntries(i.state.map((f) => [f.under ? `${f.under}: ${f.name}` : f.name, f.kind === 'many' ? `${f.value} in the list` : f.value])),
  switchedOn: i.actions.filter((a) => a.on).map((a) => a.name),
} : {});
