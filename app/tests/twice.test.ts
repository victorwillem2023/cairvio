import { expect, it } from 'vitest';
import { silent, strays } from '../src/renderer/twice';

const first = { on: 'open the app', at: 1000, x: 700, y: 25 };
it('takes only the second half of a double click that lands on another button', () => {
  expect(strays(first, { ...first, on: 'checks', at: 1180 })).toBe(true);
  expect(strays(first, { ...first, at: 1180 })).toBe(false); // the same button decides for itself
  expect(strays(first, { ...first, on: 'checks', at: 1500 })).toBe(false);
  expect(strays(first, { ...first, on: 'checks', at: 1180, x: 740 })).toBe(false);
  expect(strays({ ...first, on: null }, { ...first, at: 1180 })).toBe(false);
  expect(strays(null, first)).toBe(false);
});

it('says why a button didn’t work, without what only a program understands', () => {
  expect(silent(Error("Error invoking remote method 'terminal': Error: Pi isn’t on this computer anymore."))).toBe('Pi isn’t on this computer anymore.');
  expect(silent(Error("Error invoking remote method 'x': TypeError: Cannot read properties of undefined (reading 'a')"))).toBe('That didn’t work. Try it again.');
  expect(silent(Error("Error invoking remote method 'x': Error: ENOENT: no such file, open '/a/b'"))).toBe('That didn’t work. Try it again.');
  expect(silent(Error('ResizeObserver loop'))).toBeNull();
});
