import { describe, expect, it } from 'vitest';
import { answered, heard, type Side } from '../src/renderer/side';
import type { PhoneState } from '../src/shared/phone';

const state: PhoneState = { url: 'http://192.168.1.4:5000/__cairvio/in/abc', phone: null, events: [], errors: 0 };
const on: Side = { is: 'phone', opened: { ok: true, state } };
const waits: Side = { is: 'phone', opened: null };
const inside: Side = { is: 'inside' };

describe('one panel beside the app', () => {
  it('shows the phone once its answer is there', () => {
    expect(answered(waits, waits, { ok: true, state })).toEqual(on);
  });
  it('leaves what was opened meanwhile, and what was closed stays closed', () => {
    expect(answered(inside, waits, { ok: true, state })).toBe(inside);
    expect(answered(null, waits, { ok: true, state })).toBe(null);
  });
  it('an old answer does not take the place of a new press', () => {
    const again: Side = { is: 'phone', opened: null };
    expect(answered(again, waits, { ok: false, why: 'failed' })).toBe(again);
  });
  it('late news of the phone never opens its panel over another one', () => {
    expect(heard(inside, state)).toBe(inside);
    expect(heard(inside, null)).toBe(inside);
    expect(heard(null, state)).toBe(null);
    // the door of the phone shuts to make room for that of the app file
    const apk: Side = { is: 'apk' };
    expect(heard(apk, null)).toBe(apk);
  });
  it('goes away when the program shut the door, but a refusal stays to be read', () => {
    const refused: Side = { is: 'phone', opened: { ok: false, why: 'no-network' } };
    expect(heard(on, null)).toBe(null);
    expect(heard(waits, null)).toBe(waits);
    expect(heard(refused, null)).toBe(refused);
  });
});
