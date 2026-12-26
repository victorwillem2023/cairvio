import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { apart } from '../src/engine/apart';
import { lost } from '../src/engine/better';
import { clean, drawPrompt, type Drawer, type DrawWork } from '../src/engine/draw';
import { drawWords } from '../src/engine/draw-words';
import { alone, besideScripts, isLive, locked } from '../src/engine/own-script';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { pressing } from '../src/engine/press';
import { Starts } from '../src/engine/starting';
import { feelFor, feelSaid, feelsFor, lookApart, readFeel, withFeel } from '../src/shared/feel';
import type { Start } from '../src/shared/types';

(globalThis as { window?: unknown }).window = { cairvio: {} };
const { AskFeel } = await import('../src/renderer/AskFeel');

const start = (over: Partial<Start> = {}) => ({ id: 's', at: 1, words: 'booky, my accounting in one place', name: '', wishes: null, answers: { who: 'me', where: 'both', offline: 'no', first: 'The month' }, ...over }) as Start;

test('what sort of design they want is kept as only what can be in it', () => {
  expect(feelFor(start(), { kinds: ['dramatic', 'nonsense', 'calm', 'warm'], words: '  epic  ' })).toEqual({ kinds: ['calm', 'dramatic'], words: 'epic' });
  expect(feelFor(start(), { kinds: 'calm' as never })).toEqual({ kinds: [] });
  expect(feelFor(start(), null)).toBeUndefined();
  expect(() => feelFor(start({ taste: {} as never }), { kinds: [] })).toThrow('chosen already');
  expect(() => feelFor(start({ path: '/x' }), null)).toThrow('drawn from this');
  expect(feelsFor(start({ words: 'a game about a lighthouse' })).map((k) => k.id)).toContain('cosy');
  expect([feelSaid({ kinds: [] }), feelSaid({ kinds: ['calm'], words: 'epic' })]).toEqual(['Surprise me', 'Calm and minimal, “epic”']);
});

test('their words about the look reach who draws on their own, and before any taste', () => {
  const words = drawWords(start({ feel: { kinds: ['calm'], words: 'epic and minimalist' }, look: 'and no blue' }));
  expect(lookApart(words).look).toMatch(/^Calm and minimal: .*\nepic and minimalist\nand no blue$/);
  const ask = (only: 'A' | 'C', w = words) => drawPrompt({ shape: 'screen', words: w, notes: [], three: true, looks: [], only });
  expect(ask('C')).toMatch(/<look>\nCalm and minimal[\s\S]*epic and minimalist[\s\S]*<\/look>[\s\S]*under letter C/);
  expect(ask('C').split('epic and minimalist')).toHaveLength(2);
  expect(ask('A', drawWords(start({ feel: { kinds: [] } })))).toContain('They leave the look to you');
});

const LIVE = '<!doctype html><html><head><script src="https://x.example/a.js"></script><link href="x"></head><body><b>1</b><script>const t = "<iframe>"; if (a<base && b>0) t.replace(/x/, "$&");</script></body></html>';
test('a page keeps its own script and nothing from elsewhere', () => {
  const kept = clean(LIVE, undefined, true);
  expect(kept).toContain('const t = "<iframe>"; if (a<base && b>0) t.replace(/x/, "$&");');
  expect(kept).not.toMatch(/x\.example|<link/);
  expect([isLive(LIVE), isLive(clean(LIVE)), isLive('<script data-touch nonce="x">1</script><b>')]).toEqual([true, false, false]);
  expect(besideScripts('<!--script-0--><script>1</script>', (p) => p)).toBe('<script>1</script>');
  // a number that only stands in the script was never on the screen
  expect(lost('<b>12</b><script>const a = 77</script>', '<b>12</b>')).toEqual([]);
});

const work = (over: Partial<DrawWork> = {}) => ({ looks: [], three: true, words: 'An app', stop: new AbortController(), doing: () => {}, show: async () => [], ...over }) as unknown as DrawWork;
test('three agents each draw one look, and one that fails leaves the others', async () => {
  const seen: string[] = [], shown: string[] = [];
  const draw: Drawer = async (w) => { seen.push(w.only!); if (w.only === 'B') throw Error('No drawing came out of it.'); await w.show({ letter: w.only! } as never); };
  await expect(apart(draw)(work({ show: async (s) => { shown.push(s.letter); return []; } }))).rejects.toThrow('No drawing');
  expect([seen.sort(), shown.sort()]).toEqual([['A', 'B', 'C'], ['A', 'C']]);
  const whole = vi.fn<Drawer>(async () => {});
  await apart(whole)(work({ looks: undefined }));
  await apart(whole)(work({ engine: {} as never }));
  expect(whole.mock.calls.map(([w]) => w.only)).toEqual([undefined, undefined]);
});

test('a game in an engine also gets one design from the board, in four moments, and three looks without it', async () => {
  const engine = { scenes: [], picture: async () => { throw Error('no'); } }, seen: (string | undefined)[] = [], draw: Drawer = async (w) => { seen.push(w.only); };
  const words = drawWords(start({ words: 'a game about a lighthouse', feel: { kinds: ['epic'], ideas: ['The lamp wakes it: rain falls only in your light'] } }));
  await apart(draw)(work({ engine, words } as never));
  await apart(draw)(work({ engine, words: 'a game' } as never));
  expect(seen).toEqual(['A', undefined]);
  const p = drawPrompt({ shape: 'screen', words, notes: [], three: true, looks: [], only: 'A', engine } as never);
  for (const s of ['The lamp wakes it', 'four moments', 'made in Godot', 'under letter A', 'addEventListener']) expect(p).toContain(s);
  expect(p).not.toMatch(/three times, A, B and C|No scripts, no links/);
  expect(drawPrompt({ shape: 'screen', words: 'a game', notes: [], three: true, looks: [], engine } as never)).toContain('three times, A, B and C');
});

test('an agent presses its own drawing and hears what went wrong', async () => {
  const press = vi.fn(async () => ({ shot: { data: 'AA', mimeType: 'image/jpeg' }, wrong: ['“Late” is not on the page now.'] }));
  const t = pressing(press, (l) => { if (l !== 'A') throw Error('Use "show" first.'); }, () => {});
  const said = await t.handler({ letter: 'A', parts: ['June', 'Late'], phone: true, film: undefined }, {});
  expect(press).toHaveBeenCalledWith('A', ['June', 'Late'], true, undefined);
  expect(JSON.stringify(said)).toMatch(/“June”, then “Late”[\s\S]*not on the page now/);
  expect(await t.handler({ letter: 'B', parts: [], phone: undefined, film: undefined }, {})).toMatchObject({ isError: true });
  expect(JSON.stringify(await t.handler({ letter: 'A', parts: [], phone: undefined, film: 'scroll' }, {}))).toContain('nine moments of it, from top to bottom');
  expect(press).toHaveBeenLastCalledWith('A', [], false, 'scroll');
});

test('a script of a look only runs with every way out taken away', () => {
  const { page, rule } = locked('<body><script>go()</script><script type="module">b()</script><script type="application/json">{"a":1}</script></body>');
  expect(page.match(/delete window\[n\]/g)).toHaveLength(2);
  expect(page).toContain('<script type="application/json">{"a":1}</script>');
  expect(rule.match(/'sha256-/g)).toHaveLength(2);
  expect(rule).not.toContain('unsafe');
  expect(alone('<body><script>go()</script></body>')).toBe('<body><script type="text/plain" data-was="its script">go()</script></body>');
  expect(alone('<body>x</body>')).toBe('<body>x</body>');
});

test('one that takes too long ends alone, and it is said why', async () => {
  const said: string[] = [], draw: Drawer = async (w) => { if (w.only === 'A') { w.stop.abort(); return; } await new Promise((r) => setTimeout(r, 5)); if (w.stop.signal.aborted) throw Error('all of them ended'); };
  await expect(apart(draw)(work({ doing: (d) => said.push(d) }))).rejects.toThrow('It took too long.');
  expect(said.at(-1)).toMatch(/^One look didn’t work out, the others go on\. 2 of 3 looks are finished/);
});

test('another sort of design leaves behind what was said about the last one', () => {
  expect(withFeel(start({ look: 'dark', feel: { kinds: ['dramatic'] } }), { kinds: ['calm'] })).toMatchObject({ feel: { kinds: ['calm'] } });
  expect(withFeel(start({ look: 'dark' }), { kinds: ['calm'] })).not.toHaveProperty('look');
});

test('flipping between game and app ignores stale feels in AskFeel and clears stale submitted feels', async () => {
  const s = start({
    words: 'A cosy farming sim',
    heard: { kind: 'game', says: 'A cosy farming sim', told: {}, skip: [], asks: [] },
    answers: { kind: 'app', who: 'me', where: 'computer', offline: 'no', first: 'Track crops' },
  });
  const draft = { kinds: ['cosy', 'pixel'] };
  const html = renderToStaticMarkup(createElement(AskFeel, {
    s, draft, drawn: false,
    onDraft: () => undefined, onAnswer: () => undefined, onBoard: () => undefined,
  }));
  const choices = html.slice(html.lastIndexOf('<div class="choices">'));
  expect(html).not.toContain('aria-pressed="true"');
  expect(readFeel(s, draft)).toEqual({ kinds: [] });
  expect(choices).toContain('disabled="">This is what I want');

  const dir = mkdtempSync(join(tmpdir(), 'cairvio-feel-'));
  try {
    const all = new Starts(join(dir, 'starts.json'), {
      hear: async () => ({ kind: 'game', says: 'A cosy farming sim', told: {}, skip: [], asks: [] }),
      think: practiceThinker(0), maker: practiceMaker(),
      first: {} as never, draw: {} as never, place: async () => undefined, made: () => undefined, changed: () => undefined,
    });
    await all.heard.soon('A cosy farming sim');
    const id = all.begin('A cosy farming sim');
    await all.feel(id, { kinds: ['cosy', 'pixel'] });
    expect(all.get(id).feel).toEqual({ kinds: ['cosy', 'pixel'] });
    all.answer(id, 'kind', 'app');
    expect(all.get(id).feel).toBeUndefined();
    expect(drawWords(all.get(id))).not.toContain('Cosy and warm');

    // words of their own stay even when incompatible kinds are dropped
    all.answer(id, 'kind', 'game');
    await all.feel(id, { kinds: ['cosy'], words: 'warm wood' });
    all.answer(id, 'kind', 'app');
    expect(all.get(id).feel).toEqual({ kinds: [], words: 'warm wood' });

    // offline starts (no AI reading) still clear incompatible feels when words flip via say() or board()
    const offline = new Starts(join(dir, 'offline.json'), {
      think: practiceThinker(0), maker: practiceMaker(),
      first: {} as never, draw: {} as never, place: async () => undefined, made: () => undefined, changed: () => undefined,
    });
    const o1 = offline.begin('birds');
    await offline.feel(o1, { kinds: ['calm'] });
    await offline.say(o1, 'Make it a platformer game');
    expect(offline.get(o1).feel).toBeUndefined();
    expect(drawWords(offline.get(o1))).not.toContain('Calm and minimal');

    const o2 = offline.begin('a platformer game');
    await offline.feel(o2, { kinds: ['cosy'] });
    offline.board(o2, 'An app that tracks scores', { key: 'b1', said: [], kept: [], gone: [] });
    expect(offline.get(o2).feel).toBeUndefined();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
