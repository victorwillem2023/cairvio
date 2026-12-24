import { afterEach, expect, it, vi } from 'vitest';
import { keepOffStrays, silent, strays } from '../src/renderer/twice';

const first = { on: 'open the app', at: 1000, x: 700, y: 25 };
it('takes only the second half of a double click that lands on another button', () => {
  expect(strays(first, { ...first, on: 'checks', at: 1180 })).toBe(true);
  expect(strays(first, { ...first, at: 1180 })).toBe(false); // the same button decides for itself
  expect(strays(first, { ...first, on: 'checks', at: 1500 })).toBe(false);
  expect(strays(first, { ...first, on: 'checks', at: 1180, x: 740 })).toBe(false);
  expect(strays({ ...first, on: null }, { ...first, at: 1180 })).toBe(false);
  expect(strays(null, first)).toBe(false);
});

afterEach(() => vi.unstubAllGlobals());
it('lets the words beside a box press it, once per click', () => {
  class Label { control: unknown = null; closest() { return this; } }
  vi.stubGlobal('HTMLLabelElement', Label);
  const box = { closest: () => box }, words = new Label(), other = { closest: () => other };
  words.control = box;
  let press = (_: object) => {};
  keepOffStrays({ addEventListener: (_: string, on: typeof press) => { press = on; } } as unknown as Window);
  const stopped = (target: unknown, timeStamp: number) => { const stop = vi.fn(); press({ target, timeStamp, detail: 1, clientX: 5, clientY: 5, preventDefault: () => {}, stopImmediatePropagation: stop }); return stop.mock.calls.length > 0; };
  // the browser itself presses the box right after the words
  expect([stopped(words, 1000), stopped(box, 1001), stopped(words, 1150), stopped(box, 1151)]).toEqual([false, false, false, false]);
  expect(stopped(other, 1200)).toBe(true);
});

it('says why a button didn’t work, without what only a program understands', () => {
  expect(silent(Error("Error invoking remote method 'terminal': Error: Pi isn’t on this computer anymore."))).toBe('Pi isn’t on this computer anymore.');
  expect(silent(Error("Error invoking remote method 'x': TypeError: Cannot read properties of undefined (reading 'a')"))).toBe('That didn’t work. Try it again.');
  expect(silent(Error("Error invoking remote method 'x': Error: ENOENT: no such file, open '/a/b'"))).toBe('That didn’t work. Try it again.');
  expect(silent(Error('ResizeObserver loop'))).toBeNull();
});
