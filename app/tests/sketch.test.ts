import { describe, expect, it, vi, afterEach } from 'vitest';
import { eyes, pick } from '../src/main/pick';
import { sketch, sketched, type Mark } from '../src/main/sketch';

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
    const about = sketched([mark(1)]);
    expect(about.iDrewOnTheApp).toContain('not part of the app');
    expect(about.marks).toEqual([{ box: { left: 0, top: 0, width: 2, height: 2 }, around: { label: 'Day', tag: 'button', selector: '#day' }, starts: null, ends: null }]);
    expect(about).not.toHaveProperty('note');
    expect(sketched(Array.from({ length: 12 }, (_, i) => mark(i)))).toHaveProperty('note');
  });
  // they go to the page as text, so a name from this file wouldn't be there
  it.each([['pick', pick], ['sketch', sketch], ['eyes', eyes]])('%s takes nothing along from its file', (_n, f) => {
    expect(f.toString()).not.toMatch(/__vi|import_|\bMOST\b/);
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
