import { plainName, spellings, type Checked, type Found, type Price, type Seen } from '../shared/brand';

/** Looks a name up at the places that let a program ask. What gave no answer, or lets no program ask, is told as not checked. */
export type Get = (url: string, how?: { signal?: AbortSignal; headers?: Record<string, string>; method?: string }) => Promise<Pick<Response, 'ok' | 'status' | 'json' | 'text'>>;
/** An agent that searches the open web for a name. */
export type Web = (name: string) => Promise<Seen>;

const LATE = 12_000, SHOPS = [['be', 'Belgian'], ['us', 'American']] as const;
/** Apple lets about 20 searches a minute through, and refuses the rest. */
const APPLE_REST = 3200;

const SMALL = new Set(['of', 'the', 'a', 'an', 'and']);
const core = (name: string) => plainName(name.split(/[\s-]+/).filter((w) => !SMALL.has(w.toLowerCase())).map((w) => w.replace(/s$/i, '')).join(' '));
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j === 0 ? i : Math.min(up + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))], []);
  return row[b.length]!;
}
/** How a name somewhere lies beside this one. A title often goes on after its name: "Trailsmith: Marble Puzzle". */
export function beside(name: string, title: string): 'taken' | 'near' | null {
  const mine = plainName(name), head = plainName(title.split(/\s[-–—|]\s|[:(]/)[0]!);
  if (!mine || !head) return null;
  if (head === mine || plainName(title) === mine) return 'taken';
  if (mine.length >= 5 && (head.includes(mine) || (core(name).length >= 5 && core(name) === core(title.split(/[:(]/)[0]!)) || apart(mine, head) <= 1)) return 'near';
  return null;
}

/** The titles a shop gave, as one answer. */
function among(source: string, name: string, titles: { title: string; url?: string }[], where: string): Seen {
  const hits = titles.map((t) => ({ ...t, how: beside(name, t.title) })).filter((t) => t.how);
  const best = hits.find((h) => h.how === 'taken') ?? hits[0];
  if (!best) return { source, found: 'none', say: `Nothing with this name in the first results${where}.` };
  return { source, found: best.how!, say: `${best.how === 'taken' ? 'There is' : 'It comes close to'} “${best.title.slice(0, 80)}”${where.replace(' of the', ' in the')}.`, ...(best.url?.startsWith('https://') ? { url: best.url } : {}) };
}

const unseen = (source: string, say = 'It gave no answer this time.', url?: string): Seen => ({ source, found: 'unseen', say, ...(url ? { url } : {}) });
/** Places where the person looks themselves: no program may search there by name, or only with an account of one's own. */
export const YOURSELF = (name: string): Seen[] => [
  unseen('EU trademarks', 'A program needs an account of its own there, so look yourself.', 'https://www.tmdn.org/tmview/'),
  unseen('Benelux trademarks', 'No program can search there, so look yourself. It shows Dutch company names too.', 'https://www.boip.int/en/brand-check'),
  unseen('US trademarks', 'A program can’t search there by name, so look yourself.', 'https://tmsearch.uspto.gov/'),
  unseen('Instagram, TikTok and YouTube', `Cairvio has no dependable way to look there. Look for @${plainName(name)} yourself.`),
];

export function checker(get: Get, web: Web | null, now = Date.now, rest = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); })) {
  let apple = 0;
  const ask = (url: string, headers?: Record<string, string>) => get(url, { signal: AbortSignal.timeout(LATE), ...(headers ? { headers } : {}) });
  const read = async <T>(url: string, headers?: Record<string, string>): Promise<T> => { const r = await ask(url, headers); if (!r.ok) throw Error(`${r.status}`); return await r.json() as T; };
  /** Whether something stands at this very address: yes, no, or nobody knows. */
  const there = async (url: string, headers?: Record<string, string>) => { const { status, ok } = await ask(url, headers); if (ok) return true; if (status === 404) return false; throw Error(`${status}`); };

  /** What stands at a registered address: a search on the web can miss a product that is only a month old. */
  const titleAt = async (url: string) => {
    const page = await ask(url).then((r) => (r.ok ? r.text() : ''), () => '');
    return (/<title[^>]*>([^<]+)<\/title>/i.exec(page.slice(0, 200_000))?.[1] ?? '').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, '’').replace(/&[a-z0-9#]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  };
  const address = (end: string, at: string) => async (name: string): Promise<Seen> => {
    const source = `.${end}`, [full = '', dashed] = spellings(name).map((s) => `${s}.${end}`);
    const [r, other] = await Promise.all([ask(at + full), dashed ? there(at + dashed).catch(() => null) : false]);
    if (r.status === 404) {
      const free = `${full} isn’t registered`;
      if (other) return { source, found: 'near', say: `${free}, but ${dashed} is.`, url: `https://${dashed}/`, free: full };
      return { source, found: 'none', say: !dashed ? `${free}.` : other === null ? `${free}. ${dashed} gave no answer.` : `${full} and ${dashed} aren’t registered.`, free: full };
    }
    if (!r.ok) throw Error(`${r.status}`);
    const { events } = await r.json() as { events?: { eventAction?: string; eventDate?: string }[] };
    const since = new Date(events?.find((e) => e.eventAction === 'registration')?.eventDate ?? NaN);
    const site = await titleAt(`https://${full}/`);
    return { source, found: 'taken', say: `${full} is registered${Number.isNaN(+since) ? '' : ` since ${since.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`}. ${site ? `Its site says “${site}”.` : 'Cairvio couldn’t read a site there.'}`, url: `https://${full}/` };
  };
  const appStore = async (name: string): Promise<Seen> => {
    const titles: { title: string; url?: string }[] = [], seenIn: string[] = [], not: string[] = [];
    for (const [code, shop] of SHOPS) {
      const find = async () => {
        const wait = apple + APPLE_REST - now();
        apple = Math.max(now(), apple + APPLE_REST);
        if (wait > 0) await rest(wait);
        return read<{ results: { trackName?: string; trackViewUrl?: string }[] }>(`https://itunes.apple.com/search?entity=software&limit=25&country=${code}&term=${encodeURIComponent(name)}`);
      };
      try {
        const { results } = await find().catch(find); // it often refuses once and then answers
        titles.push(...results.flatMap((r) => (r.trackName ? [{ title: r.trackName, ...(r.trackViewUrl ? { url: r.trackViewUrl } : {}) }] : [])));
        seenIn.push(shop);
      } catch { not.push(shop); }
    }
    if (!seenIn.length) return unseen('App Store');
    const said = among('App Store', name, titles, ` of the ${seenIn.join(' and ')} store`);
    return not.length ? { ...said, say: `${said.say} The ${not[0]} store gave no answer.` } : said;
  };
  /** Google has no search for programs, so this reads the page people see. When that page changes, it finds no titles at all and says it couldn't look. */
  const play = async (name: string): Promise<Seen> => {
    const r = await ask(`https://play.google.com/store/search?c=apps&hl=en&gl=BE&q=${encodeURIComponent(name)}`);
    const page = r.ok ? await r.text() : '';
    const titles = [...page.matchAll(/<span class="(?:DdYX5|[^"]*\bvWM94c\b[^"]*)">([^<]{1,120})<\/span>/g)].map(([, t]) => ({ title: t!.replace(/&amp;/g, '&').replace(/&#39;/g, '’') }));
    if (!titles.length && />No results for |No results for \\u003cb/.test(page)) return among('Google Play', name, [], '');
    return titles.length ? among('Google Play', name, titles, '') : unseen('Google Play', 'Its page couldn’t be read this time.', `https://play.google.com/store/search?c=apps&q=${encodeURIComponent(name)}`);
  };
  const steam = async (name: string): Promise<Seen> => {
    const { items } = await read<{ items: { id: number; name: string }[] }>(`https://store.steampowered.com/api/storesearch/?l=english&cc=BE&term=${encodeURIComponent(name)}`);
    return among('Steam', name, items.map((i) => ({ title: i.name, url: `https://store.steampowered.com/app/${Number(i.id)}` })), '');
  };
  const github = async (name: string): Promise<Seen> => {
    const ways = spellings(name), headers = { accept: 'application/vnd.github+json' };
    // a project can have an underscore between its words, an account can't
    const asked = [...new Set([...ways, ways.at(-1)!.replaceAll('-', '_')])].join(' OR ');
    const [accounts, all] = await Promise.all([
      Promise.all(ways.map((w) => there(`https://api.github.com/users/${w}`, headers))),
      read<{ items: { name: string; stargazers_count: number; html_url: string }[] }>(`https://api.github.com/search/repositories?per_page=50&q=${encodeURIComponent(`${asked} in:name`)}`, headers),
    ]);
    const account = ways.find((_, i) => accounts[i]), same = all.items.filter((i) => plainName(i.name) === plainName(name)), known = same.find((i) => i.stargazers_count >= 100);
    if (known) return { source: 'GitHub', found: 'taken', say: `A project with this name has ${known.stargazers_count} stars.`, url: known.html_url };
    if (!account && !same.length) return { source: 'GitHub', found: 'none', say: `No account and no project called ${ways.join(' or ')}.` };
    return { source: 'GitHub', found: 'near', say: account ? `Someone has the account ${account}.` : 'A small project has this name.', url: account ? `https://github.com/${account}` : same[0]!.html_url };
  };
  const packages = async (name: string): Promise<Seen> => {
    const ways = spellings(name), source = 'npm and PyPI';
    const found = (await Promise.all(ways.flatMap((w) => [
      there(`https://registry.npmjs.org/${w}`).then((yes) => yes && { say: `${w} on npm`, url: `https://www.npmjs.com/package/${w}` }),
      there(`https://pypi.org/pypi/${w}/json`).then((yes) => yes && { say: `${w} on PyPI`, url: `https://pypi.org/project/${w}/` }),
    ]))).filter((f) => f !== false);
    return found.length ? { source, found: 'near', say: `There is a package ${found.map((f) => f.say).join(' and ')}.`, url: found[0]!.url } : { source, found: 'none', say: `No package called ${ways.join(' or ')}.` };
  };

  const PLACES: [string, (name: string) => Promise<Seen>][] = [
    ['The web', web ?? (async () => unseen('The web', 'Nobody searched the web for this name.'))],
    ['.com', address('com', 'https://rdap.verisign.com/com/v1/domain/')], ['.app', address('app', 'https://pubapi.registry.google/rdap/domain/')],
    ['App Store', appStore], ['Google Play', play], ['Steam', steam], ['GitHub', github], ['npm and PyPI', packages],
  ];
  /** Porkbun's own list. Without both years there is no price: the first one alone would look too cheap. */
  const priceOf = async (end: string): Promise<Price | undefined> => {
    const { pricing } = await read<{ pricing: Record<string, { registration?: string; renewal?: string }> }>('https://api.porkbun.com/api/json/v3/pricing/get');
    const [first, after] = [pricing[end]?.registration, pricing[end]?.renewal].map((v) => Number(String(v ?? '').replaceAll(',', '') || NaN)) as [number, number];
    return first > 0 && after > 0 ? { first, after } : undefined;
  };

  return async (name: string): Promise<Checked> => {
    if (plainName(name).length < 2) throw Error('Cairvio can only look up a name with letters from a to z in it.');
    const at = now();
    const seen = await Promise.all(PLACES.map(([source, look]) => look(name).catch(() => unseen(source))));
    const free = seen.find((s) => s.free);
    const price = free && await priceOf(free.free!.split('.')[1]!).catch(() => undefined);
    return { at, seen: [...seen, ...YOURSELF(name)], ...(price ? { price } : {}) };
  };
}

/** What the agent that searched the web says. `results`: the addresses its searches really gave. Without any, nobody looked; and what it says about another address may be made up. */
export function toWeb(points: Record<string, unknown>[], name: string, results: ReadonlySet<string>): Seen {
  if (!results.size) return unseen('The web', 'The search on the web didn’t work this time.');
  const said = points.flatMap((p) => {
    const url = typeof p.url === 'string' && /^https:\/\/[^\s"<>]+$/.test(p.url) ? p.url : '', what = typeof p.what === 'string' ? p.what.trim().slice(0, 160) : '';
    const found: Found | null = p.how === 'same' ? 'taken' : p.how === 'near' ? 'near' : null;
    return url && what && found ? [{ source: 'The web', found, say: what, url }] : [];
  });
  const hits = said.filter((h) => results.has(bare(h.url)));
  if (said.length && !hits.length) return unseen('The web', 'The agent named a page that wasn’t in its search. Look again.');
  return hits.find((h) => h.found === 'taken') ?? hits[0] ?? { source: 'The web', found: 'none', say: `No app, game or company called ${name} in the first results.` };
}
/** An address as it is compared: a slash at its end makes no other page. */
export const bare = (url: string) => url.replace(/\/+$/, '');
