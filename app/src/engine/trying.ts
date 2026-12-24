import { keyOf } from '../shared/keys';
import type { Promised, TryRun, TryStep, TryTest } from '../shared/types';
import { localAddress } from './live';
import { DATA, fence, list, numbered, patchOf, readOnce, rows, words, type OneShot, type ReadWork } from './reader';

/** A fresh agent that only reads writes the tests a person can watch. */
export type Tester = (w: ReadWork) => Promise<TryTest[]>;

/** Said when the person sends a test that went wrong back. What happened stands in a file, because words of the app are in it. */
export const FIX_TRY = 'Cairvio tried this in the running app and it went wrong. Find out why, solve it, and hand it over again.';

const text = { type: 'string' } as const;
const PROVES = { type: 'array', items: { type: 'integer' } };
const STEP = { type: 'object', additionalProperties: false, required: ['do', 'on', 'text', 'say'], properties: { do: { type: 'string', enum: ['press', 'fill', 'key', 'see', 'gone'] }, on: text, text, say: text } };
export const TESTS = list({ name: text, page: text, steps: { type: 'array', items: STEP }, proves: PROVES }, ['name', 'page', 'steps', 'proves']);

export const triesPrompt = (w: ReadWork) => `Someone changed an app. Its owner doesn't read code, and wants to watch the app do what they asked for. Write the 2 to 4 tests a careful person would do in the app after this change: the main thing that was asked first, then what could easily have broken beside it. A program does your steps in the real app, and the owner watches.
${DATA}
The folder you are in holds the code with the change in it. Open the files that draw the screens, and take every word you use from there, exactly as it stands on the screen.

A test has:
- "name": what it shows, as a short sentence of plain words, at most 8 words. No file names or code.
- "page": the path it starts at, like "/" or "/settings".
- "steps": 2 to 7 steps, in order. The last one is "see" or "gone", because that is the proof.
- "proves": the numbers of the promises below that its steps really show on the screen, and empty when they show none. Begin with tests for promises.

A step has:
- "do": "press" a button, link or choice; "fill" a field or a list; "key" for a key that a game or a drawing listens to, held for half a second; "see" that words are on the screen; "gone" when words are no longer there.
- "on": for "press" and "fill" the name on the button or field; for "key" its name, "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "W", "A", "S" or "D"; for "see" and "gone" the words themselves, at most 6 words. Only words that are always there, never a date, a count or data that can differ on another day, unless a step before put it there.
- "text": what to fill in, and empty for all others.
- "say": the step in plain words for the owner, at most 12 words, like "Press Bruges".

Never a step that deletes, pays, orders, sends or publishes something, signs in or out, or needs a password. When a change can't be seen in the app, give an empty list.

Changed files:
${w.files.map((f) => `- ${f}`).join('\n')}

${fence('asked', w.asked)}
${w.promises?.length ? `\n${numbered(w.promises)}\n` : ''}
${patchOf(w.patch)}`;

/** The app runs with the person's own sign-in, so a button like this is theirs to press, whatever the reader proposes. */
const THEIRS = /\b(delet\w*|remov\w*|eras\w*|pay\w*|buy\w*|purchas\w*|order|checkout|subscrib\w*|unsubscrib\w*|send\w*|publish\w*|sign ?(?:in|out|up)|log ?(?:in|out)|verwijder\w*|wis\w*|betaal\w*|bestel\w*|koop\w*|verstuur\w*|verzend\w*|publiceer\w*|(?:af|aan|uit|in)(?:melden|loggen))\b/i;
const SECRET = /pass ?word|wachtwoord|\bpin\b|card number|kaartnummer|\biban\b/i;

/** What was found in the app is the person's own to press or fill in. Long texts are what stands on a card, not the name of a button. */
export const theirs = (step: Pick<TryStep, 'do'>, names: string[]): boolean => names.some((n) => n.length <= 80 && (step.do === 'press' ? THEIRS.test(n) : step.do === 'fill' && SECRET.test(n)));

/** The keys a test may use, as the window presses them. Only those that move or jump in a game: another one can be the shortcut for a delete or a yes in the person's app. */
export function keyFor(said: string): string | null {
  const key = keyOf(said)?.name;
  return key && /^(?:Arrow\w+|Space|[WASD])$/.test(key) ? key.replace(/^Arrow/, '') : null;
}

function toStep(v: unknown): TryStep | null {
  const r = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const on = words(r.on, 80), say = words(r.say, 120), fill = words(r.text, 200);
  if (!on || !say) return null;
  if (r.do === 'press') return THEIRS.test(on) ? null : { do: 'press', on, say };
  if (r.do === 'fill') return SECRET.test(on) ? null : { do: 'fill', on, text: fill, say };
  if (r.do === 'key') return keyFor(on) && !THEIRS.test(say) ? { do: 'key', on, say } : null;
  return r.do === 'see' || r.do === 'gone' ? { do: r.do, on, say } : null;
}

/** Only tests that can be done from their first step to their proof. One step that can't be done takes the whole test out: the rest would prove something else. */
export function toTests(out: unknown, promises: Promised[] = []): TryTest[] {
  return rows(out).flatMap((r): TryTest[] => {
    const name = words(r.name, 90);
    const steps = Array.isArray(r.steps) ? r.steps.map(toStep) : [];
    const done = steps.filter((s) => s !== null);
    const last = done.at(-1)?.do;
    if (!name || done.length !== steps.length || done.length < 1 || done.length > 8 || (last !== 'see' && last !== 'gone')) return [];
    const page = words(r.page, 300);
    const proves = Array.isArray(r.proves) ? promises.filter((_, i) => (r.proves as unknown[]).includes(i + 1)).map((p) => p.id) : [];
    return [{ name, page: page.startsWith('/') && !page.startsWith('//') ? page : '/', steps: done, ...(proves.length ? { proves } : {}) }];
  }).slice(0, 4);
}

/** Where a test starts, on the address the app answers at. */
export function startOf(app: string, page: string): string {
  const at = localAddress(new URL(page, app).href);
  return at && new URL(at).origin === new URL(app).origin ? at : app;
}

/**
 * A button that isn't there can be the app's memory: it was left in the dark, or a filter is still on. So such a test gets a second go
 * in an app that remembers nothing. What went wrong (`bad`) stays wrong: there the app showed something else than it should.
 */
export const fromClean = (run: TryRun): boolean => run.state === 'stuck' && run.missed === true;

/** Which of the two counts: the clean one only when it went well. An app that asks who you are shows something else there, and that is no fault of the change. */
export const better = <T extends { run: TryRun }>(own: T, clean: T): T => (clean.run.state === 'good' ? clean : own);

/** Words of something that is kept, handed in or shared. A second guard: a link can do such a thing as well. */
const KEEPS = /\b(submit\w*|confirm\w*|sav(?:e|es|ing)|post|share\w*|invit\w*|book\w*|reserv\w*|transfer\w*|archiv\w*|reset\w*|clear\w*|empty\w*|accept\w*|approv\w*|upload\w*|import\w*|export\w*|download\w*|install\w*|connect\w*|apply|merge\w*|bewaar\w*|opslaan|bevestig\w*|deel|delen|uitnodig\w*|boek\w*|leeg\w*|toepassen|exporteer\w*|importeer\w*|ok|join|regist\w*|schedul\w*|generat\w*|duplicat\w*|insert\w*|vote\w*|like|bewerk\w*|aanpassen|plaats\w*|inschrijv\w*|add\w*|creat\w*|new|done|complet\w*|updat\w*|renam\w*|mov(?:e|es|ing)|edit\w*|chang\w*|finish\w*|log|sign|toevoeg\w*|voeg|maak|maken|aanmaken|nieuwe?|klaar|gereed|voltooi\w*|afronden|wijzig\w*|bijwerken|hernoem\w*|verplaats\w*|cancel\w*|refund\w*|paid|mark|disabl\w*|enabl\w*|(?:de)?activat\w*|(?:un)?block\w*|(?:un)?follow|toggle\w*|check off|(?:un)?assign\w*|renew\w*|revok\w*|(?:un)?link|redeem\w*|claim\w*|upgrad\w*|downgrad\w*|leave|clos\w* (?:my |your |the )?account|account clos\w*|annule\w*|opzeg\w*|zeg op|(?:af)?vink\w*|terugbeta\w*|blokke\w*|volgen|activeer\w*|wissel\w*|verleng\w*|reject\w*|declin\w*|(?:un)?ban|stop|undo|weiger\w*)\b/i;
const keeps = (words: string) => KEEPS.test(words) || /^\s*[+＋]/.test(words);
const said = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase();
const looks = (s: TryStep) => s.do === 'see' || s.do === 'gone';
/** "It is gone" shows nothing on a page that never had it, such as one that asks who you are. So the words were there first, and after each press something else shows that it is still the app. */
const sawFirst = (test: TryTest) => test.steps.every((s, i) => {
  if (s.do !== 'gone') return true;
  const press = test.steps.findLastIndex((b, n) => n < i && b.do === 'press');
  return test.steps.slice(0, i).some((b) => b.do === 'see' && said(b.on).includes(said(s.on))) && (press < 0 || test.steps.slice(press).some((b) => b.do === 'see'));
});
/** The words of an address. */
const inPath = (path: string) => path.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[^a-z0-9]+/gi, ' ');
const acts = (words: string) => keeps(words) || THEIRS.test(words);
/**
 * Whether a test may be tried without the person. The app can stand on their real data, so only what looks, or opens something: a press has to be on a link, a tab or
 * what unfolds a menu, and only the page itself can tell (`mayOpen`). Anything else waits for their press.
 */
export const byItself = (test: TryTest): boolean => !acts(inPath(test.page)) && sawFirst(test) && test.steps.every((s) => looks(s) || (s.do === 'press' && !keeps(`${s.on} ${s.say}`)));
/** `opens`: where the link goes, or empty for a tab or a menu; missing for anything else that can be pressed. */
export const mayOpen = (at: { names: string[]; opens?: string }): boolean =>
  at.opens !== undefined && ![...at.names.filter((n) => n.length <= 80), inPath(at.opens)].some(acts);
/** Whether a test may be done out of sight with what the person's own app remembers: only one that just looks. */
export const onlyLooks = (test: TryTest): boolean => test.steps.every(looks);
/** An app that remembers nothing can lack what the test needs: who you are, or what you made. So out of sight such a test only counts when it went well, and waits for the person's press otherwise. */
export const saysNothing = (test: TryTest, run: TryRun): boolean => run.state !== 'good' && !onlyLooks(test);

/** The tests for a changed piece of work: what went wrong before is tried again, so the person sees it was solved. */
export const triedAgain = (tests: TryTest[]): TryTest[] | null =>
  (tests.some((t) => t.run?.state === 'bad') ? tests.map(({ run: _run, sent: _sent, waits: _waits, ...t }) => t) : null);

export const tester = (query: OneShot, env?: Record<string, string | undefined>): Tester => async (w) =>
  toTests(await readOnce(query, w.folder, triesPrompt(w), TESTS, { model: 'sonnet', maxTurns: 40, ...(env ? { env } : {}) }), w.promises);
