import { describe, expect, it } from 'vitest';
import { bursts, clock, cut, files, place, readable, rows, same, scale, size, took, words, type Request } from '../src/renderer/phone-rows';
import type { PhoneEvent } from '../src/shared/phone';

const ask = (id: string, at: number, ms: number | null, more: Partial<Request> = {}): Request => ({ id, at, kind: 'request', method: 'GET', path: `/api/${id}`, status: ms === null ? null : 200, ms, bytes: 1000, use: 'data', ...more });
const log = (id: string, at: number, level: 'info' | 'error' = 'info'): PhoneEvent => ({ id, at, kind: 'log', level, text: id });
const ids = (all: PhoneEvent[][]) => all.map((b) => b.map((e) => e.id).join(''));

describe('bursts', () => {
  it('begin after more than two seconds of quiet, counted from when a request ended', () => {
    expect(ids(bursts([ask('a', 0, 100), ask('b', 2100, 10), ask('c', 4111, 10)]))).toEqual(['ab', 'c']);
    expect(ids(bursts([ask('a', 0, 3000), log('b', 4500)]))).toEqual(['ab']);
  });
  it('stay the same when a request that was under way ends', () => {
    expect(ids(bursts([ask('a', 0, null), log('b', 5000)]))).toEqual(['ab']);
    expect(ids(bursts([ask('a', 0, 5200), log('b', 5000)]))).toEqual(['ab']);
  });
  it('are not tied together by a line that stays open, nor by a request without an answer', () => {
    expect(ids(bursts([ask('a', 0, 90_000), log('b', 13_000)]))).toEqual(['a', 'b']);
    expect(ids(bursts([ask('a', 0, null, { failed: 'refused' }), log('b', 3000)]))).toEqual(['a', 'b']);
  });
  it('are cut at every ten seconds of the clock when it never is quiet, also after old events fell away', () => {
    const busy = Array.from({ length: 25 }, (_, k) => log(`${k} `, 3000 + k * 1000));
    const cuts = (all: PhoneEvent[][]) => all.map((b) => b[0]!.at);
    expect(cuts(bursts(busy))).toEqual([3000, 10_000, 20_000]);
    expect(cuts(bursts(busy.slice(3)))).toEqual([6000, 10_000, 20_000]);
  });
  it('are none without events', () => expect(bursts([])).toEqual([]));
});

describe('the scale', () => {
  it('runs from the first start to the last end', () => {
    const on = scale([ask('a', 1000, 100), ask('b', 1200, 800)]);
    expect(on).toEqual({ from: 1000, span: 1000 });
    expect(place(ask('b', 1200, 800), on)).toEqual({ left: 20, width: 80 });
  });
  it('is never so short that a quick request looks long', () => expect(place(ask('a', 0, 40), scale([ask('a', 0, 40)]))).toEqual({ left: 0, width: 10 }));
  it('lets one that is under way run to the edge, and keeps a very long one inside', () => {
    const going = ask('b', 600, null);
    expect(place(going, scale([ask('a', 0, 1000), going]))).toEqual({ left: 60, width: 40 });
    const long = ask('a', 0, 90_000);
    expect(place(long, scale([long]))).toEqual({ left: 0, width: 100 });
  });
});

describe('the rows', () => {
  const file = (id: string, at: number, more: Partial<Request> = {}) => ask(id, at, 100, { use: 'file', bytes: 20_000, ...more });
  it('fold the files of a burst into one line where the first one was', () => {
    const all = rows([ask('page', 0, 100, { use: 'page' }), file('f1', 100), log('hello', 150), file('f2', 300), file('f3', 9000)]);
    expect(all.map((r) => r.key)).toEqual(['burst page', 'page', 'files f1', 'hello', 'burst f3', 'files f3']);
    expect(all[2]).toMatchObject({ bytes: 40_000, ms: 100, going: false, place: { left: 25, width: 75 } });
  });
  it('leave a file that failed by itself', () => expect(rows([file('f1', 0), file('f2', 10, { status: 404 })]).map((r) => r.key)).toEqual(['burst f1', 'files f1', 'f2']));
  it('show only problems when asked, each still at its place in its burst', () => {
    const all = rows([ask('a', 0, 500), ask('b', 500, 500, { status: 500 }), log('c', 600, 'error'), log('d', 700), ask('e', 9000, 10)], true);
    expect(all.map((r) => r.key)).toEqual(['burst b', 'b', 'c']);
    expect(all[1]).toMatchObject({ place: { left: 50, width: 50 } });
  });
});

describe('same', () => {
  it('looks at what an event says, not at which object it is', () => {
    expect(same(ask('a', 0, null), ask('a', 0, null))).toBe(true);
    expect(same(ask('a', 0, null), ask('a', 0, 20))).toBe(false);
    const line = { at: 1, level: 'info' as const, text: 'x' };
    expect(same(ask('a', 0, 1, { server: [line] }), ask('a', 0, 1, { server: [{ ...line }] }))).toBe(true);
    expect(same(ask('a', 0, 1), ask('a', 0, 1, { server: [line] }))).toBe(false);
  });
});

describe('a path', () => {
  it('keeps its end, and loses what comes after the question mark', () => {
    expect(cut('/api/rides?limit=20')).toEqual(['', '/api/rides']);
    expect(cut('/api/rides/8f3a2c11-77/comments')).toEqual(['/api/rides/8f3a2c11-77', '/comments']);
    expect(cut('/files/a-very-long-name-of-a-picture.png').join('')).toBe('/files/a-very-long-name-of-a-picture.png');
    expect(cut('?a=1')).toEqual(['', '/']);
  });
  it('is readable, also when it isn’t well formed or tries to turn around', () => {
    expect(readable('/caf%C3%A9')).toBe('/café');
    expect(readable('/%E0%A4%A')).toBe('/%E0%A4%A');
    expect(readable('/a%E2%80%AEgnp.exe')).toBe('/agnp.exe');
  });
});

describe('words', () => {
  it('say what a status means', () => {
    expect(words({ status: 200 })).toBe('It worked');
    expect(words({ status: 404 })).toBe('There is nothing at this address');
    expect(words({ status: 418 })).toBe('The request was turned down');
    expect(words({ status: 599 })).toBe('Something went wrong in your app’s server');
    expect(words({ status: 302 })).toBe('Sent on to another address');
    expect(words({ status: null })).toBe('Under way');
    expect(words({ status: null, failed: 'the server is not there' })).toBe('No answer: the server is not there');
  });
  it('say how long and how much', () => {
    expect([took(83.6), took(1240), took(12_400)]).toEqual(['84 ms', '1240 ms', '12.4 s']);
    expect([size(412), size(2300), size(340_000), size(999_900), size(2_500_000)]).toEqual(['412 B', '2.3 kB', '340 kB', '1.0 MB', '2.5 MB']);
    expect([files(12, 340_000), files(1, 0)]).toEqual(['12 files, 340 kB', '1 file']);
    expect(clock(new Date(2026, 11, 23, 9, 5, 7).getTime())).toBe('09:05:07');
  });
});
