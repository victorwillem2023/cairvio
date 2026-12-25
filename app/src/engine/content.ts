import { posix } from 'node:path';
import { NOTHING, type Content, type Gone, type Shelf, type Thing, type Tie, type TieHow } from '../shared/content';
import { NOWHERE } from '../shared/world';
import { git, treeOf } from './changes';
import { DATA, rowsOf, titled, type Row } from './gamefiles';
import { FileRef, plain } from './gamevalues';
import { LEVEL as LEVELS, levelsOf, type Level } from './levels';
import { filesAt } from './shape';
import { worldOf } from './world';

// Ties the things in a game's data files together: which item a quest needs, what a shop asks for it, who drops it.

/** Folders that hold tools, tests, words in other languages or what was built. None of it is the game. */
const NOT = /(?:^|\/)(?:\.[^/]+|node_modules|addons|plugins?|dist|build|out|docs?|tests?|testing|fixtures|examples?|samples?|locales?|lang|i18n|l10n|translations?|localization\w*|library|packages)\//i;
/** Files of a tool, and the two whose numbers stand on the Balance page. */
const TOOLS = /(?:^|\/)(?:package(?:-lock)?|tsconfig[^/]*|jsconfig|cairvio|balance|feel|composer|manifest|[^/]*\.config|export_presets|launch|settings|example|template|docker-compose[^/]*|pnpm-lock|mkdocs)\.(?:json|ya?ml)$/i;
const isData = (f: string) => DATA.test(f) && !NOT.test(`${f}`) && !TOOLS.test(f);
/** Where a thing can be named too: code, levels and conversations. */
const isRest = (f: string) => /\.(?:gd|cs|ts|tsx|js|jsx|mjs|cjs|py|lua|cpp|cc|c|h|hpp|rs|go|java|kt|hx|rb|swift|ldtkl|tscn|tmx|tmj|ldtk|world|tsj|ink|yarn|dtl|unity|prefab|json|ya?ml|tres|asset|txt)$/i.test(f) && !/(?:^|\/)(?:node_modules|addons|dist|build|tests?)\//i.test(f);
/** A bigger file is no list that somebody keeps by hand. */
const BIG = 3 << 20;
/** A level holds its whole drawing, and LDtk keeps all levels in one file. */
const BIG_LEVEL = 12 << 20;
/** The window waits while a file is read, so it gets its turn now and then. */
const breather = () => { let was = Date.now(); return async () => { if (Date.now() - was < 25) return; await new Promise((r) => setImmediate(r)); was = Date.now(); }; };

const singular = (w: string) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/(?<=ch|sh|x|ss)es$/, '').replace(/(?<=[^s])s$/, '') : w);
const tokens = (t: string) => t.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/).filter(Boolean).map(singular);
/** Words that say nothing about what a field names. */
const EMPTY = new Set('id key ref reference list name slug property data table required require needed need reward result type item_id'.split(' '));
const about = (t: string) => tokens(t).filter((w) => !EMPTY.has(w));
/** Fields with words for a person, or with a picture or a sound. */
const TELLS = /^(?:id|_?guid|slug|key|uid|names?|title|desc\w*|text|author|script|script path|icon\w*|sprite\w*|image|texture|sound|sfx|music|animation|color|colour|comment|notes?|label\w*|path|prefab|preview\w*)$|(?:[_ ](?:path|icon|label|sprite|sfx|sound|animation|text|description))$/i;
/** What a word says about why the other one is named. The nearest word to the name counts first. */
const SAYS: [TieHow, RegExp][] = [
  ['needs', /^(?:need|require|cost|ingredient|input|prerequisite|consume|material|requirement|after|unlockedby|depend|dependency)$/],
  ['gives', /^(?:reward|drop|droppable|loot|give|grant|result|resulting|output|produce|product|yield|unlock|teach|gain|prize|treasure|contain|held)$/],
  ['sells', /^(?:sell|sale|sold|stock|shop|store|vendor|merchant|trader|economy|ware|good)$/],
];
const saysIn = (path: string[]): TieHow | undefined => { for (const p of [...path].reverse()) for (const w of tokens(p).reverse()) { const how = SAYS.find(([, re]) => re.test(w)); if (how) return how[0]; } return undefined; };
const NO_NAME = /^(?:|none|null|nil|any|all|default|random|true|false|unknown|empty|-|—|n\/a)$/i;
/** A number stands everywhere, so it is only a name where the field says of what. */
const NUMERAL = /^-?[\d.]+$/;
const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numberOf = (v: Record<string, unknown>, re: RegExp) => { const at = Object.entries(v).find(([k, x]) => re.test(k.replace(/^_/, '')) && real(x)); return at?.[1] as number | undefined; };
/** What somebody pays. "cost" beside "price" is what the shop itself pays, so the clearest word goes first. */
const PRICES = [/^(?:buy_?)?price$/i, /^gold_?cost$/i, /^cost$/i, /^value$/i], priceOf = (v: Record<string, unknown>) => { for (const re of PRICES) { const n = numberOf(v, re); if (n !== undefined) return n; } return undefined; };
const MANY = /^(?:amount|count|quantity|qty|number|nr|many)$/i, CHANCE = /(?:chance|rate|probability|weight|odds)$/i, LEVEL = /^(?:level|lvl|level_?range|min_?level)$/i;
/** One level, or the middle of two. */
const levelOf = (v: Record<string, unknown>) => { const at = Object.entries(v).find(([k]) => LEVEL.test(k))?.[1], l = (Array.isArray(at) ? at : [at]).filter(real); return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : undefined; };
const IMAGE = /\.(?:png|webp|jpe?g)$/i, FACE = /icon|sprite|texture|image|portrait|picture|thumb/i;
/** Which picture of the game shows a thing: the one its file names, or one with its own name. */
function facesOf(files: ReadonlySet<string>): (r: Row) => string | undefined {
  const by = new Map<string, string>(), plainly = (f: string) => posix.basename(f).replace(/\.\w+$/, '').toLowerCase();
  // the shortest way wins, so a picture beside the game's own goes before a copy deeper down
  for (const f of [...files].filter((x) => IMAGE.test(x)).sort((a, b) => b.length - a.length || (a < b ? 1 : -1))) by.set(plainly(f), f);
  return (r) => {
    const said = Object.entries(r.value).filter(([k]) => FACE.test(k)).flatMap(([, v]) => (v instanceof FileRef ? [v.to] : typeof v === 'string' ? [v] : []));
    for (const s of said) { const at = files.has(s) && IMAGE.test(s) ? s : by.get(plainly(s)); if (at) return at; }
    const key = plainly(r.key);
    return key.length < 3 ? undefined : ['', '_icon', '-icon', '_sprite', '-sheet', '_sheet', '_front', '-front'].map((x) => by.get(key + x)).find(Boolean);
  };
}

/** Every name in a thing, with the way to it. `beside`: what stands next to it. */
interface Said { path: string[]; value: string; file?: true; bare?: true; beside: Record<string, unknown>; many?: number }
function saidIn(value: unknown, path: string[] = [], beside: Record<string, unknown> = {}, out: Said[] = []): Said[] {
  if (value instanceof FileRef) out.push({ path, value: value.to, file: true, beside });
  else if (typeof value === 'string') out.push({ path, value: value.trim(), beside });
  else if (real(value) && Number.isInteger(value)) out.push({ path, value: String(value), bare: true, beside });
  else if (Array.isArray(value)) for (const v of value) saidIn(v, path, beside, out);
  else if (plain(value)) for (const [k, v] of Object.entries(value)) {
    // { "potion": 2 }: the name stands before the number
    if (path.length) { const file = k.startsWith('file:'); out.push({ path: [...path, '*'], value: file ? k.slice(5) : k, ...(file ? { file } : {}), beside: {}, ...(real(v) ? { many: v } : {}) }); }
    saidIn(v, k.startsWith('file:') ? path : [...path, k], plain(v) ? {} : value, out);
  }
  return out;
}

/** Two files this much alike hold the same sort of thing. */
const ALIKE = 0.7;
/** What stands together. A game can have all its people in one file for each town: files beside each other, with the same fields, are one sort. */
function sorted(rows: Row[]): Row[][] {
  const lists = new Map<string, Row[]>(), out: { path: string; sort: string; fields: Set<string>; rows: Row[] }[] = [];
  for (const r of rows) { const k = `${r.sort}\n${r.path === r.file ? r.path : ''}`, l = lists.get(k); if (l) l.push(r); else lists.set(k, [r]); }
  for (const l of lists.values()) {
    const n = new Map<string, number>(), first = l[0]!, loose = first.path !== first.file, path = loose ? first.path : posix.dirname(first.file);
    for (const r of l) for (const k of Object.keys(r.value)) n.set(k, (n.get(k) ?? 0) + 1);
    const fields = new Set([...n].filter(([, many]) => many >= l.length / 2).map(([k]) => k));
    const same = out.find((o) => { const both = [...fields].filter((f) => o.fields.has(f)).length; return (o.path === path || o.sort === first.sort) && both / (fields.size + o.fields.size - both) >= ALIKE; });
    if (!same) { out.push({ path, sort: first.sort, fields, rows: l }); continue; }
    if (same.sort !== first.sort && same.path !== '.') same.sort = titled(posix.basename(same.path));
    same.rows.push(...l);
  }
  return out.map((o) => o.rows.map((r) => (r.sort === o.sort ? r : { ...r, sort: o.sort })));
}

/** Works out what names what. `words`: every word in the code and the levels. */
/** `said`: how often each word stands in the data files themselves. */
export function tieRows(rows: Row[], words: ReadonlySet<string>, files: ReadonlySet<string>, odd: string[] = [], said: ReadonlyMap<string, number> = new Map()): Content {
  const shelves: Shelf[] = [], things: Thing[] = [], its: Row[] = [], face = facesOf(files);
  for (const l of sorted(rows)) {
    if (l.length < 2) continue;
    const common = l.map((r) => r.path.split('/')).reduce((a, b) => { const i = a.findIndex((x, n) => x !== b[n]); return i < 0 ? a : a.slice(0, i); });
    shelves.push({ name: l[0]!.sort, path: common.join('/'), many: l.length });
    for (const r of l) {
      const bare = /^\d+$/.test(r.key), price = priceOf(r.value), byFile = r.key === r.file, picture = bare ? undefined : face(r);
      things.push({ id: things.length, shelf: shelves.length - 1, key: r.key, name: r.name, file: r.file, nums: Object.entries(r.value).flatMap(([k, v]): [string, number][] => (real(v) && !/(?:^|[_ ])(?:id|order)$/i.test(k) ? [[k.replace(/^_/, '').replaceAll('_', ' '), v]] : [])).slice(0, 12), ...(price !== undefined ? { price } : {}), ...(picture ? { picture } : {}), ...(bare ? {} : { elsewhere: words.has(byFile ? posix.basename(r.file) : r.key) || words.has(r.key), ...((said.get(byFile ? posix.basename(r.file) : r.key) ?? 0) > (byFile ? 0 : 1) ? { said: true as const } : {}) }) });
      its.push(r);
    }
  }
  const byKey = new Map<string, number[]>();
  for (const t of things) { const l = byKey.get(t.key); if (l) l.push(t.id); else byKey.set(t.key, [t.id]); }
  // something else with the same name, such as its animation, is a sign that it is used
  for (const l of byKey.values()) if (new Set(l.map((id) => things[id]!.shelf)).size > 1) for (const id of l) if (things[id]!.elsewhere === false) things[id]!.elsewhere = true;
  const ofShelf = shelves.map((s) => new Set(about(s.name)));

  // one field at a time: its values together say which shelf it means, so one word that happens to be the same doesn't count
  const fields = new Map<string, { path: string[]; all: { from: number; s: Said }[] }>();
  its.forEach((r, from) => { for (const s of saidIn(r.value)) {
    const last = s.path.filter((p) => p !== '*').at(-1) ?? '';
    if (TELLS.test(last) && !(s.file && !/icon|sprite|texture|sound|script/i.test(last)) && !(last && s.path.length > 1 && /^(?:slug|id|key|name)$/i.test(last))) continue;
    const k = `${things[from]!.shelf}\n${s.path.join('/')}`, f = fields.get(k);
    if (f) f.all.push({ from, s }); else fields.set(k, { path: s.path, all: [{ from, s }] });
  } });
  const ties: Tie[] = [], gone: Gone[] = [], had = new Set<string>();
  for (const { path, all } of fields.values()) {
    const shelf = things[all[0]!.from]!.shelf, says = path.filter((p) => p !== '*'), hints = says.map(about).filter((h) => h.length);
    const hinted = (s: number) => hints.some((h) => h.every((w) => ofShelf[s]!.has(w)));
    const values = new Set(all.filter((x) => !NO_NAME.test(x.s.value)).map((x) => x.s.value));
    const hits = new Map<number, number>();
    for (const v of values) for (const s of new Set((byKey.get(v) ?? []).map((id) => things[id]!.shelf))) if (!NUMERAL.test(v) || hinted(s)) hits.set(s, (hits.get(s) ?? 0) + 1);
    const fits = [...hits].filter(([s, n]) => (hinted(s) ? n / values.size >= 0.3 : n / values.size >= 0.6 && (n > 1 || all[0]!.s.file))).sort(([a, n], [b, m]) => Number(hinted(b)) - Number(hinted(a)) || m - n);
    if (!fits.length) continue;
    const to = fits[0]![0], share = fits[0]![1] / values.size, told = saysIn(says) ?? saysIn([shelves[shelf]!.name]) ?? 'names', field = says.join(', ').replaceAll('_', ' ').trim();
    for (const { from, s } of all) {
      const id = (byKey.get(s.value) ?? []).find((x) => things[x]!.shelf === to) ?? (s.file ? byKey.get(s.value)?.[0] : undefined);
      if (id === undefined) {
        const lost = s.file ? !files.has(s.value) : hinted(to) && share >= 0.8 && fits[0]![1] >= 5 && /^[A-Za-z][\w.:-]*$/.test(s.value) && !words.has(s.value);
        if (lost && !NO_NAME.test(s.value)) gone.push({ from, field, value: s.value, like: to });
        continue;
      }
      const many = s.many ?? numberOf(s.beside, MANY), price = priceOf(s.beside), chance = numberOf(s.beside, CHANCE), level = levelOf(s.beside), top = s.beside === its[from]!.value;
      // a price beside a name is a price for it
      const how = told === 'names' && price !== undefined && !top ? 'sells' : told, once = `${from} ${id} ${how}`;
      if (id === from || had.has(once)) continue;
      had.add(once);
      ties.push({ from, to: id, how, field, ...(many !== undefined && !top ? { many } : {}), ...(price !== undefined && !top ? { price } : {}), ...(chance !== undefined && !top ? { chance } : {}), ...(level !== undefined && !top ? { level } : {}) });
    }
  }
  return { shelves, things, ties, gone, odd, world: NOWHERE, mark: '' };
}

const WORD = /[\w-]+(?:\.(?:tres|asset))?/g;
/** More names than this in several words, and each is taken as named somewhere: looking for all of them takes too long. */
const LONG_NAMES = 400;
/** A name of several words, such as "Iron Sword", is no word: it is looked for as it is. */
async function longNames(rows: Row[], texts: ReadonlyMap<string, string>, used: ReadonlySet<string>, words: Set<string>, said: Map<string, number>, rest: () => Promise<void>) {
  const names = [...new Set(rows.filter((r) => r.key !== r.file).map((r) => r.key))].filter((k) => !/^[\w-]+$/.test(k));
  if (names.length > LONG_NAMES) { for (const n of names) words.add(n); return; }
  if (names.length) for (const [f, t] of texts) {
    for (const n of names) { let at = t.indexOf(n); if (at < 0) continue; if (!used.has(f)) { words.add(n); continue; } for (; at >= 0; at = t.indexOf(n, at + n.length)) said.set(n, (said.get(n) ?? 0) + 1); }
    await rest();
  }
}

const kept = new Map<string, { tree: string; made: Promise<Content> }>();
/** What the game is filled with as it stands in the folder now, uncommitted work too. */
export async function contentOf(project: string): Promise<Content> {
  const tree = (await treeOf(project)).trim(), had = kept.get(project);
  if (had?.tree === tree) return had.made;
  const made = readContent(project, tree).then((c) => ({ ...c, mark: tree }));
  kept.set(project, { tree, made });
  made.catch(() => kept.delete(project));
  return made;
}

async function readContent(project: string, tree: string): Promise<Content> {
  const inside = (await git(project, ['rev-parse', '--show-prefix'])).trim(), sizes = new Map<string, number>(), odd: string[] = [];
  for (const l of (await git(project, ['ls-tree', '-r', '-l', '-z', '--full-tree', tree])).split('\0')) { const m = /^100\d+ blob \w+ +(\d+)\t([\s\S]+)$/.exec(l); if (m?.[2]!.startsWith(inside)) sizes.set(m[2]!.slice(inside.length), Number(m[1])); }
  const files = [...sizes.keys()], small = (f: string) => sizes.get(f)! <= (/\.(?:tmx|tmj|ldtkl?|tscn)$/i.test(f) ? BIG_LEVEL : BIG), home = posix.dirname(files.filter((f) => /(?:^|\/)project\.godot$/.test(f)).sort((a, b) => a.length - b.length)[0] ?? 'x');
  const isMeta = (f: string) => /\.(?:asset|cs)\.meta$/.test(f), data = files.filter(isData), big = [...new Set([...data, ...files.filter((f) => /\.(?:tmx|tmj|ldtkl?|tscn)$/i.test(f) && !NOT.test(f))])].filter((f) => !small(f));
  if (!data.length && !big.length && !files.some((f) => LEVELS.test(f) && !NOT.test(f))) return { ...NOTHING, odd };
  if (big.length) odd.push(`Too big to read here: ${big.slice(0, 3).join(', ')}${big.length > 3 ? ` and ${big.length - 3} more` : ''}.`);
  const own = (f: string) => (f.startsWith(inside) ? f.slice(inside.length) : ''), texts = new Map([...await filesAt(project, tree, (f) => { const o = own(f); return o !== '' && small(o) && (isData(o) || isRest(o) || isMeta(o)); })].map(([f, t]) => [own(f), t]));
  const unity = new Map([...texts].flatMap(([f, t]): [string, string][] => { const g = isMeta(f) && /^guid: (\w+)/m.exec(t)?.[1]; return g ? [[g, f.slice(0, -5)]] : []; }));
  const rows: Row[] = [], used = new Set<string>(), wrong: string[] = [], levels: Level[] = [], isLevel = new Set<string>(), read = (f: string) => texts.get(f), rest = breather();
  for (const [f, t] of texts) if (LEVELS.test(f) && !NOT.test(f)) { try { const l = levelsOf(t, f, home, read); levels.push(...l); if (l.length) isLevel.add(f); } catch { wrong.push(f); } await rest(); }
  for (const f of data) {
    const text = texts.get(f);
    if (text === undefined || isLevel.has(f)) continue;
    try { const l = rowsOf(text, f, { home, unity }); if (l.length) { rows.push(...l); used.add(f); } } catch { if (!wrong.includes(f)) wrong.push(f); }
    await rest();
  }
  if (wrong.length) odd.push(`Can’t be read: ${wrong.slice(0, 3).join(', ')}${wrong.length > 3 ? ` and ${wrong.length - 3} more` : ''}. Ask your agent to look.`);
  const words = new Set<string>(), said = new Map<string, number>();
  for (const [f, t] of texts) {
    if (isMeta(f)) continue;
    for (const m of t.matchAll(WORD)) if (used.has(f)) said.set(m[0], (said.get(m[0]) ?? 0) + 1); else words.add(m[0]);
    if (!used.has(f) && /\.(?:unity|prefab|asset)$/.test(f)) for (const m of t.matchAll(/guid: (\w+)/g)) { const to = unity.get(m[1]!); if (to) words.add(to); }
    await rest();
  }
  await longNames(rows, texts, used, words, said, rest);
  const c = tieRows(rows, words, new Set(files), odd, said);
  await rest();
  return { ...c, world: worldOf(levels, c, texts) };
}
