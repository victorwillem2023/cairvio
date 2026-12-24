import { describe, expect, it, vi, afterEach } from 'vitest';
import { eyes, pick } from '../src/main/pick';
import { sketch, sketched, type Mark, type Step } from '../src/main/sketch';

interface Fake { tagName: string; innerText?: string; color?: string; image?: string; button?: true }
const page = (...stack: Fake[]) => {
  vi.stubGlobal('document', { elementsFromPoint: () => stack.map((f) => ({ innerText: '', ...f, closest: () => (f.button ? {} : null) })) });
  vi.stubGlobal('getComputedStyle', (el: Fake) => ({ backgroundColor: el.color ?? 'rgba(0, 0, 0, 0)', backgroundImage: el.image ?? 'none' }));
  return (eyes().at(5, 5) as unknown as Fake | null)?.tagName;
};
afterEach(() => { vi.unstubAllGlobals(); });

describe('what lies at a spot in the app', () => {
  const canvas = { tagName: 'CANVAS' }, layer = { tagName: 'DIV' };
  it('sees through an empty layer that catches the mouse of a 3D view', () => { expect(page(layer, layer, canvas, layer)).toBe('CANVAS'); });
  it.each([
    ['words', { tagName: 'P', innerText: 'Ceiling' }], ['a colored card', { tagName: 'DIV', color: 'rgb(255, 255, 255)' }],
    ['a half see-through card', { tagName: 'DIV', color: 'rgba(0, 0, 0, 0.5)' }], ['a picture as a background', { tagName: 'DIV', image: 'url(a.png)' }],
    ['a button without words', { tagName: 'BUTTON' }], ['an icon in a button', { tagName: 'SPAN', button: true }],
  ] as [string, Fake][])('keeps %s that lies over it', (_n, top) => { expect(page(top, canvas)).toBe(top.tagName); });
  it('gives the top one where nothing is drawn, and nothing beside the page', () => { expect(page(layer, { tagName: 'MAIN' })).toBe('DIV'); expect(page()).toBeUndefined(); });
});

describe('drawing on the app', () => {
  const mark = (n: number): Mark => ({ x: n, y: 1, box: { left: 0, top: 0, width: 2, height: 2 }, around: { label: 'Day', tag: 'button', selector: '#day' }, starts: null, ends: null });
  it('tells the agent that the lines are not part of the app', () => {
    const about = sketched([{ page: 'http://127.0.0.1/a', marks: [mark(1)] }]);
    expect(about.iDrewOnTheApp).toContain('not part of the app');
    expect(about).toMatchObject({ page: 'http://127.0.0.1/a', marks: [{ box: { left: 0, top: 0, width: 2, height: 2 }, around: { label: 'Day', tag: 'button', selector: '#day' }, starts: null, ends: null }] });
    expect(about).not.toHaveProperty('note');
    expect(about).not.toHaveProperty('careful');
    expect(sketched([{ marks: Array.from({ length: 12 }, (_, i) => mark(i)) }])).toHaveProperty('note');
    expect(sketched([{ marks: [mark(1)], moved: true }])).toHaveProperty('careful');
  });
  it('keeps the lines of each view with the picture they are in', () => {
    const about = sketched([{ picture: '-view-1.jpg', marks: [mark(1)] }, { picture: '.png', marks: [mark(2), mark(3)] }]);
    expect(about).not.toHaveProperty('marks');
    expect(about).toMatchObject({ views: [{ picture: '-view-1.jpg', marks: [{}] }, { picture: '.png', marks: [{}, {}] }] });
  });
  // they go to the page as text, so a name from this file wouldn't be there
  it.each([['pick', pick], ['sketch', sketch], ['eyes', eyes]])('%s takes nothing along from its file', (_n, f) => {
    expect(f.toString()).not.toMatch(/__vi|import_|\bMOST\b/);
  });
});

describe('turning the app while drawing on it', () => {
  /** A page with one thing in it, and what reaches the app. */
  const start = ({ iframe = false } = {}) => {
    const on = new Map<string, Set<(e: unknown) => void>>(), app: string[] = [], frames: (() => void)[] = [];
    const sheet = { style: {} as Record<string, string>, here: true, getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }), remove() { this.here = false; } };
    const win: Record<string, any> = { innerWidth: 1280, innerHeight: 800, addEventListener: (n: string, f: (e: unknown) => void) => { on.set(n, (on.get(n) ?? new Set()).add(f)); }, removeEventListener: (n: string, f: (e: unknown) => void) => { on.get(n)?.delete(f); } };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { createElement: () => sheet, querySelectorAll: (q: string) => (iframe && q === 'iframe' ? [{}] : []), documentElement: { append: () => undefined }, body: null });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    sketch({ at: () => null, label: () => '', selector: () => '' });
    const fire = (n: string, e: object = {}) => { let eaten = false; const ev = { button: 0, clientX: 0, clientY: 0, ...e, preventDefault: () => undefined, stopImmediatePropagation: () => { eaten = true; } }; for (const f of [...(on.get(n) ?? [])]) f(ev); if (!eaten) app.push(n); };
    const line = (x: number) => { fire('pointerdown', { clientX: x, clientY: x }); fire('pointermove', { clientX: x + 10, clientY: x }); fire('pointerup'); };
    const drawn = () => { while (frames.length) frames.shift()!(); };
    return { win, sheet, app, fire, line, drawn, pick: win.cairvioPick as { next(): Promise<Step>; free(): void; turn(): void; undo(): void; done(): void; stop(): void } };
  };
  const drag = (p: ReturnType<typeof start>) => { p.fire('pointerdown'); p.fire('pointermove'); p.fire('pointerup'); };
  const settle = () => new Promise((r) => setTimeout(r, 2));

  it('gives the app nothing while there is drawn, not even the keys that walk', () => {
    const p = start();
    p.line(5); p.fire('wheel'); p.fire('keydown', { key: 'w' }); p.fire('keydown', { key: 'ArrowLeft' });
    expect(p.app).toEqual([]);
  });
  it('holds the app still until the lines have their picture, and then lets it turn', async () => {
    const p = start();
    p.line(5); p.pick.turn(); p.drawn();
    drag(p);
    expect(p.app).toEqual([]);
    expect(await p.pick.next()).toMatchObject({ is: 'turn', kept: 0, marks: [{ box: { left: 5, width: 10 } }] });
    p.pick.free();
    drag(p);
    expect(p.app).toEqual(['pointerdown', 'pointermove', 'pointerup']);
    expect(await p.pick.next()).toEqual({ is: 'kept', kept: 1 });
    await settle();
    p.pick.turn();
    expect(await p.pick.next()).toEqual({ is: 'draw', kept: 1 });
    p.line(50); p.pick.done(); p.drawn();
    const end = await p.pick.next();
    expect(end).toMatchObject({ is: 'done', kept: 1, marks: [{ box: { left: 50 } }] });
    expect((end as { marks: Mark[] }).marks).toHaveLength(1);
  });
  it('leaves the lines where they are when nothing was turned', async () => {
    const p = start();
    p.line(5); p.fire('keydown', { key: ' ' }); p.drawn();
    expect(await p.pick.next()).toMatchObject({ is: 'turn' });
    p.pick.free(); p.fire('keyup', { key: ' ' });
    expect(await p.pick.next()).toEqual({ is: 'draw', kept: 0 });
    p.pick.done(); p.drawn();
    expect(await p.pick.next()).toMatchObject({ is: 'done', kept: 0, marks: [{}] });
  });
  it('keeps a view once the bare mouse went over the app, or when a frame in it can have moved', async () => {
    const p = start();
    p.line(5); p.pick.turn(); p.drawn(); await p.pick.next(); p.pick.free(); p.fire('pointermove');
    expect(await p.pick.next()).toEqual({ is: 'kept', kept: 1 });
    const q = start({ iframe: true });
    q.line(5); q.pick.turn(); q.drawn(); await q.pick.next(); q.pick.free();
    expect(await q.pick.next()).toEqual({ is: 'kept', kept: 1 });
  });
  it('gives a drawing once when Done comes while its picture is being taken', async () => {
    const p = start();
    p.line(5); p.pick.turn(); p.drawn(); await p.pick.next();
    p.pick.done(); p.pick.free(); p.drawn();
    expect(await p.pick.next()).toMatchObject({ is: 'done', kept: 0, marks: [{}] });
  });
  it('lets the app hear that the mouse was let go before it draws again', async () => {
    const p = start();
    p.fire('keydown', { key: ' ' }); p.drawn(); await p.pick.next(); p.pick.free();
    p.fire('pointerdown'); p.fire('keyup', { key: ' ' }); p.fire('pointermove'); p.fire('pointerup'); p.fire('click');
    expect(p.app).toEqual(['pointerdown', 'pointermove', 'pointerup', 'click']);
    await settle();
    expect(await p.pick.next()).toEqual({ is: 'draw', kept: 0 });
    p.line(5);
    expect(p.app).toHaveLength(4);
  });
  it('takes the last view back once there are no lines on this one', async () => {
    const p = start();
    p.line(5); p.pick.turn(); p.drawn(); await p.pick.next(); p.pick.free(); p.fire('wheel'); await p.pick.next();
    p.pick.undo();
    expect(await p.pick.next()).toEqual({ is: 'kept', kept: 0 });
    p.pick.done();
    expect(await p.pick.next()).toEqual({ is: 'stop', kept: 0 });
    expect(p.sheet.here).toBe(false);
  });
  it('says so when the size of the app changes under the lines', async () => {
    const p = start();
    p.win.innerHeight = 700; p.fire('resize');
    p.line(5); p.win.innerHeight = 750; p.fire('resize');
    expect(await p.pick.next()).toEqual({ is: 'moved', kept: 0 });
  });
});

describe('a menu beside the live app', async () => {
  vi.stubGlobal('window', { cairvio: {} });
  const { besideApp } = await import('../src/renderer/room');
  const app = { left: 600, right: 1500 };
  it.each([
    ['stays where it is beside it', { left: 200, right: 580 }, { by: 0, over: false }],
    ['moves aside', { left: 500, right: 710 }, { by: 118, over: false }],
    ['gets narrower when it is too wide', { left: 60, right: 700 }, { by: 52, wide: 584, over: false }],
    ['stays at the other side of the app', { left: 1500, right: 1700 }, { by: 0, over: false }],
  ])('%s', (_n, menu, to) => { expect(besideApp(menu, app)).toEqual(to); });
  it('lets the app step back when there is no room beside it', () => { expect(besideApp({ left: 60, right: 460 }, { left: 200, right: 900 })).toEqual({ by: 0, over: true }); });
});
