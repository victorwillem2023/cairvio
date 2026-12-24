import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import { practiceDrawer } from '../src/engine/practice';
import { practiceScout } from '../src/engine/practice-scout';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import type { OneShot } from '../src/engine/reader';
import { pageOf, scout, scoutPart, type Asked, type Scout } from '../src/engine/scout';
import { cardsPrompt, productPage, Starts } from '../src/engine/starting';
import { Studio } from '../src/engine/studio';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-scout-'));
const msg = (m: unknown) => m as SDKMessage;
const use = (id: string, name: string, input: object) => msg({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const got = (id: string, content: string, more: object = {}, extra: object = {}) => msg({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, ...more }] }, ...extra });
const done = (structured_output: unknown, cost = 0.2) => msg({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: cost, structured_output });
const rival = (name: string, link: string, more: object = {}) => ({ name, link, price: '€5', near: 'Close', good: 'Works well.', bad: 'Has no maps.', ...more });
const say = { say: 'maybe', head: 'Maybe', why: 'Because.' };
const twist = (name: string, r: number, m: number) => ({ name, what: 'w', why: 'y', risk: 'r', idea: `Idea ${name}`, rival: r, made: m });
const ADVICE = { fun: { ...say, say: 'yes' }, known: say, earn: { ...say, say: 'no' }, twists: [twist('Loose', 0, 0), twist('Maps', 1, 0), twist('Own', 0, 1), twist('Wrong', 9, 0)], dropped: '', test: { do: 'Ask ten people', works: 'Three say yes', stop: 'Nobody does' } };
const ASKED: Asked = { idea: 'A card game', goal: 'fun', made: [{ name: 'Secret router', does: 'Finds routes' }] };

function fake(trail: SDKMessage[], found: object, advice: unknown = ADVICE) {
  const calls: Parameters<OneShot>[0][] = [];
  const query = ((q: Parameters<OneShot>[0]) => { calls.push(q); return (async function* () { if (calls.length === 1) { yield* trail; yield done(found); } else yield done(advice, 0.1); })(); }) as unknown as OneShot;
  return { calls, run: () => scout(query, temp())(ASKED, () => undefined, new AbortController().signal) };
}
const SEARCH = [use('1', 'WebSearch', { query: 'x' }), got('1', 'Links: [{"title":"A","url":"https://a.com/game?utm_source=x"},{"title":"B","url":"https://b.com/"},{"title":"D","url":"https://d.com/x"}]')];

describe('looking at what exists', () => {
  it('keeps only what really came by, and says what it left out', async () => {
    const { run, calls } = fake([...SEARCH, use('2', 'WebFetch', { url: 'https://www.a.com/game/' }), got('2', 'Players say “too few maps” often.'), use('3', 'WebFetch', { url: 'https://gone.com' }), got('3', 'Not found', {}, { tool_use_result: { code: 404 } }), use('4', 'WebFetch', { url: 'https://err.com' }), got('4', 'failed', { is_error: true })], {
      rivals: [rival('A', 'https://a.com/game', { bad: 'They say "too few maps".', good: 'Players call it "the best ever".' }), rival('A again', 'https://a.com/game/'), rival('B', 'https://b.com'), rival('Made up', 'https://nowhere.com'), rival('Gone', 'https://gone.com'), rival('Err', 'https://err.com'), rival('Script', 'javascript:alert(1)'), rival('Plain', 'http://a.com/game')],
      crowd: 'full', crowdWhy: 'Many.', gaps: ['Paper games'],
    });
    const f = await run();
    expect(f.rivals.map((r) => r.name)).toEqual(['A', 'B']);
    expect(f.rivals[0]).toMatchObject({ price: '€5', bad: 'They say "too few maps".', good: '' });
    // of a page nobody opened the price isn't known
    expect(f.rivals[1]).toMatchObject({ price: '', unopened: true });
    expect(f.gaps[0]).toContain('5 more products');
    expect(f.gaps[1]).toBe('Paper games');
    expect(f.twists.map((t) => [t.name, t.rival, t.made])).toEqual([['Maps', 'A', undefined], ['Own', undefined, 'Secret router']]);
    expect(f.took).toMatchObject({ searches: 1, pages: 1 });
    expect(f.took.cost).toBeCloseTo(0.3);
    // what the person made before never reaches the one that is on the web, and the one that reads it has no tools
    expect(calls[0]!.prompt).not.toContain('Secret router');
    expect(calls[0]!.options).toMatchObject({ tools: ['WebSearch', 'WebFetch'], permissionMode: 'dontAsk', settingSources: [] });
    expect(calls[1]!.prompt).toContain('Secret router');
    expect(calls[1]!.options!.tools).toEqual([]);
  });
  it('never calls it full when nothing is left to show', async () => {
    const f = await fake(SEARCH, { rivals: [rival('Made up', 'https://nowhere.com')], crowd: 'full', crowdWhy: 'Many.', gaps: [] }).run();
    expect(f).toMatchObject({ rivals: [], crowd: 'quiet' });
    expect(f.crowdWhy).toContain('Nothing close turned up');
    expect(f.gaps[0]).toContain('One more product was');
  });
  it('gives no answer when no search worked, or when the advice is empty', async () => {
    await expect(fake([use('1', 'WebSearch', {}), got('1', 'no', { is_error: true })], { rivals: [rival('A', 'https://a.com')] }).run()).rejects.toThrow('didn’t work');
    await expect(fake(SEARCH, { rivals: [] }, {}).run()).rejects.toThrow('empty');
  });
  it('knows one page however it is written, and only a safe one', () => {
    expect(pageOf('https://www.a.com/x/?utm_source=q&b=2&a=1')).toBe(pageOf('https://a.com/x?a=1&b=2'));
    for (const no of ['http://a.com', 'file:///etc', 'https://localhost', 'https://me:pw@a.com', 'nonsense']) expect(pageOf(no)).toBeNull();
    expect(pageOf('https://play.google.com/details?id=a')).not.toBe(pageOf('https://play.google.com/details?id=b'));
  });
});

function page(look?: Scout, file = join(temp(), 'starts.json')) {
  const dir = temp(), weighed: string[] = [], wished: string[] = [], think = practiceThinker(0);
  const studio = new Studio(join(dir, 'studio'), practiceDrawer(0), async () => [], () => undefined);
  const all = new Starts(file, {
    think: { ...think, wishes: async (w) => { wished.push(w); return think.wishes(w); }, weigh: async (about, as, kept) => { weighed.push(about); return { ...await think.weigh(about, as, kept), big: [] }; } }, maker: practiceMaker(), place: async () => undefined, made: () => undefined, changed: () => undefined,
    ...(look ? { scout: look } : {}),
    draw: { make: (p, w) => studio.make(p, 'screen', w, 'The first screen'), others: () => undefined, change: async () => undefined, halt: async () => undefined, get: (id) => studio.get(id), html: (id, v) => studio.html(id, v), beside: async () => ({ bytes: Buffer.from(''), scene: null }) },
  });
  const id = all.begin('A dinner planner');
  const answer = () => { for (const [q, a] of [['who', 'me'], ['where', 'phone'], ['offline', 'no'], ['first', 'Plan a week']] as const) all.answer(id, q, a); };
  return { all, id, answer, weighed, wished, dir, file, s: () => all.get(id) };
}
const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); expect(ok()).toBe(true); };

describe('the check at the start of a project', () => {
  it('holds nothing up, and a twist goes along into the plan', async () => {
    const { all, id, answer, weighed, wished, dir, s } = page(practiceScout(0));
    expect(s().scout).toBeUndefined();
    all.scout(id, 'known');
    expect(s().scout?.busy).toBeTruthy();
    await until(() => Boolean(s().scout?.found));
    expect(s().scout!.busy).toBeUndefined();
    // another reason only turns the advice, without a new search
    const { at } = s().scout!.found!;
    all.scout(id, 'earn');
    expect(s().scout).toMatchObject({ goal: 'earn', found: { at } });
    all.twist(id, 0);
    await until(() => wished.some((w) => w.includes('gets a turn')));
    answer();
    await until(() => weighed.length > 0 && !s().weighed?.busy);
    expect(weighed.at(-1)).toContain('gets a turn');
    expect(cardsPrompt(productPage(s()))).toContain('gets a turn');
    all.twist(id, null);
    await until(() => !weighed.at(-1)!.includes('gets a turn') && !s().weighed?.busy);
    all.twist(id, 1);
    await until(() => weighed.at(-1)!.includes('photos') && !s().weighed?.busy);
    await all.make(id, 'Dinners', dir);
    const doc = readFileSync(join(s().path!, 'docs/PRODUCT.md'), 'utf8');
    expect(doc).toContain('<https://example.com/planner>');
    expect(doc).toContain('fills itself from photos');
    // what strangers wrote about it doesn't go into what agents read
    expect(doc).not.toContain('Only one person can change');
    expect(() => all.twist(id, 0)).toThrow('made already');
  });
  it('says so when it fails, and the start goes on', async () => {
    const { all, id, answer, weighed, s } = page(async () => { throw Error('Searching the web didn’t work.'); });
    all.scout(id, 'fun');
    await until(() => Boolean(s().scout?.failed));
    expect(s().scout).toEqual({ goal: 'fun', failed: 'Searching the web didn’t work.' });
    expect(scoutPart(s())).toBe('');
    expect(productPage(s())).not.toContain('What exists already');
    answer();
    await until(() => weighed.length === 1);
  });
  it('can be stopped, and what comes in after that is not shown', async () => {
    let come = () => undefined as void, stopped = false;
    const { all, id, s } = page((a, on, signal) => new Promise((r) => { signal.addEventListener('abort', () => { stopped = true; }); come = () => void practiceScout(0)(a, on, new AbortController().signal).then(r); }));
    all.scout(id, 'fun');
    await new Promise((r) => setTimeout(r, 20));
    all.scoutStop(id);
    expect(stopped).toBe(true);
    expect(s().scout).toBeUndefined();
    come();
    await new Promise((r) => setTimeout(r, 40));
    expect(s().scout).toBeUndefined();
  });
  it('keeps the old answer when looking again fails', async () => {
    let fails = false;
    const { all, id, s } = page((...a) => (fails ? Promise.reject(Error('No web.')) : practiceScout(0)(...a)));
    all.scout(id, 'fun');
    await until(() => Boolean(s().scout?.found));
    all.twist(id, 0);
    fails = true;
    all.scout(id, 'fun', true);
    await until(() => Boolean(s().scout?.failed));
    expect(s().scout).toMatchObject({ twist: 0, failed: 'No web.', found: { crowd: 'busy' } });
  });
  it('was going on when the program closed: it says so instead of turning forever', async () => {
    const a = page(() => new Promise(() => undefined));
    a.all.scout(a.id, 'fun');
    await new Promise((r) => setTimeout(r, 20));
    const b = page(undefined, a.file);
    expect(b.all.get(a.id).scout).toEqual({ goal: 'fun', failed: 'It stopped when Cairvio closed.' });
  });
});
