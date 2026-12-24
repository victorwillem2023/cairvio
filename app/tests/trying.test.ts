import { describe, expect, it } from 'vitest';
import { askedFor } from '../src/engine/intent';
import { better, byItself, FIX_TRY, fromClean, keyFor, onlyLooks, saysNothing, startOf, theirs, toTests, triedAgain } from '../src/engine/trying';
import { verdict, type Known } from '../src/engine/verdict';
import { withoutPointed, withWrong } from '../src/engine/pointed';
import type { TryRun, TryTest } from '../src/shared/types';

const see = { do: 'see', on: 'Five routes', text: '', say: 'There are five' };
const one = (steps: unknown[], more = {}) => toTests({ points: [{ name: 'It works', page: '/', steps, ...more }] });

describe('the tests a person can watch', () => {
  it('keeps a test that ends with its proof', () => {
    expect(one([{ do: 'press', on: 'Bruges', text: '', say: 'Press Bruges' }, see])).toEqual([{ name: 'It works', page: '/', steps: [{ do: 'press', on: 'Bruges', say: 'Press Bruges' }, { do: 'see', on: 'Five routes', say: 'There are five' }] }]);
  });
  it('drops a test without proof, or with a step it doesn’t know', () => {
    expect(one([{ do: 'press', on: 'Bruges', text: '', say: 'Press' }])).toEqual([]);
    expect(one([{ do: 'run', on: 'x', text: '', say: 'x' }, see])).toEqual([]);
  });
  it.each(['Delete route', 'Pay now', 'Sign out', 'Log out', 'Verwijderen', 'Afmelden', 'Send', 'Bestellen'])('never presses “%s” for the person', (on) => {
    expect(one([{ do: 'press', on, text: '', say: 'Press it' }, see])).toEqual([]);
  });
  it('holds a key that moves something, and none that can be a shortcut for something else', () => {
    const key = (on: string) => one([{ do: 'key', on, text: '', say: 'Jump' }, see]).map((t) => t.steps[0]);
    expect(key('Space')).toEqual([{ do: 'key', on: 'Space', say: 'Jump' }]);
    expect(['ArrowRight', 'spacebar', 'w'].map(keyFor)).toEqual(['Right', 'Space', 'W']);
    expect(['Tab', 'Backspace', 'Ctrl', 'Delete', 'F5', 'Enter', 'X', '1'].flatMap(key)).toEqual([]);
    expect(one([{ do: 'key', on: 'D', text: '', say: 'Delete the route' }, see])).toEqual([]);
  });
  it('fills in no password', () => { expect(one([{ do: 'fill', on: 'Password', text: 'x', say: 'Fill it in' }, see])).toEqual([]); });
  it('leaves alone what turns out to be unsafe in the app itself', () => {
    expect(theirs({ do: 'press' }, ['delete bruges'])).toBe(true);
    expect(theirs({ do: 'press' }, ['bruges', 'show bruges'])).toBe(false);
    expect(theirs({ do: 'fill' }, ['your password'])).toBe(true);
    expect(theirs({ do: 'see' }, ['delete'])).toBe(false);
  });
  it('is no request of the person when it goes back', () => {
    expect(askedFor('Card', [{ id: 'a', kind: 'you', text: FIX_TRY }, { id: 'b', kind: 'you', text: 'Make it blue' }], [])).toBe('The card: Card\n\nThe person: Make it blue');
  });
  it('starts only in the app itself', () => {
    expect(one([see], { page: 'https://example.com/' })[0]!.page).toBe('/');
    expect(one([see], { page: '//example.com/' })[0]!.page).toBe('/');
    expect(startOf('http://127.0.0.1:4000/', '/settings?x=1')).toBe('http://127.0.0.1:4000/settings?x=1');
    expect(startOf('http://127.0.0.1:4000/', '/\\example.com')).toBe('http://127.0.0.1:4000/');
  });
  it('tries the same again after something went wrong', () => {
    const t: TryTest = { name: 'a', page: '/', steps: [{ do: 'see', on: 'x', say: 'x' }] };
    expect(triedAgain([{ ...t, run: { state: 'bad', steps: 1 }, sent: true }])).toEqual([t]);
    expect(triedAgain([{ ...t, run: { state: 'good', steps: 1 } }])).toBeNull();
  });
  it('gets a second go in a clean app only when something wasn’t there to press', () => {
    expect(fromClean({ state: 'stuck', steps: 1, missed: true })).toBe(true);
    expect(fromClean({ state: 'stuck', steps: 1, why: 'You stopped it.' })).toBe(false);
    expect(fromClean({ state: 'bad', steps: 2 })).toBe(false);
  });
  it('leaves what keeps or shares something to the person’s own press', () => {
    const t = (on: string): TryTest => ({ name: 'a', page: '/', steps: [{ do: 'press', on, say: `Press ${on}` }, { do: 'see', on: 'x', say: 'x' }] });
    expect(['Night', 'Bruges', 'Show the plan', 'Next'].map((x) => byItself(t(x)))).toEqual([true, true, true, true]);
    expect(['Submit', 'Save route', 'Share', 'Clear all', 'Opslaan', 'Export'].map((x) => byItself(t(x)))).toEqual(Array(6).fill(false));
    expect(['Add', 'New trip', 'Create list', 'Mark complete', 'Rename', 'Move up', 'Toevoegen', 'Maak aan', 'Nieuwe lijst', '+', 'Register', 'Inschrijven'].map((x) => byItself(t(x)))).toEqual(Array(12).fill(false));
    // an Enter after a field hands in what stands there; one to start a game doesn't
    const enter: TryTest['steps'][number] = { do: 'key', on: 'Enter', say: 'Press Enter' };
    expect(byItself({ name: 'a', page: '', steps: [{ do: 'fill', on: 'Task', text: 'Milk', say: 'Fill in' }, enter] })).toBe(false);
    expect(byItself({ name: 'a', page: '', steps: [enter] })).toBe(true);
  });
  it('never presses anything out of sight in the app as the person left it', () => {
    const looks: TryTest = { name: 'a', page: '', steps: [{ do: 'see', on: 'Bruges', say: 'See Bruges' }] }, pressed: TryTest = { ...looks, steps: [...looks.steps, { do: 'press', on: 'Night', say: 'Press Night' }] };
    expect([looks, pressed].map(onlyLooks)).toEqual([true, false]);
    expect(saysNothing(pressed, { state: 'bad', steps: 1 })).toBe(true);
    expect(saysNothing(pressed, { state: 'bad', steps: 2 })).toBe(false);
    expect(saysNothing(looks, { state: 'bad', steps: 1 })).toBe(false);
  });
  it('counts the clean one only when it went well', () => {
    const own = { run: { state: 'stuck', steps: 1 } as const }, on = (state: 'good' | 'bad' | 'stuck') => ({ run: { state, steps: 2 } });
    const good = on('good');
    expect(better<{ run: TryRun }>(own, good)).toBe(good);
    expect(better<{ run: TryRun }>(own, on('bad'))).toBe(own);
    expect(better<{ run: TryRun }>(own, on('stuck'))).toBe(own);
  });
  it('keeps the file out of the words the person said', () => { expect(withoutPointed(withWrong('Solve it', '/x/tried-1.json'))).toBe('Solve it'); });
});

describe('the light for it', () => {
  const known = (tries: TryTest[]): Known => ({ passed: true, fresh: true, checks: [], effects: [], measuring: false, timing: false, tidied: false, tries });
  const t = (state?: 'good' | 'bad' | 'stuck'): TryTest => ({ name: 'a', page: '/', steps: [], ...(state ? { run: { state, steps: 1 } } : {}) });
  const light = (tries: TryTest[]) => verdict(known(tries)).lines.find((l) => l.id === 'tried')?.tone;
  it('is there only once something was really tried', () => {
    expect(light([t()])).toBeUndefined();
    expect(light([t('stuck')])).toBeUndefined();
    expect(light([t('good'), t()])).toBe('good');
    expect(light([t('good'), t('bad')])).toBe('look');
  });
});
