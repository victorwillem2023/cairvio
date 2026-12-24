import type { WebContents } from 'electron';
import { keyFor, mayOpen, theirs } from '../engine/trying';
import type { TryRun, TryStep, TryTest } from '../shared/types';
import { pointer, ready, spot, type Spot } from './spot';

/** Long enough for a slow list to come in, short enough to stay worth watching. */
const PATIENCE = 8000;
/** How long the app gets to answer at all, and how long one question to the page may take. */
const ANSWER = 20_000, ASK = 3000;

/** How long a key stays down. */
const HELD = 500;
const letGo = () => { (document.activeElement as HTMLElement | null)?.blur(); return true; };

export interface Drive {
  page: WebContents;
  start: string;
  /** Runs one of our own functions in the page, out of reach of the page's scripts. */
  run: <T>(code: string) => Promise<T>;
  /** What went wrong in the page itself up to now. */
  faults: () => string[];
  /** Keeps the picture of a step. */
  shot: (step: number, picture: Electron.NativeImage) => Promise<void>;
  /** A step starts. */
  at: (step: number) => void;
  /** Nobody watches, so it only presses what opens something. */
  alone?: boolean;
  /** Its reason is the sentence the person reads. */
  signal: AbortSignal;
}

/** Does one test in the running app the way a person would, at a pace they can follow. */
export async function drive(test: TryTest, d: Drive): Promise<TryRun> {
  const { page, signal } = d;
  let hand: { x: number; y: number } = { x: 24, y: 24 };

  /** What is for the person to press. */
  const leaves = (step: TryStep, at: Spot) => theirs(step, at.names) || Boolean(d.alone && step.do === 'press' && !mayOpen(at));

  /** A page that hangs never answers: `late` comes back after a while, and at once when it is stopped. */
  const within = <T, L>(what: Promise<T>, ms: number, late: L): Promise<T | L> => new Promise((done, fail) => {
    const end = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); };
    const stop = () => { end(); done(late); };
    const timer = setTimeout(stop, ms);
    if (signal.aborted) { stop(); return; }
    signal.addEventListener('abort', stop);
    what.then((v) => { end(); done(v); }, (e) => { end(); fail(e as Error); });
  });
  const wait = (ms: number) => within(new Promise<never>(() => undefined), ms, undefined);
  const call = <T>(f: (...a: never[]) => unknown, ...args: unknown[]) => within(d.run<T>(`(${f.toString()})(${args.map((a) => JSON.stringify(a)).join(', ')})`), ASK, null);
  const stopped = (steps: number): TryRun => ({ state: 'stuck', steps, why: String(signal.reason) });

  /** The same step can find its place only after the page drew it, or went on to another page. */
  const find = async (step: TryStep): Promise<Spot | null | 'silent'> => {
    const until = Date.now() + PATIENCE;
    for (;;) {
      // no answer is not the same as "it isn't there"
      const found = await within(d.run<Spot | null>(`(${spot.toString()})(${JSON.stringify({ do: step.do, on: step.on })})`), ASK, 'silent' as const).catch(() => 'silent' as const);
      if (signal.aborted) return null;
      if (found !== 'silent' && (step.do === 'gone' ? !found && !page.isLoading() : found)) return found;
      if (Date.now() > until) return found;
      await wait(150);
    }
  };
  const show = async (at: Spot, tone: 'do' | 'good' | 'bad') => { await call(pointer, { ...at, tone }, hand).catch(() => undefined); hand = { x: at.x, y: at.y }; await wait(550); };
  const picture = async (i: number) => { const shot = await within(page.capturePage().catch(() => null), ASK, null); if (shot && !shot.isEmpty() && !signal.aborted) await d.shot(i, shot); };
  const press = ({ x, y }: Spot) => {
    const zoom = page.getZoomFactor();
    const at = { x: Math.round(x * zoom), y: Math.round(y * zoom), button: 'left' as const, clickCount: 1 };
    page.sendInputEvent({ type: 'mouseMove', ...at });
    page.sendInputEvent({ type: 'mouseDown', ...at });
    page.sendInputEvent({ type: 'mouseUp', ...at });
  };

  // a page that sends you on to another one ends this load, and that is no failure
  const loaded = await within(page.loadURL(d.start).then(() => true, (e: { code?: string }) => e.code === 'ERR_ABORTED'), ANSWER, false);
  if (!loaded) { page.stop(); return signal.aborted ? stopped(0) : { state: 'stuck', steps: 0, why: 'Your app didn’t answer.', silent: true }; }
  await wait(400);
  const before = new Set(d.faults());
  try {
    for (const [i, step] of test.steps.entries()) {
      if (d.alone && (step.do === 'fill' || step.do === 'key')) return { state: 'stuck', steps: i, why: `“${step.on}” is yours to do: Cairvio doesn’t do that by itself.` };
      if (signal.aborted) return stopped(i);
      d.at(i);
      if (step.do === 'key') {
        const keyCode = keyFor(step.on)!;
        // a button or a field that is still in front would take the key instead of the game
        const free = await call<boolean>(letGo).catch(() => null);
        if (signal.aborted) return stopped(i);
        if (!free) return { state: 'stuck', steps: i, why: 'Your app stopped answering.', silent: true };
        page.sendInputEvent({ type: 'keyDown', keyCode });
        await wait(HELD);
        // also after a stop: a key that stays down keeps the game running on
        if (!page.isDestroyed()) page.sendInputEvent({ type: 'keyUp', keyCode });
        await wait(250);
        await picture(i);
        continue;
      }
      const found = await find(step);
      if (signal.aborted) return stopped(i);
      if (found === 'silent') return { state: 'stuck', steps: i, why: 'Your app stopped answering.', silent: true };
      if (found && leaves(step, found)) return { state: 'stuck', steps: i, why: `“${step.on}” is yours to do: Cairvio doesn’t press that.` };
      const proof = step.do === 'see' || step.do === 'gone';
      const right = step.do === 'gone' ? !found : Boolean(found);
      if (found) await show(found, !proof ? 'do' : right ? 'good' : 'bad'); else await call(pointer, null, null).catch(() => undefined);
      if (step.do === 'press' && found) {
        await picture(i);
        // the page went on while the pointer was on its way: what lies there now is what gets pressed
        const now = await find(step);
        if (signal.aborted) return stopped(i);
        if (!now || now === 'silent' || leaves(step, now)) return { state: 'stuck', steps: i + 1, why: `“${step.on}” moved away.` };
        press(now);
        await wait(450);
      }
      if (step.do === 'fill' && found && !signal.aborted) {
        press(found);
        await wait(150);
        if (!signal.aborted && !(await call<boolean>(ready, found.x, found.y, step.text ?? '')) && !signal.aborted) await within(page.insertText(step.text ?? ''), ASK, undefined);
        await wait(450);
      }
      if (step.do !== 'press' || !found) await picture(i);
      if (signal.aborted) return stopped(i);
      if (!right) return { state: proof ? 'bad' : 'stuck', steps: i + 1, ...(proof ? {} : { missed: true as const }), why: step.do === 'gone' ? `“${step.on}” is still there.` : proof ? `“${step.on}” isn’t on the screen.` : `Cairvio couldn’t find “${step.on}”, or something lies over it.` };
    }
    const fault = d.faults().find((f) => !before.has(f));
    return fault ? { state: 'bad', steps: test.steps.length, why: `The page itself reported an error: ${fault.slice(0, 200)}` } : { state: 'good', steps: test.steps.length };
  } finally {
    // also after a stop, and nobody waits for it
    if (!page.isDestroyed()) void d.run(`(${pointer.toString()})(null, null)`).catch(() => undefined);
  }
}
