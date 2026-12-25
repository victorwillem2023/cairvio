// A change said in the chat, as text the owner reads where the answer is (npm run picture, and every hand-over): the headline
// and a short paragraph, the way a request goes as a row of boxes (lib/textfigure.mjs), the app's parts with the changed files
// under them, each value the change moved as a figure (bars, a line, a list), and what is worth checking. The plan before the
// build in the same form. And what they are made from: the builder's brief, the diff, the review's findings. Pure: data in, lines out.
import { briefSections, sectionsAt, sectionWords } from './briefsteps.mjs';
import { sayValue } from './figures.mjs';
import { WIDTH, bars, chain, rise, table, tree, wrap } from './textfigure.mjs';

/** A unified diff of several files (git diff, any context) as { path: [[sign, text], ...] }; sign is ' ', '+' or '-'. A file
 * whose diff says it is binary gets null. Each file is found by its own header, so a path with spaces is read whole. */
export function parsePatch(text, paths) {
  const out = {};
  for (const chunk of String(text ?? '').split(/^diff --git /m).slice(1)) {
    const path = paths.find((p) => chunk.startsWith('a/' + p + ' b/' + p + '\n'));
    if (!path) continue;
    const at = chunk.indexOf('\n@@');
    if (/^Binary files .* differ$/m.test(at < 0 ? chunk : chunk.slice(0, at))) { out[path] = null; continue; }
    const lines = [];
    let inHunk = false;
    for (const l of chunk.split('\n')) {
      if (l.startsWith('@@')) { inHunk = true; continue; }
      if (!inHunk || l.startsWith('\\')) continue;
      if (l[0] === ' ' || l[0] === '+' || l[0] === '-') lines.push([l[0], l.slice(1).replace(/\r$/, '')]);
    }
    out[path] = lines;
  }
  return out;
}

/** The review's findings (workflow/specs/<topic>.review.txt, a numbered list as /review writes it) with the file each names:
 * [{ n, text, path, line }]; path is one of the paths given (a short path that ends one counts), or null when it names none. */
export function findingsOf(text, paths) {
  const items = [];
  for (const l of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*(?:>\s*)?(\d+)[.)]\s+(.*)$/.exec(l);
    if (m) items.push({ n: Number(m[1]), text: m[2].trim() });
    else if (items.length && /^\s*(?:>\s*)?\s+\S/.test(l) && !/Needed from you/i.test(l)) items.at(-1).text += ' ' + l.trim().replace(/^>\s*/, '');
  }
  return items.map((f) => {
    for (const m of f.text.matchAll(/([\w@()[\].-]+(?:\/[\w@()[\].-]+)*\.[A-Za-z]\w*)(?::(\d+))?/g)) {
      // "(src/a.ts:4)": the bracket around it is the sentence's, unless the path closes it, as in (auth)/page.ts
      const name = m[1].includes(')') ? m[1] : m[1].replace(/^[([]+/, '');
      const path = paths.find((p) => p === name || p.endsWith('/' + name));
      if (path) return { ...f, path, line: m[2] ? Number(m[2]) : null };
    }
    return { ...f, path: null, line: null };
  });
}


// a code name in a sentence meant for the owner: a file, a function, a constant, anything in backticks
// (a word like iPhone, macOS or Node.js is no code name: a camel name has two small letters first and a small one after the capital)
const CODE_NAME = /\x60[^\x60]+\x60|\b[a-z][\w-]*\.(?:[mc]?[jt]sx?|rs|py|go|css|html|json|md|sql|ya?ml)\b|\b[a-z]{2,}[A-Z][a-z][A-Za-z0-9]*\b|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\b[a-z]+_[a-z0-9_]+\b|\b\w+\(\)/g;

/**
 * The top of the change's text, as written for it: workflow/specs/<topic>.brief.txt, by the agent that built the change, before
 * the hand-over ("Headline: <what it does for the person>", then per thing people notice "Card: <title>", "Before: ...",
 * "Now: ...", and "Files: a.ts, b.ts" when the card should say whether its files were planned). Without one: the spec's
 * End state line as the headline, written before the build. { headline, from:
 * 'brief' | 'plan' | null (where the headline comes from), wrote: the builder wrote any of it, cards: [{ title, before, now, files }],
 * names: [code names the written lines use] }.
 */
export function briefOf(text, spec) {
  const cards = [], named = [], whys = [];
  let headline = null;
  // the sections (a rule, a strip, the path, the steps: lib/briefsteps.mjs) come after the cards, and are theirs
  const all = String(text ?? ''), at = sectionsAt(all), sections = briefSections(all);
  for (const l of (at < 0 ? all : all.slice(0, at)).split(/\r?\n/)) {
    const m = /^\s*(headline|card|before|now|files|name)\s*:\s*(.*?)\s*$/i.exec(l);
    const k = m?.[1].toLowerCase();
    // a figure the script found, named by the builder: its code name, then a few words (the words alone are shown)
    if (k === 'name') { const [code, words] = m[2].split(/\s*\|\s*/); named.push({ code: code.trim(), t: (words ?? '').trim() }); continue; }
    // an empty "Card:" still starts a card, so the lines under it never land in the one before
    if (!m || (!m[2] && k !== 'card')) continue;
    if (k === 'headline') headline = m[2];
    else if (k === 'card' || !cards.length) cards.push({ title: k === 'card' ? m[2] : '', before: '', now: '', files: [] });
    const c = cards.at(-1);
    if (k === 'before' || k === 'now') c[k] = m[2];
    if (k === 'files') c.files = m[2].split(',').map((f) => f.trim()).filter(Boolean);
  }
  const s = String(spec ?? '');
  // a line still as the template has it ("<the best version ...>") says nothing
  const said = (t) => (t && !t.startsWith('<') ? t : null);
  const end = said(/^End state:\s*(.+?)\s*$/im.exec(s)?.[1]?.split(/\s+This spec:/)[0].trim());
  const from = headline ? 'brief' : end ? 'plan' : null;
  const kept = cards.filter((c) => c.title || c.before || c.now);
  // why a file the plan did not name is in the change: its file, then one line; anywhere, beside its Step too
  for (const l of all.split(/\r?\n/)) { const w = /^\s*why\s*:\s*(.*?)\s*\|\s*(.*?)\s*$/i.exec(l); if (w && w[1] && w[2]) whys.push({ file: w[1], t: w[2] }); }
  // the word limits (a card's title and values six words each, a step's sentence and its before ten): longer is said at the
  // hand-over, to be shortened, and never shown cut
  const long = [], words = (t) => (t.match(/\S+/g) ?? []).length;
  const cut = (t, n, what) => { if (words(t) > n) long.push(what + ' has ' + words(t) + ' words, at most ' + n + ': "' + t + '"'); return t; };
  if (headline && words(headline) > 15) long.push('Headline: has ' + words(headline) + ' words, at most 15 (one sentence)');
  for (const c of kept) { cut(c.title, 6, 'Card:'); cut(c.before, 6, 'Before:'); cut(c.now, 6, 'Now:'); }
  for (const st of sections.steps) for (const r of st.rows) { cut(r.t, 10, 'a step'); cut(r.before, 10, "a step's before"); }
  const cardWords = kept.reduce((n, c) => n + words(c.title) + words(c.before) + words(c.now), 0);
  if (cardWords > 60) long.push('the cards have ' + cardWords + ' words, at most 60: say less, or leave it to the figures');
  const written = [headline, ...kept.flatMap((c) => [c.title, c.before, c.now]), ...named.map((x) => x.t).filter(Boolean), sectionWords(sections)].join('\n');
  const any = sections.rules.length + sections.strips.length + sections.steps.length + (sections.path ? 1 : 0);
  return { headline: headline ?? end, from, wrote: !!headline || kept.length > 0 || any > 0 || named.length > 0 || whys.length > 0, cards: kept, named, whys, long, sections, names: [...new Set(written.match(CODE_NAME) ?? [])] };
}

/** What a file says it is for, from its diff lines: the first sentence of the comment it opens with, at most 90 characters;
 * '' when it opens with code or the sentence is longer (never cut: a cut sentence reads worse than none). A removed file is
 * read as it was. */
export function openingWords(lines) {
  const all = lines ?? [];
  const kept = all.some(([s]) => s !== '-') ? all.filter(([s]) => s !== '-') : all;
  const out = [];
  for (const [, t] of kept) {
    const l = t.trim();
    if (!out.length && (!l || l.startsWith('#!') || /^['"]use strict['"];?$/.test(l))) continue;
    // a banner (// ======) is no words
    if (/^(?:\/\/[/!]?|#|\/?\*+\/?)\s*[=\-*#~_]{3,}\s*$/.test(l)) continue;
    // a # comment has a space after it: a style sheet's #id and Rust's #[...] are code
    const m = /^(?:\/\/[/!]?|#(?=\s|$)|\/\*\*?|\*\/?|--|<!--|"""|''')\s?(.*?)(?:\*\/|-->|"""|''')?$/.exec(l);
    if (!m) break;
    if (m[1]) out.push(m[1]);
    else if (out.length) break;
  }
  // a bracket with a card number, a code name or a path in it is for the code's readers, not the owner's
  const first = out.join(' ').split(/(?<=[.;:!?])\s|\s—\s/)[0].replace(/\s*\([^()]*(?:#\d|\x60|\/|\.(?:[mc]?[jt]sx?|rs|py|go|css|html|json|md|sql|ya?ml)\b)[^()]*\)/g, '').replace(/\x60([^\x60]*)\x60/g, '$1').replace(/\s*\([^()]*$/, '').replace(/[.:;]$/, '').trim();
  return first.length <= 90 ? first : '';
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A review finding for the owner: its first sentence without the file, the line or the tag the review puts in brackets,
 * and its label: "No test" for a finding tagged (tests), else "Fault". */
export function findingWords(text) {
  const t = String(text ?? '');
  const tags = [...t.matchAll(/\(([a-z]+(?: [a-z]+)?)\)/g)].map((m) => m[1]);
  // a bracket with a path or a file name in it (src/a.ts:4, cache.ts) is the code's; an example in a bracket stays
  const first = t.replace(/\s*\([^()]*(?:\/|\b[a-z][\w-]*\.(?:[mc]?[jt]sx?|rs|py|go|css|html|json|md|sql|ya?ml|toml)\b)[^()]*\)/g, '').replace(/\s*\([a-z]+(?: [a-z]+)?\)/g, '')
    .split(/(?<=[.!?])\s+(?=[A-Z])/)[0].replace(/\s+([.,;:])/g, '$1').trim();
  return { text: cap(first), pill: tags.includes('tests') ? 'No test' : 'Fault' };
}

/** A file's name in the text: what the brief says an unplanned file is for (its Step's title, else its card's), its step's title
 * (the brief's, else its opening words), else its file name. */
export const titleOf = (d, n) => (n.what || d.steps?.[n.id]?.title ? cap(n.what || d.steps[n.id].title) : n.path.slice(n.path.lastIndexOf('/') + 1));
export const stOf = (n) => (n?.kind === 'added' ? 'new' : n?.kind === 'removed' ? 'removed' : n?.kind === 'changed' ? 'changed' : 'same');

/** The way a request goes: the brief's Path (its stops marked from their files), else the one read from the imports. */
export function stopsOf(d) {
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  if (d.path?.length) return { by: 'brief', stops: d.path.map((s) => ({ title: s.title, id: s.id, st: s.id ? (s.added ? 'new' : s.removed ? 'removed' : 'changed') : 'same' })) };
  if (!d.way || d.way.length < 2) return null;
  return { by: 'code', stops: d.way.map((s) => ({ title: s.title, id: s.id, st: s.changed ? (s.id ? stOf(byId.get(s.id)) : 'changed') : 'same' })) };
}

/** What needs the owner's look, one line each: a file the plan did not name, a review finding, a broken rule, code that moved
 * and changed, and the verdict's other warnings. [{ pill, text, id }] */
export function looksOf(d) {
  const app = d.nodes.filter((n) => n.app && n.kind !== 'affected');
  const name = new Map(d.parts.map((p) => [p.part, p.name]));
  const out = [];
  const notIn = app.filter((n) => n.unplanned);
  // a few files one line each; many, one line per part
  if (notIn.length <= 4) for (const n of notIn) out.push({ pill: 'Not planned', text: titleOf(d, n) + ' changed, but the plan did not mention it, so check why' + (n.why ? ' (the agent: ' + n.why + ')' : ''), id: n.id });
  else for (const [p, ns] of notIn.reduce((m, n) => m.set(n.part, [...(m.get(n.part) ?? []), n]), new Map())) out.push({ pill: 'Not planned', text: ns.length + ' files in ' + (name.get(p) ?? p) + ' changed, but the plan did not mention them, so check why', id: null });
  for (const f of d.findings) { const w = findingWords(f.text); out.push({ pill: w.pill, text: w.text, id: f.id ?? null }); }
  for (const l of d.links.filter((x) => x.bad)) out.push({ pill: 'Breaks a rule', text: cap(l.bad.why || l.bad.rule), id: l.from });
  for (const n of d.nodes) for (const m of d.steps?.[n.id]?.moved ?? []) if (m.changed.length) out.push({ pill: 'Moved and changed', text: cap(m.from) + ' moved to ' + titleOf(d, n) + ' and changed on the way, so check that was meant', id: n.id });
  // the verdict's warnings no line above says already (a new link between parts, a new part, a file that changes often)
  const v = d.verdict;
  if (v?.word === 'Watch' && !/plan did not name|rule of the project forbids/.test(v.text)) {
    const often = /^the file (\S+) changed (\d+) times/i.exec(v.text), n = often && app.find((x) => x.path.endsWith('/' + often[1]) || x.path === often[1]);
    out.push(often ? { pill: 'Often changed', text: (n ? titleOf(d, n) : 'One file') + ' has changed ' + often[2] + ' times in 3 months, so check it still does one job', id: n?.id ?? null }
      : { pill: 'Watch', text: cap(v.text), id: null });
  }
  return out;
}

/**
 * A value the change moved, as a figure in text, its title first: two bars (before, now) for a number that moved, a line for a
 * value with a floor and a cap, a list for who it takes, what it picks and where it does nothing, the old value and the new for
 * a text or a yes/no. Every number is read from the code (lib/figures.mjs); the title is the project's name for it (workflow/names.json).
 */
export function figureText(f) {
  const say = (v) => sayValue(v, f.unit), num = typeof f.now === 'number' && (f.was === undefined || typeof f.was === 'number');
  let body;
  if (f.kind === 'size') {
    // how big it really is: a bar per kind of file, as long as its count; the app's code full, the rest lighter
    body = bars(f.groups.map((g) => ({ label: g.label, value: g.files, say: g.files + (g.files === 1 ? ' file' : ' files'), soft: g.k !== 'app',
      note: g.binary === g.files ? 'not text' : g.lines + (g.lines === 1 ? ' line' : ' lines') + (g.binary ? ', ' + g.binary + ' not text' : '') })), { width: 24 });
  } else if (f.kind === 'takes') {
    // who it takes: its two answers, each with its cases; a case added, moved or taken out says so
    const ruled = f.otherwise === 'yes' ? 'no' : 'yes';
    const side = (k) => hang((k === f.otherwise ? (k === 'yes' ? 'Yes, otherwise' : 'No, otherwise') : (k === 'yes' ? 'Yes when' : 'No when')) + ': ' + (f.sides[k] ?? []).map((c) => c.t + (c.st === 'new' ? ' (new)' : c.st === 'moved' ? ' (moved here)' : c.st === 'gone' ? ' (taken out)' : '')).join(', '), 4, WIDTH - 2);
    body = [...side(ruled), ...side(f.otherwise)];
  } else if (f.kind === 'picks') {
    // which one it picks: a row per outcome, when each is picked beside it; a new one marked (all new: the whole choice is new)
    const mark = (o) => o.fresh && !f.options.every((x) => x.fresh);
    body = f.options.flatMap((o) => hang(o.v + ': ' + (o.when ? 'when ' + o.when : 'otherwise') + (mark(o) ? ' (new)' : ''), 4, WIDTH - 2));
  } else if (f.kind === 'stops') {
    body = ['It does nothing when', ...f.stops.map((s) => '  x ' + s.t + (s.fresh ? '  (new)' : ''))];
  } else if (f.kind === 'range') {
    // the floor, the slope and the cap as a line: the value against what it grows with
    const x1 = f.min / f.k, x2 = f.max / f.k, sx = (x) => sayValue(Math.round(x * 10) / 10, f.inUnit);
    body = [...rise({ low: say(f.min), high: say(f.max), from: sx(x1), to: sx(x2), x1, x2, under: f.inputWords ?? '' }), ...(f.was ? ['was ' + sayValue(f.was.min, f.unit) + ' up to ' + sayValue(f.was.max, f.unit)] : [])];
  } else if (f.shape?.kind === 'batch') {
    // a batch, as squares (at most 24 drawn)
    const n = Number(f.now);
    body = ['■'.repeat(Math.max(1, Math.min(n, 24))) + (n > 24 ? '…' : '') + '  ' + say(f.now) + ' at a time' + (f.was === undefined ? ' (new)' : ', was ' + say(f.was))];
  } else if (f.shape?.kind === 'wait') {
    // a wait, as a line: what starts it, the pause, then what runs
    body = [(f.shape.again ? 'each change' : 'it starts') + ' ──┤ wait ' + say(f.now) + (f.was === undefined ? '' : ', was ' + say(f.was)) + ' ├──► then it runs'];
  } else if (f.was === undefined) body = [say(f.now) + '  (new)'];
  else if (num) body = bars([{ label: 'before', value: f.was, say: say(f.was), soft: true }, { label: 'now', value: f.now, say: say(f.now) }], { width: 24 });
  else body = [say(f.was) + '  →  ' + say(f.now)];
  return [...wrap(f.title, WIDTH), ...body.map((l) => '  ' + l), ...(f.why ? wrap('Why, in the agent\'s words: ' + f.why, WIDTH - 2).map((l) => '  ' + l) : [])];
}

/** A list said as people say it: "a", "a and b", "a, b and c". */
const said = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1));

/** The opening paragraph under the headline, in whole sentences made from what the text shows: where in the app the change
 * sits, whether anything needs a look, and where the words come from. It repeats no figure: those follow it. */
export function ledeOf({ touched = [], still = 0, looks = 0, wrote = true, from = null, stale = false }) {
  const out = [];
  // mid-sentence only a leading "The", "A" or "Our" starts small ("the app's rules"); any other name keeps its capital
  const low = (t) => t.replace(/^(The|A|An|Our|Your) /, (w) => w.toLowerCase());
  if (touched.length) out.push('This change touches ' + said(touched.map(low)) + (still ? ', and leaves the other ' + (still === 1 ? 'part' : still + ' parts') + ' of the app as ' + (still === 1 ? 'it was' : 'they were') : '') + '.');
  out.push(!looks ? 'Nothing in it needs a special look.' : (looks === 1 ? 'One thing is worth checking' : looks + ' things are worth checking') + ', listed at the end.');
  if (!wrote) out.push('The agent wrote no summary, so this was put together from ' + (from === 'card' ? 'the card and the code' : from === 'plan' ? 'the plan and the code' : 'the code alone') + '.');
  else if (stale) out.push('The agent wrote its summary before its last change, so parts of it may be out of date.');
  if (wrote && from === 'card') out.push('The headline is the card\'s title.');
  return out.join(' ');
}

/** Text on lines of at most room characters (the figure's width, less what is put in front of them), the ones after the first set in by n. */
const hang = (text, n = 2, room = WIDTH) => wrap(text, room - n).map((l, i) => (i ? ' '.repeat(n) : '') + l);
const block = (title, lines) => (lines.length ? ['', title, ...lines] : []);
const lookLines = (looks) => looks.flatMap((x) => wrap(x.pill + ': ' + x.text, WIDTH - 2).map((l, i) => (i ? '  ' : '! ') + l));
const unchanged = (names) => (names.length ? hang('Unchanged: ' + (names.length <= 5 ? said(names) : names.slice(0, 4).join(', ') + ' and ' + (names.length - 4) + ' more parts')) : []);

/** The change's data with what its text needs filled in: an unplanned file with no words of its own gets its opening words. */
export const filled = (data) => ({ ...data, nodes: (data.nodes ?? []).map((n) => (n.app && n.unplanned && n.what == null ? { ...n, what: openingWords(n.lines) } : n)), links: data.links ?? [], findings: data.findings ?? [], parts: data.parts ?? [] });

/**
 * The change as text, in this order and nothing else: the headline and its opening paragraph, where a request goes, where in
 * the app, what is different (at most six figures, then how big it is, then the builder's own Before and Now), and what is
 * worth checking. data: { topic, verdict, brief, figures, size, steps, path, way, appPartNames, parts: [{ part, name }],
 * nodes: [{ id, path, part, kind: 'added'|'changed'|'removed'|'affected', app, unplanned, what, why, lines }], links: [{ from,
 * to, bad: { rule, why } | null }], findings: [{ n, text, id, line }], names: { path: name } }. Lines, for a code block.
 */
export function changeText(data) {
  const d = filled(data), b = d.brief ?? { headline: null, from: null, cards: [], names: [] };
  const name = new Map(d.parts.map((p) => [p.part, p.name]));
  const app = d.nodes.filter((n) => n.app && n.kind !== 'affected');
  // where in the app: its parts, the touched ones first
  const listed = d.appPartNames ?? d.parts.filter((p) => d.nodes.some((n) => n.part === p.part && (n.app || n.kind === 'affected')));
  const order = [...d.parts.filter((p) => listed.some((x) => x.part === p.part)), ...listed.filter((x) => !d.parts.some((p) => p.part === x.part))];
  const touched = order.filter((p) => app.some((n) => n.part === p.part)), still = order.filter((p) => !touched.includes(p));
  // parts of the change only outside the listed ones (a file under the roots the gate does not read) still show
  for (const p of new Set(app.map((n) => n.part))) if (!touched.some((x) => x.part === p)) touched.push({ part: p, name: name.get(p) ?? p });
  const looks = looksOf(d);
  const out = [...wrap(cap(b.headline) || 'What ' + d.topic + ' changes', WIDTH), ...wrap(ledeOf({ touched: touched.map((p) => p.name), still: still.length, looks: looks.length, wrote: !!b.wrote, from: b.from, stale: b.stale }), WIDTH)];
  if (b.names?.length) out.push(...wrap('Some of the agent\'s lines use names from the code (' + b.names.join(', ') + '): ask for them in plain words.', WIDTH));
  const way = stopsOf(d);
  if (way) out.push(...block('Where it goes', chain(way.stops.map((s) => ({ title: cap(s.title), mark: s.st === 'same' ? '' : s.st })))));
  // a touched part with its changed files under it, each by its name; many files: the first six, the rest counted
  const own = d.names ?? {}, fileName = (n) => cap(own[n.path] || titleOf(d, n));
  const items = (ns) => [...ns.slice(0, ns.length > 8 ? 6 : 8).map((n) => ({ text: fileName(n), mark: stOf(n) + (n.unplanned ? ', not planned' : '') })), ...(ns.length > 8 ? [{ text: 'and ' + (ns.length - 6) + ' more files', mark: '' }] : [])];
  if (touched.length) out.push(...block('Where in the app', [...tree(touched.map((p) => ({ title: p.name, items: items(app.filter((n) => n.part === p.part)) }))), ...unchanged(still.map((p) => p.name))]));
  // what is different: the figures, then the builder's cards, Before and Now (no sentences from the plan)
  const isNot = (c) => c.files.some((f) => app.some((n) => n.unplanned && (n.path === f || n.path.endsWith('/' + f))));
  const figs = [...(d.figures ?? []).slice(0, 6), ...(d.size ? [d.size] : [])], cards = b.cards ?? [];
  const source = (figs.length ? 'Every number here was read from the code.' : '') + (cards.length ? (figs.length ? ' The lines without a figure are' : ' These lines are') + ' the agent\'s own words' + (b.stale ? ', written before its last change.' : '.') : '');
  out.push(...block('What is different', [...figs.flatMap((f, i) => [...(i ? [''] : []), ...figureText(f)]), ...(figs.length && cards.length ? [''] : []),
    ...cards.flatMap((c) => wrap(c.title + (isNot(c) ? ' (not planned)' : '') + ': ' + (c.before ? c.before + ' → ' : '') + c.now, WIDTH)), ...(source ? wrap('(' + source.trim() + ')', WIDTH) : [])]));
  out.push(...block('Worth checking', lookLines(looks)));
  return out;
}

/**
 * Each changed file of the app in words, for the owner who asks what happened inside (npm run picture -- <topic> --built
 * --words): the builder's sentences for the steps that changed, each marked new or changed from the code, the rest counted;
 * the changed steps no sentence names, in the code's words; a file with no words written, by its changed functions.
 */
export function stepsText(data) {
  const d = filled(data), out = [];
  for (const n of d.nodes.filter((x) => x.app && x.kind !== 'affected')) {
    const s = d.steps?.[n.id], w = s?.written;
    if (s?.sameAs) continue;
    out.push(...(out.length ? [''] : []), titleOf(d, n) + '  (' + stOf(n) + (n.unplanned ? ', not planned' : '') + ')');
    if (w?.about) out.push(...wrap(w.about, WIDTH - 2).map((l) => '  ' + l));
    // a sentence whose steps could not be checked against the code is still said, unmarked
    const rows = [...(w?.rows ?? []).filter((r) => r.st !== 'same').map((r) => [r.st ?? '', r.t + (r.before ? ' (before: ' + r.before + ')' : '')]), ...(w?.unsaid ?? []).map((u) => [u.st, u.t + ' (as the code says it)']),
      ...(w ? w.outside : (s?.fns ?? []).filter((f) => f.st !== 'moved').map((f) => ({ st: f.st, t: f.title }))).map((x) => (x.st === 'movedChanged' ? ['changed', x.t + ' (moved here, and changed on the way)'] : [x.st, x.t]))];
    out.push(...table(rows, { most: [8, WIDTH - 12] }).map((l) => '  ' + l));
    const same = (w?.rows ?? []).filter((r) => r.st === 'same').length;
    if (same) out.push('  ' + same + ' more ' + (same === 1 ? 'step' : 'steps') + ', as before');
    for (const g of w?.gone ?? []) out.push(...hang('gone     ' + g, 9, WIDTH - 2).map((l) => '  ' + l));
    if (!rows.length && !same) out.push('  ' + (n.kind === 'removed' ? 'Removed.' : 'No words written for it.'));
    // a closer look at one change: what it picks when, what it matches, the value before and now, a note
    for (const c of w?.closer ?? []) out.push(...['A closer look: ' + c.title, ...c.pick.map((p) => 'when ' + p.when + ': ' + p.then + (p.sub ? ' (' + p.sub + ')' : '')), ...(c.match.length ? [c.match.map((m) => m.t + (m.changed ? ' (changed)' : '')).join(', ')] : []),
      ...(c.before || c.now ? [(c.before ? c.before + ' → ' : '') + c.now] : []), ...(c.note ? [c.note] : [])].flatMap((t, i) => hang(t, 2, WIDTH - 4).map((l) => (i ? '    ' : '  ') + l)));
  }
  return out;
}

/**
 * The plan before it is built, in the same form: its End state as the headline, the verdict, the way a request goes with the
 * parts it changes marked, the parts with the files under them by the spec's words, and what to look at.
 * { topic, headline, verdict, line: [{ title, sub, st }], parts: [{ name, files: [{ title, st }] }], untouched: [name], looks: [{ pill, text }] }
 */
export function planText({ topic, headline = null, verdict = null, line = [], parts = [], untouched = [], looks = [] }) {
  const out = wrap(cap(headline) || 'The plan for ' + topic, WIDTH);
  if (verdict) out.push(...wrap(verdict.word + ': ' + verdict.text, WIDTH));
  if (line.length > 1) out.push(...block('Where it goes', chain(line.map((s) => ({ title: cap(s.title) + (s.sub ? ': ' + s.sub : ''), mark: s.st === 'changed' ? 'changes' : '' })))));
  if (parts.length) out.push(...block('Where in the app', [...tree(parts.map((p) => ({ title: p.name, items: p.files.map((f) => ({ text: cap(f.title), mark: f.st === 'changed' ? 'changes' : f.st })) }))), ...unchanged(untouched)]));
  out.push(...block('Worth checking', lookLines(looks)));
  return out;
}
