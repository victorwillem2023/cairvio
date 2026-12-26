import { useEffect, useRef, useState } from 'react';
import { answers } from '../shared/clear';
import { forPrompt, wantsPrompt } from '../shared/prompting';
import { plainWords, type Named } from '../shared/sounds-like';
import { firstStep, type Do, type Scene } from '../shared/spoken';
import { bareStep, leans, missedSays, type Missed } from '../shared/spoken-steps';
import { isNothing, lastOf, next, pick, type Asks, type Next } from '../shared/talking';
import type { Setting } from '../shared/spoken-set';
import type { Project } from '../shared/types';
import { setTo, theBox, toNow } from './callin';
import { handsNow, type Done } from './hands';
import { said } from './Notes';
import { buttonsNow, press, setHere, settingsNow } from './on-screen';
import { MENUS, type Where } from './Sidebar';
import type { useSettings } from './useSettings';

const { cairvio } = window;
const ALSO: Partial<Record<Where, string[]>> = { project: ['map', 'the project'], board: ['the board', 'my cards', 'cards', 'whats next'], storm: ['ideas board', 'brainstorm'], ideas: ['how it works'] };
function box() {
  const at = theBox();
  if (!at) throw Error('There is no message box on this page.');
  const put = (v: string) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(at, v); at.dispatchEvent(new Event('input', { bubbles: true })); };
  return { at, was: at.value, put };
}
/** As if it was typed there. */
function type(text: string): Done {
  const { was, put } = box();
  put([was.trimEnd(), text].filter(Boolean).join(' '));
  return { say: 'Added to your prompt. It waits until you send it', undo: () => put(was) };
}
const EMPTY = 'Your prompt is empty already.';
function clear(): Done {
  const { was, put } = box();
  if (!was.trim()) throw Error(EMPTY);
  put('');
  return { say: 'Cleared your prompt', undo: () => put(was) };
}
async function send(): Promise<Done> {
  // words that were just put there have to stand there first
  await new Promise((d) => setTimeout(d, 30));
  const button = theBox()?.closest('.composer')?.querySelector<HTMLButtonElement>('button[aria-label="Send"]');
  if (!button || button.disabled) throw Error('There is nothing to send here.');
  button.click(); setTo('board');
  return { say: 'Sent' };
}
const WHAT: Partial<Record<Do['do'], string>> = { ring: 'Circling', keep: 'Keeping', think: 'Thinking along', sign: 'Drawing signs', draw: 'Drawing', tie: 'Connecting', note: 'Notes', part: 'Making a part', call: 'Calling an agent', idea: 'Ideas', move: 'Moving', zoom: 'Zooming', drop: 'Deleting' };

/** A press on Clear asks first, like the words do. */
export const CLEAR: Next = { then: 'ask', asks: { ask: 'sure', all: [{ do: 'clear' }], hard: false } };
const setSure = (d: Extract<Do, { do: 'set' }>, sets: Setting[]) => { const s = sets.find((x) => x.id === d.what); return s?.first ? `Set “${s.name}” to “${s.options.find((o) => o.id === d.to)?.name ?? d.to}”? ${s.first}` : ''; };
/** What Cairvio asks before it does this. */
export const asksSure = (all: Do[], name: (id: string) => string, sets: Setting[] = []) => all.map((d) => (d.do === 'drop' ? `Delete ${name(d.on)}?` : d.do === 'set' ? setSure(d, sets) : d.do === 'press' ? `Press ${name(d.on)}?` : d.do === 'send' ? 'Send your prompt?' : d.do === 'clear' ? 'Clear your prompt?' : d.do === 'card' ? `Make this card? “${d.text}”` : d.do === 'part' ? `Make a new part called “${d.text}”?` : d.do === 'idea' ? `Keep “${d.text}” as an idea?` : '')).filter(Boolean).join(' ');

export interface Choice { id: string; label: string; main?: true; to: Next }
export interface Shown { heard: string; says?: string; tone?: 'no' | 'busy'; undo?: true; /** Words went into the prompt, so they can be cleared. */ typed?: true; asks?: Asks; /** The nearest thing that can be done. */ instead?: string }
/** Somewhere to go that is no page of this project: a session, another project, a page of the settings. */
export interface GoesTo extends Named { go: () => void }
export interface Orders { project: Project; places: Where[]; onPlace: (to: Where) => void; goes: GoesTo[]; settings: ReturnType<typeof useSettings>; /** Stops listening. */ off: () => void }
/** How long something new may take to stand on the page, before the next step can be about it. */
const THERE = 1500;
/** What was heard becomes what is done: one order after the other, each with its way back. */
export function useOrders({ project, places, onPlace, goes, settings: { all: settings, set: setIt }, off }: Orders) {
  const [shown, setShown] = useState<Shown | null>(null), [helps, setHelps] = useState(false);
  const waits = useRef<Asks | null>(null), last = useRef<string[]>([]), before = useRef<Do | undefined>(undefined), madeBy = useRef<Do | undefined>(undefined), back = useRef<Done[]>([]), queue = useRef(Promise.resolve());
  const pages: Named[] = places.flatMap((id) => { const m = MENUS.find((x) => x[0] === id); return m ? [{ id, name: m[2], ...(ALSO[id] ? { also: ALSO[id] } : {}) }] : []; }), names = [...pages, ...goes.filter((g) => !pages.some((x) => x.name === g.name && g.id.startsWith('settings ')))];
  const scene = (): Scene => { const h = handsNow(); return { things: h?.things ?? [], places: names, settings: settingsNow(settings), buttons: buttonsNow(), roles: h?.roles ?? [], ...(h?.kinds ? { kinds: h.kinds } : {}), picked: h?.picked ?? [], last: last.current.filter((id) => h?.things.some((t) => t.id === id)), ...(before.current ? { before: before.current } : {}), ...(madeBy.current ? { made: madeBy.current } : {}) }; };
  const nameOf = (id: string) => { const t = handsNow()?.things.find((x) => x.id === id); return t?.sort === 'mark' ? t.show ?? t.name : `“${t?.name ?? names.find((n) => n.id === id)?.name ?? buttonsNow().find((b) => b.id === id)?.name ?? id}”`; };

  const one = async (d: Do): Promise<Done | null> => {
    if (d.do === 'undo') { const done = back.current.pop(); if (!done) throw Error('There is nothing to take back.'); await done.undo!(); return { say: 'Took it back' }; }
    if (d.do === 'off') { off(); return null; }
    if (d.do === 'help') { setHelps(true); return null; }
    if (d.do === 'yes' || d.do === 'no') return null;
    if (d.do === 'go') { const to = goes.find((g) => g.id === d.to); if (to) to.go(); else onPlace(d.to as Where); return { say: `This is ${nameOf(d.to)}` }; }
    if (d.do === 'set') return await setHere(d.what, d.to) ?? setIt(d.what, d.to);
    if (d.do === 'press') { const b = buttonsNow().find((x) => x.id === d.on); if (!b) throw Error('That button isn’t there any more.'); return press(b.id, b.name); }
    if (d.do === 'type') return type(d.text);
    if (d.do === 'clear') return clear();
    if (d.do === 'send') return send();
    if (d.do === 'card') { const l = await cairvio.addCard(project.path, { title: d.text, kind: 'feature' }); if (!l.ok) throw Error('The card couldn’t be made.'); return { say: 'The card is on your board' }; }
    const all = handsNow()?.can, can = all?.[d.do] as ((d: Do) => Promise<Done> | Done) | undefined;
    if (can) return can(d);
    // where nothing opens, it is shown
    if (d.do === 'open' && all?.pick) return all.pick({ do: 'pick', on: [d.on] });
    throw Error(`${WHAT[d.do] ?? 'That'} doesn’t work on this page yet.`);
  };
  /** What the next step can be about has to stand there first. */
  const there = async (id: string) => { for (const end = Date.now() + THERE; Date.now() < end && !handsNow()?.things.some((t) => t.id === id);) await new Promise((d) => setTimeout(d, 40)); };

  /** Does all of it in order. What was done is said, and what wasn’t is said too. One Undo takes all of it back. */
  const go = async (first: Next, heard: string): Promise<void> => {
    const says: string[] = [], undos: Done[] = [], missed: Missed[] = [];
    let n = first, typed = false, lost = false;
    const show = (more: Omit<Shown, 'heard'>) => {
      const undo = undos.length > 0, all = [...new Set([...says, ...missedSays(missed), ...(more.says ? [more.says] : [])])];
      if (undo) back.current = [...back.current, { say: '', undo: async () => { for (const u of undos.toReversed()) await u.undo!(); } }].slice(-30);
      const text = all.map((s) => (/[.!?”…]$/.test(s) && !s.endsWith('”') ? s : `${s}.`)).join(' ');
      setShown(all.length || more.asks ? { heard, ...(missed.length ? { tone: 'no' as const } : {}), ...more, ...(all.length ? { says: text } : {}), ...(undo ? { undo: true as const } : {}), ...(typed ? { typed: true as const } : {}) } : null);
    };
    for (;;) {
      waits.current = null;
      // no question about a prompt that is empty
      if (n.then === 'ask' && n.asks.ask === 'sure' && n.asks.all[0]?.do === 'clear' && !theBox()?.value.trim()) return show({ says: EMPTY, tone: 'no' });
      if (n.then === 'ask') { waits.current = n.asks; return show({ asks: n.asks }); }
      if (n.then === 'none') return show({ says: `I see nothing here called “${n.name}”`, tone: 'no' });
      if (n.then === 'cannot') return show({ says: n.why, tone: 'no', ...(n.instead ? { instead: n.instead } : {}) });
      if (n.then === 'unknown') return show({ says: 'I didn’t catch that', tone: 'no' });
      let rest = n.rest;
      if (n.then === 'missed') { missed.push({ step: n.step, ...(n.why ? { why: n.why } : {}) }); lost = true; }
      else if (n.then === 'let go') { if (!rest) return show({ says: 'Never mind then' }); }
      else {
        setShown({ heard, tone: 'busy' });
        for (const d of n.all) {
          try {
            const done = await one(d);
            if (!done) continue;
            says.push(done.say);
            if (done.undo) undos.push(done);
            if (done.made) await there(done.made);
            last.current = done.made ? [done.made] : lastOf([d], last.current);
            if (!['undo', 'type', 'send', 'clear', 'go', 'set', 'press'].includes(d.do)) before.current = d;
            if (['draw', 'part', 'idea'].includes(d.do)) madeBy.current = d;
            typed = d.do === 'type'; lost = false;
          } catch (e) { missed.push({ step: '', why: said(e) }); lost = true; if (d.do === 'undo') return show({}); }
        }
      }
      // what is about a step that wasn’t done can’t be done either
      while (lost && rest) { const one = firstStep(rest); if (!leans(one.step)) break; missed.push({ step: one.step, leans: true }); rest = one.rest; }
      if (!rest) return show({});
      n = next(rest, scene(), null);
    }
  };
  /** Said while the words go into the prompt. */
  const intoPrompt = async (text: string) => {
    const w = waits.current, yes = w?.ask === 'sure' ? answers(text) : null;
    if (w && yes !== null) return go(yes ? { then: 'do', all: w.ask === 'sure' ? w.all : [] } : { then: 'let go' }, text);
    const p = forPrompt(text), add = (words: string): Do[] => (words.trim() ? [{ do: 'type', text: words.trim() }] : []);
    if (p.is === 'board') { setTo('board'); setShown({ heard: text, says: 'Your prompt waits. What you say is for the board again.' }); return; }
    if (p.is === 'order') return go(p.do === 'send' ? { then: 'ask', asks: { ask: 'sure', all: [{ do: 'send' }], hard: false } } : { then: 'do', all: [{ do: p.do }] }, text);
    if (p.is === 'text') return go({ then: 'do', all: [...(p.clears && theBox()?.value.trim() ? [{ do: 'clear' as const }] : []), ...add(p.text)] }, text);
    if (p.before) await go({ then: 'do', all: add(p.before) }, text);
    return go({ then: 'ask', asks: { ask: 'sure', all: [{ do: 'clear' }, ...add(p.rest)], hard: false } }, text);
  };
  const read = async (text: string) => {
    if (toNow() === 'prompt') { if (theBox()) return intoPrompt(text); setTo('board'); }
    if (theBox() && wantsPrompt(text)) { setTo('prompt'); setShown({ heard: text, says: 'What you say now is for your prompt. Say “back to the board” to stop.' }); return; }
    return go(next(text, scene(), waits.current), text);
  };
  /** One after the other, so the second sentence finds what the first one made. */
  const hear = (text: string) => { if (isNothing(text)) return; queue.current = queue.current.then(() => read(text)).catch((e) => setShown({ heard: text, says: said(e), tone: 'no' })); };

  /** What can be pressed under an answer, in the window and on the phone alike. */
  const choices = ({ heard, asks, undo, typed, instead }: Shown): Choice[] => {
    const order = (id: string, label: string, ...all: Do[]): Choice => ({ id, label, to: { then: 'do', all, ...(asks?.rest ? { rest: asks.rest } : {}) } }), no = (label: string): Choice => ({ id: 'no', label, to: { then: 'let go', ...(asks?.rest ? { rest: asks.rest } : {}) } });
    const after = undo ? [order('undo', 'Undo', { do: 'undo' })] : [];
    if (asks?.ask === 'which') return [...asks.of.map((n) => ({ id: `pick ${n.id}`, label: n.show ?? n.name, to: pick(n.id, scene(), asks) })), ...(asks.none && theBox() ? [order('type', 'Add it to my prompt', { do: 'type', text: heard })] : []), no('None')];
    if (asks?.ask === 'sure') return [{ ...order('yes', 'Yes', ...asks.all), main: true }, ...(asks.all[0]?.do === 'part' && !asks.all[1] && handsNow()?.can.draw ? [order('draw', 'Draw it instead', { do: 'draw', text: asks.all[0].text })] : []), no('No')];
    if (asks?.ask === 'free') {
      const can = handsNow()?.can, { about, text } = asks;
      return [...(theBox() ? [{ ...order('type', 'Add it to my prompt', { do: 'type', text }), main: true as const }] : []), ...(about && can?.ring ? [order('ring', `Circle ${nameOf(about)}`, { do: 'ring', on: [about] })] : []), ...(about && can?.note ? [order('note', `Put it on ${nameOf(about)} as a note`, { do: 'note', on: about, text })] : []), ...(can?.idea ? [order('idea', 'Keep it as an idea', { do: 'idea', text })] : []), no('Never mind')];
    }
    if (asks) return [no('Never mind')];
    return [...after, ...(typed ? [{ id: 'clear', label: 'Clear all', to: CLEAR }] : []), ...(instead ? [{ id: 'instead', label: `Try “${instead}”`, to: next(instead, scene(), null) }] : [])];
  };
  /** The words of the question that is open. */
  const question = ({ asks, heard }: Shown): string => (!asks ? '' : asks.ask === 'which' ? (asks.none ? `I see nothing called “${asks.name}”. Did you mean one of these?` : asks.unsure ? 'Did you mean this?' : 'Which one?') : asks.ask === 'sure' ? (asks.say ? `Did you mean “${asks.say}”?` : '') || asksSure(asks.all, nameOf, scene().settings) : asks.ask === 'more' ? asks.say : `${plainWords(asks.text).join() === plainWords(heard).join() ? 'I don’t know what to do with that' : `I don’t know what to do with “${bareStep(asks.text)}”`}.${theBox() ? ' Is it for your prompt?' : ''}`);

  // another project has other things to take back
  useEffect(() => { back.current = []; last.current = []; before.current = madeBy.current = undefined; waits.current = null; setShown(null); }, [project.path]);
  // what was done stays a while, a question stays until it is answered
  useEffect(() => { if (!shown || shown.asks || shown.tone === 'busy') return; const t = setTimeout(() => setShown(null), 9000); return () => clearTimeout(t); }, [shown]);

  const onPage = () => [...(handsNow()?.things ?? []), ...(handsNow()?.roles ?? []), ...names].map((n) => n.name);
  return { shown, setShown, helps, setHelps, go, hear, scene, nameOf, onPage, choices, question };
}
