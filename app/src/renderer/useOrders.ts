import { useEffect, useRef, useState } from 'react';
import { answers } from '../shared/clear';
import { forPrompt, wantsPrompt } from '../shared/prompting';
import { plainWords, type Named } from '../shared/sounds-like';
import { exactly } from '../shared/exact';
import { surely } from '../shared/sure';
import { filled, meantBy, promptOf, type Meant, type Turn } from '../shared/meaning';
import { aboutOf, firstStep, type Do, type Scene } from '../shared/spoken';
import { bareStep, leans, missedSays, type Missed } from '../shared/spoken-steps';
import { isFiller, isNothing, lastOf, next, pick, weighed, type Asks, type Next } from '../shared/talking';
import type { Setting } from '../shared/spoken-set';
import type { Project } from '../shared/types';
import { setTo, theBox, toNow } from './callin';
import { noteLeft, noteStep, returnAfterPrompt, startReturn, type ReturnNote } from './drawn-return';
import { handsNow, type Done } from './hands';
import { said } from './Notes';
import { finishDrawing } from './sketch';
import { useAhead } from './useAhead';
import { begun, changed, ready, understood } from './times';
import { fieldsNow, fill } from './fields';
import { lightUp } from './lights';
import { offers, withOffers } from './offers';
import { buttonsNow, nudge, press, textNow, setHere, settingsNow } from './on-screen';
import { clear, EMPTY, send, type } from './prompt-box';
import { namedIn, settled, THERE } from './settled';
import { MENUS, type Where } from './Sidebar';
import { answersFor, type Shown } from './spoken-answers';
import type { useSettings } from './useSettings';

const { cairvio } = window;
const ALSO: Partial<Record<Where, string[]>> = { project: ['map', 'the project'], board: ['the board', 'my cards', 'cards', 'whats next'], storm: ['ideas board', 'brainstorm'], ideas: ['how it works'] };
const WHAT: Partial<Record<Do['do'], string>> = { ring: 'Circling', keep: 'Keeping', think: 'Thinking along', sign: 'Drawing signs', draw: 'Drawing', tie: 'Connecting', note: 'Notes', colour: 'Colouring', part: 'Making a part', call: 'Calling an agent', agent: 'Adding an agent', staff: 'Changing your team', idea: 'Ideas', move: 'Moving', zoom: 'Zooming', drop: 'Deleting' };

/** They make something new on the map. */
const MAPS: Do['do'][] = ['draw', 'part', 'idea', 'look'];

/** Somewhere to go that is no page of this project: a session, another project, a page of the settings. */
export interface GoesTo extends Named { go: () => void }
export interface Orders { project: Project; places: Where[]; onPlace: (to: Where) => void; /** Where the person stands now, to come back to after adding a drawing to the prompt. */ here?: GoesTo; goes: GoesTo[]; settings: ReturnType<typeof useSettings>; /** Stops listening. */ off: () => void }
/** What the model found besides what can be done. */
interface Also { not?: string[]; /** What already is so. */ say?: string; asks?: Asks | undefined; alone?: string; /** What was done on the page before this one. */ so?: SoFar | undefined }
interface SoFar { says: string[]; undos: Done[]; missed: Missed[]; pages: number; from: ReturnNote }
/** So many pages one sentence can go through. */
const PAGES = 5;
/** What was heard becomes what is done: one order after the other, each with its way back. */
export function useOrders(own: Orders) {
  const { project, places, onPlace, goes, settings: { all: settings, set: setIt }, off } = own, latest = useRef(own);
  latest.current = own;
  const [shown, setShown] = useState<Shown | null>(null), [helps, setHelps] = useState(false), same = useRef({ text: '', at: 0 });
  const waits = useRef<Asks | null>(null), last = useRef<string[]>([]), before = useRef<Do | undefined>(undefined), madeBy = useRef<Do | undefined>(undefined), back = useRef<Done[]>([]), turns = useRef<Turn[]>([]), queue = useRef(Promise.resolve()), waiting = useRef(0), reads = useRef(false);
  const pages: Named[] = places.flatMap((id) => { const m = MENUS.find((x) => x[0] === id); return m ? [{ id, name: m[2], ...(ALSO[id] ? { also: ALSO[id] } : {}) }] : []; }), names = [...pages, ...goes.filter((g) => !pages.some((x) => x.name === g.name && g.id.startsWith('settings ')))];
  const scene = (said = ''): Scene => { const h = handsNow(); return withOffers({ things: h?.things ?? [], places: names, settings: settingsNow(settings), buttons: buttonsNow(), fields: fieldsNow(), reads: textNow(), roles: h?.roles ?? [], ...(h?.staff ? { staff: h.staff } : {}), ...(h?.kinds ? { kinds: h.kinds } : {}), picked: h?.picked ?? [], last: last.current.filter((id) => h?.things.some((t) => t.id === id)), ...(before.current ? { before: before.current } : {}), ...(madeBy.current ? { made: madeBy.current } : {}) }, turns.current, said); };
  const nameOf = (id: string) => { const t = handsNow()?.things.find((x) => x.id === id); return t?.sort === 'mark' ? t.show ?? t.name : `“${t?.name ?? names.find((n) => n.id === id)?.name ?? buttonsNow().find((b) => b.id === id)?.name ?? id}”`; };

  const kindOf = (id: string) => { const t = handsNow()?.things.find((x) => x.id === id); return t?.kind ?? (t?.sort === 'mark' ? 'drawing' : 'part'); };

  const one = async (d: Do, from?: ReturnNote): Promise<Done | null> => {
    if (d.do === 'undo') { const done = back.current.pop(); if (!done) throw Error('There is nothing to take back.'); await done.undo!(); return { say: 'Took it back' }; }
    if (d.do === 'off') { off(); return null; }
    if (d.do === 'window') { const was = d.to === 'maximize' ? 'restore' as const : d.to === 'restore' ? 'maximize' as const : d.to === 'full screen' ? 'leave full screen' as const : d.to === 'leave full screen' ? 'full screen' as const : null; return { say: await cairvio.hear.window(d.to), ...(was ? { undo: async () => { await cairvio.hear.window(was); } } : {}) }; }
    if (d.do === 'help') { setHelps(true); return null; }
    if (d.do === 'yes' || d.do === 'no') return null;
    if (d.do === 'go') { const { goes: all, onPlace: open } = latest.current, to = all.find((g) => g.id === d.to); if (to) to.go(); else open(d.to as Where); await settled(); return { say: `This is ${nameOf(d.to)}` }; }
    if (d.do === 'set') return await setHere(d.what, d.to) ?? setIt(d.what, d.to);
    if (d.do === 'press') { const b = buttonsNow().find((x) => x.id === d.on); if (!b) throw Error('That button isn’t there any more.'); return press(b.id, b.name); }
    if (d.do === 'nudge') { const b = buttonsNow().find((x) => x.id === d.on); if (!b) throw Error('That isn’t there any more.'); return nudge(b.id, b.name, d.way, Number(/\d+/.exec(d.times ?? '')?.[0] ?? 1)); }
    if (d.do === 'fill') return fill(d.on, d.text);
    if (d.do === 'type') return type(d.text);
    if (d.do === 'clear') return clear();
    if (d.do === 'send') return send();
    if (d.do === 'card') { const l = await cairvio.addCard(project.path, { title: d.text, kind: 'feature' }); if (!l.ok) throw Error('The card couldn’t be made.'); return { say: 'The card is on your board' }; }
    if (d.do === 'remark') { await cairvio.hear.keep(d.text); return { say: 'Kept on this computer, with what you think of Cairvio' }; }
    if (d.do === 'use') return offers.run(d.name, d.fields, scene());
    if (d.do === 'try') { await cairvio.begin({ project: latest.current.project.path, text: d.text }); return { say: 'The maker is working on it. You find it with your sessions' }; }
    const all = handsNow()?.can, can = all?.[d.do] as ((d: Do) => Promise<Done> | Done) | undefined;
    if (can) return can(d);
    // what lies on the map can be asked for everywhere: it goes there first
    if (MAPS.includes(d.do) && !('on' in d) && !('by' in d) && latest.current.places.includes('project') && !all?.ring) {
      noteLeft(from); latest.current.onPlace('project'); await settled();
      for (const end = Date.now() + THERE; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) { const now = handsNow()?.can[d.do] as ((d: Do) => Promise<Done> | Done) | undefined; if (now) return now(d); }
    }
    // where nothing opens, it is shown
    if (d.do === 'open' && all?.pick) return all.pick({ do: 'pick', on: [d.on] });
    throw Error(`${WHAT[d.do] ?? 'That'} doesn’t work on this page yet.`);
  };
  /** What the next step can be about has to stand there first. */
  const there = async (id: string) => { for (const end = Date.now() + THERE; Date.now() < end && !handsNow()?.things.some((t) => t.id === id);) await new Promise((d) => setTimeout(d, 40)); };

  /** Does all of it in order. What was done is said, and what wasn’t is said too. One Undo takes all of it back. */
  const go = async (first: Next, heard: string, also: Also = {}): Promise<void> => {
    const { says, undos, missed, pages, from }: SoFar = also.so ?? { says: [], undos: [], missed: [], pages: 0, from: startReturn(latest.current.here) }, made: string[] = [];
    let n = first, typed = false, lost = false, steps = 0, what = '';
    missed.push(...(also.not ?? []).map((why) => ({ step: '', why })));
    if (also.say) says.push(also.say);
    const show = (more: Omit<Shown, 'heard'>) => {
      const undo = undos.length > 0, all = [...new Set([...says, ...(more.says ? [more.says] : [])])], notDone = [...new Set(missedSays(missed))];
      if (undo) back.current = [...back.current, { say: '', undo: async () => { for (const u of undos.toReversed()) await u.undo!(); } }].slice(-30);
      const text = (l: string[]) => l.map((s) => (/[.!?”…]$/.test(s) && !s.endsWith('”') ? s : `${s}.`)).join(' ');
      const now: Shown | null = all.length || notDone.length || more.asks ? { heard, ...(also.alone ? { alone: also.alone } : {}), ...more, ...(all.length ? { says: text(all) } : {}), ...(notDone.length ? { left: text(notDone) } : {}), ...(undo ? { undo: true as const } : {}), ...(typed ? { typed: true as const } : {}), ...(also.not?.length ? { wish: true as const } : {}) } : null;
      const goes = more.asks?.ask === 'sure' ? more.asks.all.flatMap((d) => (d.do === 'drop' ? aboutOf(d) : [])) : [];
      ready(what || (more.asks ? 'ask' : 'none'), steps);
      lightUp(goes, 'goes');
      if (goes.length) handsNow()?.show?.(goes);
      if (now) turns.current = [...turns.current, { said: heard, came: [now.says, now.left, question(now)].filter(Boolean).join(' ') || 'Done.' }].slice(-6);
      setShown(now);
    };
    /** What the model asks comes after what could be done already. */
    const end = async () => { if (also.asks) { waits.current = also.asks; return show({ asks: also.asks }); } await returnAfterPrompt(from, latest.current.here, says, settled); return show({}); };
    if (first.then === 'say') return read(first.text, false);
    for (;;) {
      waits.current = null;
      // no question about a prompt that is empty
      if (n.then === 'ask' && n.asks.ask === 'sure' && n.asks.all[0]?.do === 'clear' && !theBox()?.value.trim()) return show({ says: EMPTY, tone: 'no' });
      if (n.then === 'ask') { waits.current = n.asks; return show({ asks: n.asks }); }
      if (n.then === 'say') return show({});
      if (n.then === 'none') return show({ says: `I see nothing here called “${n.name}”`, tone: 'no' });
      if (n.then === 'cannot') return show({ says: n.why, tone: 'no', ...(n.instead ? { instead: n.instead } : {}) });
      if (n.then === 'unknown') return show({ says: 'I didn’t catch that', tone: 'no' });
      let rest = n.rest;
      if (n.then === 'missed') { missed.push({ step: n.step, ...(n.why ? { why: n.why } : {}) }); lost = true; }
      else if (n.then === 'let go') { if (!rest) return show({ says: 'Never mind then' }); }
      else {
        setShown({ heard, tone: 'busy' });
        const gone: { kind: string; say: string }[] = [];
        for (const step of n.all) {
          let d = step;
          try {
            made.push('');
            d = filled(step, made);
            const kind = d.do === 'drop' ? kindOf(d.on) : '', done = await one(d, from);
            if (!done) continue;
            requestAnimationFrame(changed); steps++; what ||= d.do;
            made[made.length - 1] = done.made ?? '';
            if (d.do === 'drop') gone.push({ kind, say: done.say }); else says.push(done.say);
            noteStep(from, d, done.say);
            if (done.undo) undos.push(done);
            if (done.made) await there(done.made);
            last.current = done.made ? [done.made] : lastOf([d], last.current);
            if (!['undo', 'type', 'send', 'clear', 'go', 'set', 'press'].includes(d.do)) before.current = d;
            if (['draw', 'part', 'idea'].includes(d.do)) madeBy.current = d;
            typed = d.do === 'type'; lost = false;
          } catch (e) { missed.push({ step: '', why: said(e) }); lost = true; if (d.do === 'undo') return show({}); }
        }
        // three notes are one sentence
        says.push(...(gone.length < 2 ? gone.map((g) => g.say) : [`Took ${gone.length} ${new Set(gone.map((g) => g.kind)).size === 1 ? gone[0]!.kind : 'thing'}s away`]));
      }
      // what is about a step that wasn’t done can’t be done either
      if (rest && reads.current) {
        // what comes next is about what stands there now, so it is read again
        if (!lost && pages < PAGES) { await settled(); return mean(rest, heard, { says, undos, missed, pages: pages + 1, from }); }
        missed.push({ step: '', why: `“${bareStep(rest)}” is still to do` });
        return end();
      }
      while (lost && rest) { const one = firstStep(rest); if (!leans(one.step)) break; missed.push({ step: one.step, leans: true }); rest = one.rest; }
      if (!rest) return end();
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
  const ahead = useAhead({ busy: () => waiting.current > 0, waits: () => waits.current, reads: () => reads.current, scene, turns: () => turns.current });
  /** What Claude makes of it. It only picks from the list; everything it picks is checked and done here. */
  const mean = async (text: string, heard = text, so?: SoFar): Promise<void> => {
    const s = scene(text), open = waits.current, prompt = promptOf(text, s, turns.current), known = ahead(prompt);
    setShown({ heard, tone: 'busy' });
    if (!so) lightUp(namedIn(text, s), 'about');
    let m: Meant;
    try { m = meantBy(await (known ?? cairvio.hear.mean(prompt)), s); } catch (e) {
      if (so) return go({ then: 'do', all: [] }, heard, { so: { ...so, missed: [...so.missed, { step: '', why: `“${bareStep(text)}” is still to do. ${said(e)}` }] } });
      return go(next(text, scene(), open), text, { alone: said(e) });
    }
    understood(known ? 'ahead' : 'claude');
    const asks: Asks | undefined = m.ask ? { ask: 'open', say: m.ask, of: (m.of ?? []).flatMap((id) => s.things.find((t) => t.id === id) ?? []) } : undefined;
    const now: Next = m.do.length ? weighed(m.do, s) : { then: 'do', all: [] }, later = m.later;
    return go(!later ? now : now.then === 'ask' ? { then: 'ask', asks: { ...now.asks, rest: later } } : { ...now, rest: later } as Next, heard, { not: m.not, ...(m.say ? { say: m.say } : {}), asks, so });
  };
  const read = async (text: string, spoken: boolean): Promise<void> => {
    if (spoken && !waits.current && isFiller(text)) return;
    if (toNow() === 'prompt') { if (theBox()) return intoPrompt(text); setTo('board'); }
    const open = waits.current, exact = exactly(text, open);
    if (exact?.is === 'no') return go({ then: 'let go', ...(open?.rest ? { rest: open.rest } : {}) }, text);
    // what can't be taken back needs more than a yes, because that is misheard too easily
    if (exact?.is === 'yes' && open?.ask === 'sure') return go(!open.hard || exact.sure ? { then: 'do', all: open.all, ...(open.rest ? { rest: open.rest } : {}) } : { then: 'ask', asks: open }, text);
    if (exact?.is === 'do') return go(weighed([exact.d], scene(text)), text);
    if (theBox() && wantsPrompt(text)) { setTo('prompt'); setShown({ heard: text, says: 'What you say now is for your prompt. Say “back to the board” to stop.' }); return; }
    const plain = open ? null : surely(text, scene(text));
    if (plain) return go(weighed(plain, scene(text)), text);
    return reads.current ? mean(text) : go(next(text, scene(text), open), text);
  };
  /** One after the other, so the second sentence finds what the first one made. */
  const hear = (text: string, spoken = false) => {
    if (isNothing(text)) return;
    const from = performance.now();
    // the same sentence twice in a few seconds is one sentence that came in twice
    if (spoken && same.current.text === text && from - same.current.at < 4000) return;
    if (spoken) same.current = { text, at: from };
    // what an earlier order opened steps aside for the next one
    if (spoken) setHelps(false);
    waiting.current++; finishDrawing();
    queue.current = queue.current.then(() => { begun(spoken, from); return read(text, spoken); }).catch((e) => setShown({ heard: text, says: said(e), tone: 'no' })).finally(() => { waiting.current--; });
  };
  const { choices, question } = answersFor({ scene, nameOf, kindOf });

  const [claude, setClaude] = useState(false);
  useEffect(() => { void cairvio.hear.reads().then((yes) => { reads.current = yes; setClaude(yes); }, () => undefined); }, []);
  // another project has other things to take back
  useEffect(() => { back.current = []; turns.current = []; last.current = []; before.current = madeBy.current = undefined; waits.current = null; setShown(null); }, [project.path]);
  // what was done stays a while, a question stays until it is answered
  useEffect(() => { if (!shown || shown.asks || shown.tone === 'busy') return; const t = setTimeout(() => setShown(null), 9000); return () => clearTimeout(t); }, [shown]);

  const onPage = () => [...(handsNow()?.things ?? []), ...(handsNow()?.roles ?? []), ...names].map((n) => n.name);
  return { shown, setShown, helps, setHelps, go, hear, scene, nameOf, onPage, choices, question, /** Claude reads what is said. */ claude };
}
