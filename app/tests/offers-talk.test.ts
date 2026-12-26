import { describe, expect, test } from 'vitest';
import { ACTIONS } from '../src/shared/actions';
import { exactly } from '../src/shared/exact';
import { filled, meantBy, promptOf, RULES } from '../src/shared/meaning';
import { makeRegister, MOST_SHOWN, type Offer } from '../src/shared/offers';
import type { Do, Scene } from '../src/shared/spoken';
import { next, weighed, type Asks } from '../src/shared/talking';
import { offers, startPrograms, withOffers } from '../src/renderer/offers';
import { answersFor, asksSure, hardHint } from '../src/renderer/spoken-answers';

const base: Scene = {
  things: [{ id: 'harbour', name: 'Harbour' }, { id: 'mark 7', name: 'boat', sort: 'mark', kind: 'drawing' }],
  places: [{ id: 'studio', name: 'Studio' }],
  roles: [{ id: 'maker', name: 'Maker' }],
  picked: ['harbour'],
  last: ['mark 7'],
};

const recolour: Offer = {
  name: 'recolour',
  description: 'Gives a drawing or part another colour.',
  inputSchema: {
    type: 'object',
    properties: {
      target: { type: 'string', 'x-is': 'thing' },
      colour: { type: 'string' },
      also: { type: 'array', items: { type: 'string', 'x-is': 'thing' } },
    },
    required: ['target', 'colour'],
  },
};

const publish: Offer = {
  name: 'publish',
  description: 'Puts the project online.',
  asks: 'publish',
  inputSchema: { type: 'object', properties: { place: { type: 'string', 'x-is': 'place' } }, required: ['place'] },
};

const radioTune: Offer = {
  name: 'tune',
  description: 'Plays another station.',
  annotations: { destructiveHint: false },
  inputSchema: { type: 'object', properties: { station: { type: 'string', enum: ['jazz', 'rain'] } }, required: ['station'] },
};

const radioWipe: Offer = {
  name: 'wipe',
  description: 'Erases all saved presets.',
  annotations: { destructiveHint: true },
  inputSchema: { type: 'object', properties: {}, required: [] },
};

const radioSlow: Offer = {
  name: 'scan',
  description: 'Scans the whole dial.',
  cost: 'takes a minute',
  inputSchema: { type: 'object', properties: {}, required: [] },
};

describe('offers wired into voice talk', () => {
  test('RULES mentions dotted offer names and promptOf includes offers and hidden programs', () => {
    expect(RULES).toMatch(/dot in its name/i);
    const reg = makeRegister();
    reg.put({ owner: 'board', list: () => [recolour], run: () => ({ say: 'ok' }) }, { from: 'cairvio' });
    reg.put({ owner: 'radio', about: 'a radio', list: () => [radioTune], run: () => ({ say: 'ok' }) }, { from: 'program', trusted: true });
    const big = Array.from({ length: MOST_SHOWN + 1 }, (_, i): Offer => ({
      name: `tool_${i}`, description: `Does step ${i}.`, inputSchema: { type: 'object', properties: {}, required: [] },
    }));
    reg.put({ owner: 'blender', about: '3D editor', list: () => big, run: () => ({ say: 'ok' }) }, { from: 'program', trusted: true });

    const s = withOffers(base, [], 'play jazz', reg);
    const prompt = promptOf('play jazz', s, []);
    expect(prompt).toContain('board.recolour {target: thing, colour: text, also?: things}');
    expect(prompt).toContain('radio.tune {station: "jazz"|"rain"}');
    expect(prompt).toContain('blender (3D editor), 13 actions');
    expect(prompt).not.toContain('blender.tool_0');

    // Naming the program in the current sentence or the previous turn reveals its offers
    const sNow = withOffers(base, [], 'use blender', reg);
    expect(promptOf('use blender', sNow, [])).toContain('blender.tool_0');
    const sPrev = withOffers(base, [{ said: 'open blender please', came: 'Done.' }], 'run step one', reg);
    expect(promptOf('run step one', sPrev, [])).toContain('blender.tool_0');

    // Without offers or hidden programs, promptOf omits the offers block
    expect(promptOf('hello', base, [])).not.toContain('More actions for this moment');
  });

  test('meantBy accepts dotted offers, maps short ids back only in idFields, and rejects bare use or bad fields', () => {
    expect(ACTIONS.use).toBe(null);
    const reg = makeRegister();
    reg.put({ owner: 'board', list: () => [recolour, publish], run: () => ({ say: 'ok' }) }, { from: 'cairvio' });
    reg.put({ owner: 'radio', list: () => [radioTune], run: () => ({ say: 'ok' }) }, { from: 'program', trusted: true });
    const s = withOffers(base, [], '', reg);

    // Short ids in target and also map back to real ids; non-id text field holding "t1" is NOT corrupted
    const ok = meantBy(JSON.stringify({
      do: [
        { do: 'board.recolour', target: 't1', colour: 't1', also: ['t1', 't2'] },
        { do: 'board.publish', place: 'g1' },
        { do: 'radio.tune', station: 'rain' },
      ],
    }), s);
    expect(ok.not).toEqual([]);
    expect(ok.do).toEqual([
      { do: 'use', name: 'board.recolour', fields: { target: 'harbour', colour: 't1', also: ['harbour', 'mark 7'] } },
      { do: 'use', name: 'board.publish', fields: { place: 'studio' } },
      { do: 'use', name: 'radio.tune', fields: { station: 'rain' } },
    ]);

    // Earlier step "$1" works inside a dotted offer's thing field
    const chained = meantBy(JSON.stringify({
      do: [
        { do: 'draw', text: 'a lighthouse' },
        { do: 'board.recolour', target: '$1', colour: 'blue' },
      ],
    }), s);
    expect(chained.do[1]).toEqual({ do: 'use', name: 'board.recolour', fields: { target: '$1', colour: 'blue' } });
    expect(filled(chained.do[1]!, ['mark 99'])).toEqual({ do: 'use', name: 'board.recolour', fields: { target: 'mark 99', colour: 'blue' } });

    // Bare "use" and unknown dotted names are rejected
    const bad = meantBy(JSON.stringify({
      do: [
        { do: 'use', name: 'radio.tune', fields: { station: 'jazz' } },
        { do: 'radio.unknown' },
        { do: 'radio.tune', station: 'rock' },
        // Invalid optional field stops the whole order (stricter than taken())
        { do: 'board.recolour', target: 't1', colour: 'red', also: ['t99'] },
      ],
    }), s);
    expect(bad.do).toEqual([]);
    expect(bad.not.length).toBeGreaterThanOrEqual(2);
  });

  test('weigh enforces free, ask, and hard care levels on offers and never weakens safety', () => {
    const reg = makeRegister();
    const askFirst: Offer = { name: 'slow', description: 'Starts a new project.', asks: 'first', inputSchema: { type: 'object', properties: {}, required: [] } };
    const rmOffer: Offer = { name: 'purge', description: 'Removes old drafts.', asks: 'remove', inputSchema: { type: 'object', properties: {}, required: [] } };
    reg.put({ owner: 'board', list: () => [recolour, askFirst, rmOffer, publish], run: () => ({ say: 'ok' }) }, { from: 'cairvio' });
    reg.put({ owner: 'radio', list: () => [radioTune, radioWipe, radioSlow], run: () => ({ say: 'ok' }) }, { from: 'program', trusted: true });
    reg.put({ owner: 'stranger', list: () => [radioTune], run: () => ({ say: 'ok' }) }, { from: 'program', trusted: false });
    const s = withOffers(base, [], '', reg);

    // free: Cairvio offer without asks, and trusted program with destructiveHint: false
    expect(weighed([{ do: 'use', name: 'board.recolour', fields: { target: 'harbour', colour: 'blue' } }], s)).toMatchObject({ then: 'do' });
    expect(weighed([{ do: 'use', name: 'radio.tune', fields: { station: 'jazz' } }], s)).toMatchObject({ then: 'do' });

    // ask (hard: false): asks: 'first', program without hints, or untrusted program
    for (const name of ['board.slow', 'radio.scan', 'stranger.tune']) {
      const w = weighed([{ do: 'use', name, fields: {} }], s);
      expect(w, name).toMatchObject({ then: 'ask', asks: { ask: 'sure', hard: false } });
      if (w.then === 'ask') expect(next('yes', s, w.asks)).toMatchObject({ then: 'do' });
    }

    // hard (hard: true): asks remove/publish, destructiveHint: true, or missing/unknown offer
    for (const name of ['board.purge', 'board.publish', 'radio.wipe', 'missing.thing']) {
      const w = weighed([{ do: 'use', name, fields: {} }], s);
      expect(w, name).toMatchObject({ then: 'ask', asks: { ask: 'sure', hard: true } });
      if (w.then === 'ask') {
        // Bare "yes" is NOT enough for hard confirmations
        expect(next('yes', s, w.asks)).toMatchObject({ then: 'ask', asks: { ask: 'sure', hard: true } });
        // Explicit "yes, delete it" / "yes, press it" works
        expect(next('yes, delete it', s, w.asks)).toMatchObject({ then: 'do' });
      }
    }

    // asksSure produces clear plain-English confirmation questions for offers
    expect(asksSure([{ do: 'use', name: 'radio.scan', fields: {} }], String, [], () => 'thing', s.offers)).toBe('Let radio do “scan”? (takes a minute)');
    expect(asksSure([{ do: 'use', name: 'radio.wipe', fields: {} }], String, [], () => 'thing', s.offers)).toBe('Let radio do “wipe”?');
    expect(asksSure([{ do: 'use', name: 'board.slow', fields: {} }], String, [], () => 'thing', s.offers)).toBe('Starts a new project?');
    expect(asksSure([{ do: 'use', name: 'missing.thing', fields: {} }], String, [], () => 'thing', s.offers)).toBe('Do “missing.thing”?');
  });

  test('withOffers + register run executes offers with kind filtering, made id, and undo', async () => {
    const reg = makeRegister();
    const calls: unknown[] = [];
    let undone = false;
    reg.put({
      owner: 'art',
      list: () => [{
        name: 'glow',
        description: 'Adds a glow to a drawing.',
        on: ['drawing'],
        inputSchema: { type: 'object', properties: { on: { type: 'string', 'x-is': 'thing' } }, required: ['on'] },
      }],
      run: (name, fields) => { calls.push([name, fields]); return { say: 'Added a glow', made: 'mark 7', undo: () => { undone = true; } }; },
    }, { from: 'cairvio' });

    // Only shown when a drawing is picked or last
    const noDrawing: Scene = { ...base, picked: ['harbour'], last: [] };
    expect(withOffers(noDrawing, [], '', reg).offers).toBeUndefined();

    const s = withOffers(base, [], '', reg);
    expect(s.offers?.map((o) => o.full)).toEqual(['art.glow']);
    const m = meantBy(JSON.stringify({ do: [{ do: 'art.glow', on: 't2' }] }), s);
    expect(m.do).toEqual([{ do: 'use', name: 'art.glow', fields: { on: 'mark 7' } }]);
    const u = m.do[0]!;
    if (u.do !== 'use') throw Error('expected use');
    const done = await reg.run(u.name, u.fields, s);
    expect(done).toMatchObject({ say: 'Added a glow', made: 'mark 7' });
    expect(calls).toEqual([['glow', { on: 'mark 7' }]]);
    await done.undo?.();
    expect(undone).toBe(true);
  });

  test('startPrograms never links before listening starts, and always closes when stopped or stopped mid-load', async () => {
    const started: string[] = [], closed: string[] = [];
    // Listening off or empty project: never links
    startPrograms(false, '/game', async (p) => { started.push(p); return () => closed.push(p); })();
    startPrograms(true, '', async (p) => { started.push(p); return () => closed.push(p); })();
    expect(started).toEqual([]);

    // Listening on, then stopped after link resolves
    const stop1 = startPrograms(true, '/game', async (p) => { started.push(p); return () => closed.push(p); });
    await new Promise((r) => setTimeout(r, 0));
    expect(started).toEqual(['/game']);
    expect(closed).toEqual([]);
    stop1();
    expect(closed).toEqual(['/game']);

    // Stopped BEFORE link resolves: still closes as soon as it resolves
    let finish!: (close: () => void) => void;
    const stop2 = startPrograms(true, '/other', (p) => { started.push(p); return new Promise((r) => { finish = r; }); });
    await Promise.resolve();
    stop2();
    finish(() => closed.push('/other'));
    await new Promise((r) => setTimeout(r, 0));
    expect(closed).toEqual(['/game', '/other']);

    // Failed link does not reject unhandled
    const stop3 = startPrograms(true, '/broken', async () => { throw Error('offline'); });
    await new Promise((r) => setTimeout(r, 0));
    stop3();
  });

  test('hardHint matches exact.ts and spoken.ts for every hard action without weakening bare yes or do it', () => {
    const cases: Do[] = [
      { do: 'drop', on: 'harbour' },
      { do: 'send' },
      { do: 'press', on: 'b1' },
      { do: 'use', name: 'radio.wipe', fields: {} },
    ];
    for (const d of cases) {
      const asks: Asks = { ask: 'sure', all: [d], hard: true };
      const hint = hardHint(asks.all);
      expect(exactly(hint, asks), `${d.do}: ${hint}`).toEqual({ is: 'yes', sure: true });
      expect(next(hint, base, asks), `${d.do}: ${hint}`).toEqual({ then: 'do', all: [d] });
      // Bare yes / do it / yes do it remain rejected for hard confirmations
      for (const weak of ['Yes', 'Do it', 'Yes, do it']) {
        expect(exactly(weak, asks), `${d.do}: ${weak}`).toEqual({ is: 'yes', sure: false });
        expect(next(weak, base, asks), `${d.do}: ${weak}`).toEqual({ then: 'ask', asks });
      }
    }
  });

  test('startPrograms serializes rapid ON -> OFF -> ON so a late earlier link never closes the newer active session', async () => {
    const events: string[] = [];
    let resolve1!: (close: () => void) => void;
    const stop1 = startPrograms(true, '/race', () => {
      events.push('link1');
      return new Promise((r) => { resolve1 = r; });
    });
    await Promise.resolve();
    expect(events).toEqual(['link1']);

    // Rapid OFF1 -> ON2 while link1 is still pending
    stop1();
    const stop2 = startPrograms(true, '/race', async () => {
      events.push('link2');
      return () => { events.push('close2'); };
    });

    // link1 resolves late: it must close ONLY itself, then link2 runs and stays open
    resolve1(() => { events.push('close1'); });
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual(['link1', 'close1', 'link2']);

    // Rapid OFF2 -> ON3 -> OFF3 -> ON4: intermediate skipped cleanly
    let resolve3!: (close: () => void) => void;
    stop2();
    const stop3 = startPrograms(true, '/race', () => {
      events.push('link3');
      return new Promise((r) => { resolve3 = r; });
    });
    const stop4 = startPrograms(true, '/race', async () => {
      events.push('link4');
      return () => { events.push('close4'); };
    });
    stop3();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual(['link1', 'close1', 'link2', 'close2', 'link4']);
    expect(resolve3).toBeUndefined();
    stop4();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual(['link1', 'close1', 'link2', 'close2', 'link4', 'close4']);
  });

  test('asksSure and answersFor still show friendly wording and cost for hidden >12-offer programs', () => {
    const big: Offer[] = [
      { name: 'wipe_scene', description: 'Clears the whole scene.', annotations: { destructiveHint: true }, cost: 'cannot be undone', inputSchema: { type: 'object', properties: {}, required: [] } },
      ...Array.from({ length: MOST_SHOWN }, (_, i): Offer => ({
        name: `tool_${i}`, description: `Step ${i}.`, inputSchema: { type: 'object', properties: {}, required: [] },
      })),
    ];
    const out = offers.put({ owner: 'blender', about: '3D editor', list: () => big, run: () => ({ say: 'ok' }) }, { from: 'program', trusted: true });
    try {
      // scene() called with empty said hides blender (>12 offers) from scene().offers
      const hiddenScene = withOffers(base, [], '', offers);
      expect(hiddenScene.offers).toBeUndefined();
      const { question } = answersFor({ scene: () => hiddenScene, nameOf: String, kindOf: () => 'thing' });
      const shown = { heard: 'in blender wipe scene', asks: { ask: 'sure' as const, all: [{ do: 'use' as const, name: 'blender.wipe_scene', fields: {} }], hard: true } };
      expect(question(shown)).toBe('Let blender do “wipe scene”? (cannot be undone)');
    } finally {
      out();
    }
  });
});
