import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bare, Wardrobe, type Page } from '../src/engine/wardrobe';
import { STYLES, type Mix } from '../src/shared/style';

const fog: Mix = { styles: ['fog'], blend: 0, shape: 0, letters: 0, far: 2 }, neon: Mix = { ...fog, styles: ['neon'] };
/** A page that keeps what is laid on it, as the browser does: a key counts only for the page it was given for. */
function pageOf() {
  let nth = 0, replaced = () => {}, ready = () => {};
  const on = new Map<string, string>(), its = { on, hangs: false, busy: false,
    // the app loads again: everything laid on it is gone
    load() { on.clear(); replaced(); ready(); },
  };
  const slow = <T,>(v: () => T) => (its.hangs ? new Promise<T>(() => {}) : Promise.resolve().then(v));
  const page: Page = {
    isDestroyed: () => false, busy: () => its.busy,
    insertCSS: (css) => slow(() => { const key = String(++nth); on.set(key, css); return key; }),
    removeInsertedCSS: (key) => slow(() => { on.delete(key); }),
    ask: <T,>(code: string) => slow(() => (code.includes('styleSheets') && code.includes('named') ? { rules: [{ around: [], selector: ':root', dark: false, named: [['--page', '#ffffff'], ['--ink', '#101010'], ['--soft', '#606060']].map(([name, hex]) => ({ name, hex, solid: 1, form: 'colour' })) }], shut: 0, dark: false } : code.includes('hard') ? { hard: [], onPicture: 0 } : 'same') as T),
    onReplaced: (run) => { replaced = run; }, onReady: (run) => { ready = run; },
  };
  return { its, wardrobe: new Wardrobe(page, () => STYLES, () => '') };
}
const soon = async <T,>(what: Promise<T>) => { await vi.advanceTimersByTimeAsync(3000); return what; };
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('a style on the running app', () => {
  it('goes off when the panel closes', async () => {
    const { its, wardrobe } = pageOf();
    await soon(wardrobe.wear(fog)); expect(its.on.size).toBe(1);
    await soon(wardrobe.wear(null)); expect(its.on.size).toBe(0);
  });
  it('stays on when the app loads again, once', async () => {
    const { its, wardrobe } = pageOf();
    await soon(wardrobe.wear(fog)); its.load(); await vi.advanceTimersByTimeAsync(500);
    expect(its.on.size).toBe(1);
    await soon(wardrobe.wear(null)); expect(its.on.size).toBe(0);
  });
  it('isn’t seen by a test, also not when the app loads meanwhile or another style is picked', async () => {
    const { its, wardrobe } = pageOf();
    await soon(wardrobe.wear(fog)); const css = [...its.on.values()][0];
    const again = await soon(wardrobe.off()); expect(its.on.size).toBe(0);
    its.load(); await vi.advanceTimersByTimeAsync(500); expect(its.on.size).toBe(0);
    const picked = wardrobe.wear(neon); await vi.advanceTimersByTimeAsync(3000); expect(its.on.size).toBe(0);
    await soon(again()); await soon(picked);
    expect(its.on.size).toBe(1); expect([...its.on.values()][0]).not.toBe(css);
  });
  it('waits for a test that began before the panel was open', async () => {
    const { its, wardrobe } = pageOf();
    its.busy = true;
    const picked = wardrobe.wear(fog); await vi.advanceTimersByTimeAsync(3000); expect(its.on.size).toBe(0);
    its.busy = false; await soon(picked); expect(its.on.size).toBe(1);
  });
  it('waits for everyone who looks, and stays off when it was closed meanwhile', async () => {
    const { its, wardrobe } = pageOf();
    await soon(wardrobe.wear(fog));
    const one = await soon(wardrobe.off()), two = await soon(wardrobe.off());
    await soon(one()); await soon(one()); expect(its.on.size).toBe(0);
    await soon(two()); expect(its.on.size).toBe(1);
    const three = await soon(wardrobe.off()); await soon(wardrobe.wear(null)); await soon(three()); expect(its.on.size).toBe(0);
  });
  it('holds nobody up when the app hangs, and comes back by itself after that', async () => {
    const { its, wardrobe } = pageOf();
    await soon(wardrobe.wear(fog)); its.hangs = true;
    let got: (() => Promise<void>) | null = null;
    void bare(() => wardrobe.off(), 1500).then((a) => { got = a; });
    await vi.advanceTimersByTimeAsync(1400); expect(got).toBeNull();
    await vi.advanceTimersByTimeAsync(200); expect(got).not.toBeNull();
    await got!();
  });
  it('puts a style back that came off too late', async () => {
    const again = vi.fn(() => Promise.resolve()), late = bare(() => new Promise((r) => { setTimeout(() => r(again), 4000); }), 1500);
    const done = await soon(late); await done(); expect(again).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000); expect(again).toHaveBeenCalledTimes(1);
  });
});
