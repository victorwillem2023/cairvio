import { describe, expect, it } from 'vitest';
import { beside, checker, toWeb, type Get } from '../src/engine/names';
import { contrast, plainName, spellings, verdict } from '../src/shared/brand';

const reply = (status: number, body: unknown = {}) => ({ ok: status < 300, status, json: async () => body, text: async () => String(body) }) as never;
/** Every place answers that it has nothing, unless told otherwise. */
const world = (own: Record<string, () => unknown> = {}, asked: string[] = []): Get => async (url) => {
  asked.push(url);
  const hit = Object.entries(own).find(([k]) => url.includes(k));
  if (hit) return hit[1]() as never;
  if (url.includes('itunes')) return reply(200, { results: [] });
  if (url.includes('play.google')) return reply(200, '<div>No results for <b>x</b></div>');
  if (url.includes('steampowered')) return reply(200, { items: [] });
  if (url.includes('search/repositories')) return reply(200, { items: [] });
  if (url.includes('porkbun')) return reply(200, { pricing: { com: { registration: '11.81', renewal: '1,011.50' } } });
  return reply(404);
};
const at = (c: { seen: { source: string }[] }, source: string) => c.seen.find((s) => s.source === source) as never as { found: string; say: string; url?: string };
const look = (get: Get) => checker(get, null, () => 0, async () => undefined);

describe('looking a name up', () => {
  it('knows the same name with a line behind it, and one that only comes close', () => {
    expect(['Trailsmith: Marble Puzzle', 'trail smith', 'Trailsmiths', 'Trailsmith Pro', 'Tracksmith Running', 'Blacksmith'].map((t) => beside('Trailsmith', t))).toEqual(['taken', 'taken', 'near', 'near', null, null]);
    expect(beside('Ace of Paces', 'Ace Pace')).toBe('near');
    expect(beside('Run', 'Runkeeper')).toBeNull();
    expect(plainName('Café-Runner 2')).toBe('caferunner2');
  });
  it('never says that a name is free, and tells what nobody checked', async () => {
    const c = await look(world())('Ace of Paces');
    expect(verdict(c)).toEqual({ found: 'none', say: 'Nothing found in 7 places' });
    expect(at(c, '.com')).toMatchObject({ free: 'aceofpaces.com' });
    for (const s of ['The web', 'EU trademarks', 'Benelux trademarks', 'US trademarks', 'Instagram, TikTok and YouTube']) expect(at(c, s).found).toBe('unseen');
    expect(c.price).toEqual({ first: 11.81, after: 1011.5 });
  });
  it('counts a place that gives no answer as not checked', async () => {
    const dead = () => { throw Error('no way'); }, c = await look(world({ itunes: () => reply(403), 'play.google': () => reply(200, 'another page'), steampowered: dead, 'api.github': () => reply(429), porkbun: dead }))('Waypile');
    for (const s of ['App Store', 'Google Play', 'Steam', 'GitHub']) expect(at(c, s).found).toBe('unseen');
    expect(c.price).toBeUndefined();
    expect(verdict(await look(async () => dead())('Waypile'))).toEqual({ found: 'unseen', say: 'Nothing answered' });
  });
  it('gives no price when it only knows the first year', async () => {
    expect((await look(world({ porkbun: () => reply(200, { pricing: { com: { registration: '1.99' } } }) }))('Waypile')).price).toBeUndefined();
  });
  it('opens a registered address and says what is there', async () => {
    const c = await look(world({ 'verisign': () => reply(200, { events: [{ eventAction: 'registration', eventDate: '2026-11-18T03:17:37Z' }] }), 'https://cairvio.com/': () => reply(200, '<title>Cairvio &amp; data\n centers</title>') }))('Cairvio');
    expect(at(c, '.com')).toMatchObject({ found: 'taken', url: 'https://cairvio.com/', say: 'cairvio.com is registered since November 2026. Its site says “Cairvio & data centers”.' });
    expect(verdict(c).found).toBe('taken');
  });
  it('tries the App Store once more, and says when one store stayed silent', async () => {
    let n = 0;
    const c = await look(world({ 'country=be': () => (n++ ? reply(200, { results: [{ trackName: 'Waypile', trackViewUrl: 'http://not.safe' }] }) : reply(403)), 'country=us': () => reply(403) }))('Waypile');
    expect(at(c, 'App Store')).toEqual({ source: 'App Store', found: 'taken', say: 'There is “Waypile” in the Belgian store. The American store gave no answer.' });
  });
  it('refuses a name without letters it can look up', async () => { await expect(look(world())('世界')).rejects.toThrow('a to z'); });
  it('looks for a name of two words with a dash too, and never calls it free when that one is taken', async () => {
    const asked: string[] = [];
    const c = await look(world({ '/cairn-trail.com': () => reply(200, {}), 'users/cairn-trail': () => reply(200), 'npmjs.org/cairn-trail': () => reply(200) }, asked))('Cairn Trail');
    expect(at(c, '.com')).toMatchObject({ found: 'near', free: 'cairntrail.com', say: 'cairntrail.com isn’t registered, but cairn-trail.com is.' });
    expect(at(c, 'GitHub')).toMatchObject({ found: 'near', url: 'https://github.com/cairn-trail' });
    expect(at(c, 'npm and PyPI')).toMatchObject({ found: 'near', say: 'There is a package cairn-trail on npm.' });
    expect(decodeURIComponent(asked.find((u) => u.includes('search/repositories'))!)).toContain('cairntrail OR cairn-trail OR cairn_trail in:name');
    const none = await look(world())('Cairn Trail');
    expect([at(none, '.com').say, at(none, 'GitHub').say, at(none, 'npm and PyPI').say]).toEqual(['cairntrail.com and cairn-trail.com aren’t registered.', 'No account and no project called cairntrail or cairn-trail.', 'No package called cairntrail or cairn-trail.']);
    expect(at(await look(world({ '/cairn-trail.com': () => reply(500) }))('Cairn Trail'), '.com').say).toBe('cairntrail.com isn’t registered. cairn-trail.com gave no answer.');
    expect([spellings('Waypile'), spellings('Ace of  Paces')]).toEqual([['waypile'], ['aceofpaces', 'ace-of-paces']]);
  });
  it('takes from the agent on the web only an address that its search gave, and calls a search that failed not checked', () => {
    const gave = new Set(['https://a.example', 'https://b.example/x']);
    expect(toWeb([{ what: 'A bank', url: 'javascript:alert(1)', how: 'same' }], 'X', gave)).toMatchObject({ found: 'none' });
    expect(toWeb([{ what: 'Close', url: 'https://a.example/', how: 'near' }, { what: 'Same', url: 'https://b.example/x', how: 'same' }], 'X', gave)).toMatchObject({ found: 'taken', url: 'https://b.example/x' });
    expect(toWeb([{ what: 'Made up', url: 'https://c.example/', how: 'same' }], 'X', gave).found).toBe('unseen');
    expect(toWeb([], 'X', new Set()).found).toBe('unseen');
  });
  it('measures how well colours stand apart', () => { expect([contrast('#ffffff', '#000000'), contrast('#f2c230', '#10261f')]).toEqual([21, 9.5]); });
});
