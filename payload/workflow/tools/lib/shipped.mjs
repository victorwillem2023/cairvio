// What each shipped card took (no I/O here; workflow/tools/shipped.mjs keeps and shows the records, session.mjs --finish writes
// one per feature): the size of the change, the days, the rounds with the owner, what the review found and which files got in
// the way. The plan side of a card is its labels; this is the other side, so the kit can compare them instead of asking the
// owner to remember:
//   calibrate    what a small, medium and large card really are here (lib/rank.mjs then counts effort with those numbers), the
//                areas where cards run bigger than their label, and the cards that were far bigger than they looked
//   hardFiles    the files builders said got in the way of more than one card (lib/hotspots.mjs makes them a suggestion)
//   areaFiles    the files the cards of an area usually change (lib/cardcode.mjs: what the next card of that area will touch)
//   tookLines    all of it as text, for npm run shipped and the weekly retro
// The records live in git's common folder (workflow-shipped.jsonl, a line each): no commit, and every session folder of the
// project writes to the same file.

import { inMode } from './standalone.mjs';

export const FILE = 'workflow-shipped.jsonl';
/** The kinds of review finding a record counts, so they add up over cards (.claude/skills/review/SKILL.md asks them in this order). */
export const FINDINGS = ['missing', 'extra', 'tests', 'two-ways', 'messier', 'rule-copied', 'safety', 'data', 'other'];
const SAY = { missing: 'something the spec asked for was missing', extra: 'something was built that the spec never asked for', tests: 'a test that would not catch its mistake',
  'two-ways': 'a second way of doing one job', messier: 'code that grew messier to fit the change', 'rule-copied': 'a rule written a second time', safety: 'a safety finding', data: 'an unsafe data change', other: 'another finding' };
const EFFORTS = ['small', 'medium', 'large'];
// files a script writes: they say nothing about the size of the work
export const GENERATED = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|go\.sum|uv\.lock)$|^docs\/(MAP|README)\.md$/;

/** A ship's own work in tokens: what was new (fresh input, what was written to the cache: file reads, tool results) and the
 * output (its tokenParts); the cached re-reads cost about a tenth and are left out. */
/** A label's typical tokens: { tokens, tokensIn: 'new' } from the records with parts, else 'all' from the totals kept before them. */
const tokensOf = (mine) => {
  const work = mine.map(workTokens).filter((n) => n != null);
  const all = mine.filter((r) => r.measure === 'chats' && r.tokens).map((r) => r.tokens);
  return work.length ? { tokens: Math.round(median(work)), tokensIn: 'new' } : all.length ? { tokens: Math.round(median(all)), tokensIn: 'all' } : { tokens: null, tokensIn: null };
};
export const workTokens = (r) => (r.measure === 'chats' && r.tokenParts ? r.tokenParts.fresh + r.tokenParts.written + r.tokenParts.output : null);
const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round1 = (n) => Math.round(n * 10) / 10;
const word = (labels, group) => labels.map((l) => new RegExp(`^${group}:\\s*(.+)$`, 'i').exec(l)?.[1]?.trim().toLowerCase()).find(Boolean);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const tag = (r) => (r.cards.length ? r.cards.map((n) => `#${n}`).join(', ') : r.topic);

/** `git diff --numstat --no-renames` as [{ file, lines }], without the files a script writes (a binary file counts 0 lines). */
export function parseNumstat(text) {
  return String(text ?? '').split(/\r?\n/).map((l) => /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(l)).filter(Boolean)
    .map((m) => ({ file: m[3], lines: (Number(m[1]) || 0) + (Number(m[2]) || 0) })).filter((f) => !GENERATED.test(f.file));
}

/**
 * One record, from what the finish knows: { at, topic, cards, subject, started, days, files, added, lines, effort, areas, type, tokens, kit, rounds }.
 * `tokens` and `rounds` come from the chats (lib/chatwork.mjs; `measure: 'chats'`, so they are compared only with records
 * measured the same way); `tokensWhy` says why there are none.
 * `kit`: the kit version the project had then (workflow/record), so what cards cost can be compared across kit updates.
 * `labels`: the labels of its cards together; the effort is the biggest of them (cards built as one are as big as the biggest).
 */
export function shipRecord({ topic, cards = [], subject = '', at = new Date(), started = null, numstat = '', added = null, labels = [], areas = [], types = [], tokens = null, tokenParts = null, turns = null, tokensWhy = null, rounds = null, kit = null, sizedFrom = null, gate = null }) {
  const changed = parseNumstat(numstat);
  const efforts = labels.map((l) => /^effort:\s*(\w+)/i.exec(l)?.[1]?.toLowerCase()).filter((e) => EFFORTS.includes(e));
  const begun = started ? new Date(started) : null;
  return {
    at: new Date(at).toISOString(), topic, cards: cards.map(Number).filter(Boolean), subject,
    started: begun && !Number.isNaN(begun.getTime()) ? begun.toISOString() : null,
    days: begun && !Number.isNaN(begun.getTime()) ? Math.max(0, Math.round((new Date(at) - begun) / 86_400_000)) : null,
    files: changed.map((f) => f.file), lines: changed.reduce((t, f) => t + f.lines, 0),
    // the files the card made new (`git diff --name-only --diff-filter=A`): npm run health's new files a card (lib/seams.mjs workPerCard)
    ...(added == null ? {} : { added: String(added).split(/\r?\n/).map((f) => f.trim()).filter((f) => f && !GENERATED.test(f)) }),
    effort: EFFORTS.findLast((e) => efforts.includes(e)) ?? null,
    // the effort before the card was sized for its area: the area's measure compares with it, or it would drift back to 1
    ...(sizedFrom && EFFORTS.includes(sizedFrom) && sizedFrom !== EFFORTS.findLast((e) => efforts.includes(e)) ? { sizedFrom } : {}),
    areas: areas.filter((a) => labels.includes(a)), type: types.find((t) => labels.includes(t)) ?? null,
    tokens: tokens || null, ...(tokens && tokenParts ? { tokenParts, turns } : {}), ...(tokens ? {} : tokensWhy ? { tokensWhy } : {}), measure: 'chats', kit: kit || null, rounds: rounds ?? null, review: null, hard: [],
    // how long its gate:ship took (lib/shippass.mjs shipTimeOf): where the time of a ship goes, the whole suite or not
    ...(gate ? { gate } : {}),
  };
}

/** The records of a file's text, oldest first (a line that is no record is left out). */
export function parseRecords(text) {
  return String(text ?? '').split(/\r?\n/).filter((l) => l.trim()).flatMap((l) => { try { const r = JSON.parse(l); return r?.topic && Array.isArray(r.files) ? [{ cards: [], areas: [], hard: [], ...r }] : []; } catch { return []; } });
}
export const recordsText = (records) => records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : '');

/** The records with `record` added; a finish of the same topic within two weeks (a pull request finished again) replaces its
 *  earlier one and keeps what was noted on it (rounds only when they were noted, a correction of the count). */
export function addRecord(records, record) {
  const at = records.findLastIndex((r) => r.topic === record.topic && new Date(record.at) - new Date(r.at) < 14 * 86_400_000);
  if (at < 0) return [...records, record];
  const old = records[at];
  // a record from before the count (no measure) holds rounds the builder noted
  const noted = old.roundsNoted || (old.rounds != null && !old.measure) ? { rounds: old.rounds, roundsNoted: true } : { rounds: record.rounds ?? old.rounds };
  return [...records.slice(0, at), { ...record, started: record.started ?? old.started, days: record.days ?? old.days, ...noted, review: record.review ?? old.review, others: record.others?.length ? record.others : old.others, hard: old.hard }, ...records.slice(at + 1)];
}

// "other=2 (naming; dead code)": the parts, a comma or semicolon inside the brackets kept with its words
const reviewParts = (text) => String(text).split(/[,;]+(?![^(]*\))/).map((p) => /^\s*([\w-]+)\s*(?:[=:]\s*(\d+))?\s*(?:\(([^)]*)\))?\s*$/.exec(p)).filter(Boolean)
  .map((m) => ({ kind: FINDINGS.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : 'other', name: m[1].toLowerCase(), n: Number(m[2]) || 1, words: m[3]?.trim() || null }));

/** "two-ways=1, tests=2" (or "none") as { kind: count }; a kind the list does not have counts as "other". Null when nothing was said. */
export function parseReview(text) {
  if (text == null || !String(text).trim()) return null;
  const out = {};
  if (/^none$/i.test(String(text).trim())) return out;
  for (const p of reviewParts(text)) out[p.kind] = (out[p.kind] ?? 0) + p.n;
  return out;
}

/** What the "other" findings were, in the builder's words: other=2 (naming; dead code) and an unknown kind's own name. */
export function otherWords(text) {
  if (text == null || /^\s*none\s*$/i.test(String(text))) return [];
  return reviewParts(text).filter((p) => p.kind === 'other').flatMap((p) => (p.words ? p.words.split(/\s*;\s*/) : p.name !== 'other' ? [p.name] : [])).filter(Boolean).map((w) => w.slice(0, 60));
}

/** "src/core/plan.ts: every caller builds its own week" as { file, why }, or null when it names no file. */
export function parseHard(text) {
  const m = /^\s*([^\s:]+\.[A-Za-z0-9]+)\s*:\s*(.+?)\s*$/.exec(String(text ?? ''));
  return m ? { file: m[1].replace(/\\/g, '/'), why: m[2].slice(0, 200) } : null;
}

/** The records with what the builder noted added to the last one of `topic`: { records, found }. */
export function withNote(records, topic, { rounds = null, review = null, others = [], hard = [] } = {}) {
  const at = records.findLastIndex((r) => r.topic === topic);
  if (at < 0) return { records, found: false };
  const r = records[at];
  const files = new Set((r.hard ?? []).map((h) => h.file));
  const next = { ...r, rounds: rounds ?? r.rounds, ...(rounds != null || r.roundsNoted ? { roundsNoted: true } : {}), review: review ?? r.review,
    ...(others.length || r.others?.length ? { others: others.length ? others : r.others } : {}), hard: [...(r.hard ?? []), ...hard.filter((h) => h && !files.has(h.file))] };
  return { records: [...records.slice(0, at), next, ...records.slice(at + 1)], found: true };
}

/**
 * What the effort labels mean here, from the records: { n, by: { small: { n, lines, files, rounds, days, tokens } ... },
 * cost: { small: 1, medium, large } | null, areas: { "<area label>": factor }, outliers: [record] }.
 * `cost`: a medium and a large card in small ones, by the size of the change (the lines changed, the one number every record
 * has), only for a label with `min` (5) records and only when small has them too; kept between sensible ends (medium 1.2 to 4,
 * large 2 to 8). `areas`: where cards run 1.4 times their label or more (or 0.7 and less), from four cards on. `outliers`: the
 * cards two and a half times their label's usual size, newest first.
 */
export function calibrate(records, { min = 5 } = {}) {
  const by = {};
  for (const e of [...EFFORTS, 'none']) {
    const mine = records.filter((r) => (r.effort ?? 'none') === e);
    const known = (k) => mine.map((r) => r[k]).filter((v) => v != null);
    if (mine.length) by[e] = { n: mine.length, lines: Math.round(median(mine.map((r) => r.lines))), files: Math.round(median(mine.map((r) => r.files.length))),
      rounds: known('rounds').length ? median(known('rounds')) : null, days: known('days').length ? median(known('days')) : null, ...tokensOf(mine) };
  }
  const enough = (e) => (by[e]?.n ?? 0) >= min && by[e].lines > 0;
  let cost = null;
  if (enough('small') && (enough('medium') || enough('large'))) {
    const medium = enough('medium') ? round1(clamp(by.medium.lines / by.small.lines, 1.2, 4)) : 2;
    const large = enough('large') ? round1(clamp(by.large.lines / by.small.lines, Math.max(2, medium), 8)) : Math.max(4, medium);
    cost = { small: 1, medium, large, measured: EFFORTS.filter(enough) };
  }
  const areas = {};
  for (const a of new Set(records.flatMap((r) => r.areas ?? []))) {
    // a card sized for its area is compared with its size before (sizedFrom), so the measure keeps saying what the area runs at
    const base = (r) => r.sizedFrom ?? r.effort;
    const ratios = records.filter((r) => (r.areas ?? []).includes(a) && enough(base(r))).map((r) => r.lines / by[base(r)].lines);
    const f = ratios.length >= 4 ? round1(clamp(median(ratios), 0.5, 2.5)) : 1;
    if (f >= 1.4 || f <= 0.7) areas[a] = f;
  }
  const outliers = records.filter((r) => enough(r.effort) && r.lines >= 2.5 * by[r.effort].lines).reverse();
  return { n: records.length, by, cost, areas, outliers };
}

/**
 * A card's size once its area's measure is counted: a card of an area whose cards run 1.4 times their label or more (calibrate's
 * `areas`) goes one size up, 0.7 and less one down. { effort, from, area, factor } when it moves, else null (a large card
 * stays large and a small one small: the ranking still counts their area).
 */
export function sizeForArea(effort, labels, areas = {}) {
  const at = EFFORTS.indexOf(String(effort ?? '').toLowerCase());
  const area = Object.keys(areas ?? {}).find((a) => labels.includes(a));
  if (at < 0 || !area) return null;
  const to = EFFORTS[at + (areas[area] >= 1.4 ? 1 : areas[area] <= 0.7 ? -1 : 0)];
  return to && to !== EFFORTS[at] ? { effort: to, from: EFFORTS[at], area, factor: areas[area] } : null;
}

/**
 * The effort label to set on a card (`label`, "effort: small"), with its area's measure counted: { label, sized, say }, the label
 * of the board's `names` one size up or down, the sizing (sizeForArea) and the words that tell it; as given when the area runs at
 * its label, nothing is measured, or the board has no label of that size.
 */
export function sizedEffort(label, labels, areas, names = []) {
  const sized = sizeForArea(/^effort:\s*(\w+)/i.exec(String(label ?? ''))?.[1], labels, areas);
  const to = sized && names.find((l) => l.toLowerCase() === `effort: ${sized.effort}`);
  if (!to) return { label, sized: null, say: '' };
  return { label: to, sized, say: inMode`; effort ${sized.effort}, not ${sized.from}: ${name(sized.area)} cards here run about ${sized.factor} times their label (npm run shipped)` };
}

// the line on a card sized for its area: its size before, so the ranking does not count the area twice and the measure stays true
const SIZED = /^\W*sized (?:up|down) for its area\b.*\(was (small|medium|large)\)/im;
/** The effort a card had before it was sized for its area (its "Sized up for its area ... (was small)" line), or null. */
export const sizedFrom = (body) => SIZED.exec(String(body ?? ''))?.[1] ?? null;
/** The card's text with its sizing line replaced by the one for `sized` (sizeForArea), or taken out when null. */
export function withSized(body, sized) {
  const kept = String(body ?? '').split('\n').filter((l) => !SIZED.test(l)).join('\n').trimEnd();
  if (!sized) return kept;
  const line = `Sized ${EFFORTS.indexOf(sized.effort) > EFFORTS.indexOf(sized.from) ? 'up' : 'down'} for its area: ${name(sized.area)} cards here run about ${sized.factor} times their label (was ${sized.from}).`;
  return kept ? `${kept}\n\n${line}` : line;
}

/**
 * The areas whose cards ship at the size of a small card here: { "<area label>": median lines } for an area whose last `last`
 * (12) records, `min` (4) at least, have a median of at most the small label's usual size (once small has 5 records). A card of such an area with no
 * effort label is grouped as a small one (lib/together.mjs, lib/today.mjs), and the reason says so.
 */
export function smallAreas(records, { min = 4, last = 12 } = {}) {
  const small = calibrate(records).by.small;
  if (!small || small.n < 5) return {};
  const out = {};
  for (const a of new Set(records.flatMap((r) => r.areas ?? []))) {
    const mine = records.filter((r) => (r.areas ?? []).includes(a)).slice(-last);
    const lines = Math.round(median(mine.map((r) => r.lines)));
    if (mine.length >= min && lines <= small.lines) out[a] = lines;
  }
  return out;
}

// a repair: a bug card (a code health card is the reshape a step back asks for, not the part coming back)
const REPAIR = (r) => r.type === 'bug';
const FEATURE = (r) => r.type === 'feature' || r.type === 'ui';
// code moved or reshaped: a refactor card, or one from before that type was typed workflow in the code health area
const RESHAPE = (r) => r.type === 'refactor' || (r.type === 'workflow' && (r.areas ?? []).some((a) => /code health/i.test(a)));
// the app's own code: no docs, no tests (a test fixed with the code says nothing about the code's shape)
export const SOURCE = (f) => !/\.md$/i.test(f) && !/^docs\//.test(f) && !/(^|\/)(tests?|__tests__)\/|\.(test|spec)\.\w+$/.test(f);
const tags = (rs) => rs.map((r) => (r.cards?.length ? r.cards.map((c) => `#${c}`).join('+') : r.topic));

/**
 * "This part keeps coming back", from the shipped records (below), one detector for the code: line under a card
 * (lib/cardcode.mjs), the step back in npm run board -- --next, the review and the "came back" number: { files, scatter, cameBack }.
 *   files     a source file repaired `twice` (2) times in the last `last` (50) ships right after a feature or ui ship changed it
 *             (within `days`, 7), or changed in `often` (8) of them: [{ file, ships, back, repairs: [tag], of, lastAt }], the most first
 *             (`lastAt`: its last such repair, so a step back can leave out an old one)
 *   scatter   an area where `wide` (2) of its last `window` (5) labelled ships touched twice the files usual for their label
 *             (the label's median, calibrate): [{ area, wide, of, ships: [tag], lastAt }]; a code health area never scatters
 *   cameBack  of the last `recent` (30) ships, the repairs on source files a feature changed in the `days` before:
 *             { n, of, parts: [{ part, n }] } (a part: the repair's area, else "no area")
 *   rounds    of the last `last` ships, those the owner sent back `rounds` (2) times or more (a third round, as
 *             lib/chatwork.mjs thirdRoundLine counts it), the last first:
 *             [{ part, rounds, ship, at }] (a part: its area, else its first source file; a ship with neither names no part)
 */
/** The source files repair `r` changed that a feature or ui ship changed in the `days` before it. */
function backOnOf(r, all, days = 7) {
  const before = all.filter((p) => FEATURE(p) && new Date(p.at) < new Date(r.at) && new Date(r.at) - new Date(p.at) <= days * 864e5);
  return [...new Set(r.files)].filter((f) => SOURCE(f) && before.some((p) => p.files.includes(f)));
}

export function comingBack(records, { last = 50, often = 8, twice = 2, days = 7, window = 5, wide = 2, recent = 30, rounds = 2 } = {}) {
  const backOn = (r, all) => backOnOf(r, all, days);
  const tail = records.slice(-last);
  const count = new Map();
  for (const r of tail) for (const f of new Set(r.files)) if (SOURCE(f)) count.set(f, { ships: (count.get(f)?.ships ?? 0) + 1, repairs: count.get(f)?.repairs ?? [] });
  for (const r of tail.filter(REPAIR)) for (const f of backOn(r, records)) { const c = count.get(f); c.repairs.push(tags([r])[0]); c.lastAt = r.at; }
  const files = [...count].map(([file, c]) => ({ file, ships: c.ships, back: c.repairs.length, repairs: c.repairs, of: tail.length, lastAt: c.lastAt ?? null }))
    .filter((f) => f.back >= twice || f.ships >= often).sort((a, b) => b.back - a.back || b.ships - a.ships || a.file.localeCompare(b.file));
  const usual = calibrate(records).by;
  // (a code health card touches many files by design: its area does not scatter)
  const scatter = [...new Set(records.flatMap((r) => r.areas ?? []))].filter((a) => !/code health/i.test(a)).map((area) => {
    // a card with no effort label is measured against the unlabelled ones (calibrate's "none")
    const size = (r) => usual[r.effort ?? 'none']?.files;
    const mine = records.filter((r) => (r.areas ?? []).includes(area) && size(r)).slice(-window);
    const spread = mine.filter((r) => r.files.length >= 2 * size(r));
    return { area, wide: spread.length, of: mine.length, ships: tags(spread), lastAt: spread.at(-1)?.at ?? null };
  }).filter((s) => s.wide >= wide).sort((a, b) => b.wide - a.wide || a.area.localeCompare(b.area));
  const lately = records.slice(-recent);
  const repairs = lately.filter((r) => REPAIR(r) && backOn(r, records).length);
  const parts = new Map();
  for (const r of repairs) { const p = name((r.areas ?? []).find((a) => !/code health/i.test(a)) ?? r.areas?.[0] ?? 'no area'); parts.set(p, (parts.get(p) ?? 0) + 1); }
  // Multiple rounds prompt inspection on the next card. They can also reflect unrelated requests.
  // (a config or lock file, a dot folder: no part of the app's code; a code health ship is the step back itself)
  const partOf = (r) => { if ((r.areas ?? []).some((x) => /code health/i.test(x))) return null; const a = r.areas?.[0]; return a ? name(a) : r.files.find((f) => SOURCE(f) && !/(^|\/)\.|\.(json|ya?ml|toml|lock)$/i.test(f)) ?? null; };
  const long = tail.filter((r) => r.rounds >= rounds && partOf(r)).reverse().map((r) => ({ part: partOf(r), rounds: r.rounds, ship: tags([r])[0], at: r.at }));
  return { files, scatter, cameBack: { n: repairs.length, of: lately.length, parts: [...parts].map(([part, n]) => ({ part, n })).sort((a, b) => b.n - a.n) }, rounds: long };
}

/** The files builders said got in the way of `min` (2) cards or more: [{ file, cards: [tag], whys }], the most named first. */
export function hardFiles(records, { min = 2 } = {}) {
  const m = new Map();
  for (const r of records) for (const h of r.hard ?? []) m.set(h.file, [...(m.get(h.file) ?? []), { tag: tag(r), why: h.why }]);
  return [...m].filter(([, list]) => list.length >= min).map(([file, list]) => ({ file, cards: list.map((x) => x.tag), whys: list.map((x) => x.why) }))
    .sort((a, b) => b.cards.length - a.cards.length || a.file.localeCompare(b.file));
}

/** The files the last `last` (8) shipped cards of an area changed in at least half of them (and twice): [{ file, of, total }]. Docs are left out. */
export function areaFiles(records, area, { last = 8 } = {}) {
  const mine = records.filter((r) => (r.areas ?? []).includes(area)).slice(-last);
  const count = new Map();
  for (const r of mine) for (const f of new Set(r.files)) if (!/\.md$/i.test(f)) count.set(f, (count.get(f) ?? 0) + 1);
  return [...count].filter(([, c]) => c >= 2 && c * 2 >= mine.length).map(([file, c]) => ({ file, of: c, total: mine.length })).sort((a, b) => b.of - a.of || a.file.localeCompare(b.file));
}

/** The kinds of finding the review keeps making: in three or more of the last `last` (8) reviewed cards, and at least half of them. */
export function reviewPatterns(records, { last = 8 } = {}) {
  const seen = records.filter((r) => r.review).slice(-last);
  return FINDINGS.map((kind) => ({ kind, say: SAY[kind], cards: seen.filter((r) => r.review[kind] > 0).length, of: seen.length }))
    .filter((p) => p.cards >= 3 && p.cards * 2 >= p.of).sort((a, b) => b.cards - a.cards);
}

const name = (a) => String(a).replace(/^area:\s*/i, '');

/**
 * What a card's session used under each kit version, for the effort label with the most records: one line, or none while fewer
 * than two versions (counted by their first two numbers, 4.6 and 4.7) have `min` cards with a token count. A kit update that
 * made the skills longer shows here as a card costing more, from real use.
 */
export function kitLine(records, { min = 3 } = {}) {
  const line = (v) => String(v).split('.').slice(0, 2).join('.');
  // only tokens counted over the chats (measure 'chats'): the older count took the session folder's chats alone
  const known = records.filter((r) => r.kit && r.tokens && r.effort && r.measure === 'chats');
  const groups = (e) => { const m = new Map(); for (const r of known.filter((x) => x.effort === e)) m.set(line(r.kit), [...(m.get(line(r.kit)) ?? []), r.tokens]); return [...m].filter(([, t]) => t.length >= min); };
  const best = EFFORTS.map((e) => [e, groups(e)]).filter(([, g]) => g.length >= 2).sort((a, b) => b[1].reduce((n, [, t]) => n + t.length, 0) - a[1].reduce((n, [, t]) => n + t.length, 0))[0];
  if (!best) return null;
  const rows = best[1].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([v, t]) => `kit ${v}: ${Math.round(median(t) / 1000)} k tokens (${plural(t.length, 'card')})`);
  return `  what a ${best[0]} card's session used, by kit version: ${rows.join('; ')}`;
}

/** What the shipped cards took, as lines (npm run shipped, the retro). `all`: every record (what the labels mean is measured
 *  over all of them); `since`: only cards shipped after it are named one by one. */
export function tookLines(all, { since = null, min = 5 } = {}) {
  if (!all.length) return ['What the cards took: no record yet (one is kept each time a feature is finished).'];
  const c = calibrate(all, { min });
  const recent = since ? all.filter((r) => new Date(r.at) >= since) : all;
  const out = [`What the cards took (${plural(all.length, 'shipped feature')} on record${since ? `, ${recent.length} since ${since.toISOString().slice(0, 10)}` : ''}):`];
  for (const e of [...EFFORTS, 'none']) {
    const b = c.by[e];
    if (!b) continue;
    out.push(`  ${e === 'none' ? 'no effort label' : e} (${b.n}): typically ${plural(b.lines, 'line')} changed in ${plural(b.files, 'file')}${b.days != null ? `, ${plural(b.days, 'day')}` : ''}${b.rounds != null ? `, ${plural(b.rounds, 'round')} with you` : ''}${b.tokens ? `, ${Math.round(b.tokens / 1000)} k tokens ${b.tokensIn === 'all' ? 'in all (cached re-reads too: kept before the parts were)' : 'new (new input and output, cached re-reads left out)'}` : ''}`);
  }
  if (c.cost) out.push(`  measured: a medium card is ${c.cost.medium} small ones and a large one ${c.cost.large} (the ranking counts effort with these; a label with fewer than ${min} cards keeps the usual 2 and 4)`);
  else out.push(`  the ranking still counts a medium card as 2 small ones and a large as 4: it measures them once small and one other label have ${min} shipped cards each`);
  for (const [a, f] of Object.entries(c.areas)) out.push(`  ${name(a)} cards run about ${f} times their label: ${f > 1 ? 'an effort set there goes a size up by itself (split a large one)' : 'an effort set there goes a size down by itself'}`);
  const big = c.outliers.filter((r) => recent.includes(r)).slice(0, 4);
  if (big.length) out.push(`  bigger than they looked: ${big.map((r) => `${tag(r)} (${r.effort}: ${r.lines} lines${r.rounds != null ? `, ${plural(r.rounds, 'round')}` : ''})`).join('; ')}`);
  const others = recent.filter((r) => r.others?.length).slice(-6).reverse();
  if (others.length) out.push(`  the review's "other" findings, in its words: ${others.map((r) => `${r.others.join(', ')} (${tag(r)})`).join('; ')}`);
  for (const p of reviewPatterns(all)) out.push(`  the review found ${p.say} on ${p.cards} of the last ${p.of} reviewed cards: the plan is not catching it (a line in the spec's template or a check, through /lesson)`);
  // double work as a number: repairs on files a feature had just changed (comingBack above)
  const back = comingBack(all).cameBack;
  if (back.n) out.push(inMode`  came back: ${back.n} of the last ${back.of} ships repaired files a feature changed in the 7 days before (${back.parts.slice(0, 4).map((p) => `${p.part} ${p.n}`).join(', ')}): the shape there was chosen too early (npm run board -- --next says where to step back)`);
  const byKit = kitLine(all);
  if (byKit) out.push(byKit);
  const hard = hardFiles(all).slice(0, 3);
  if (hard.length) out.push(`  got in the way more than once: ${hard.map((h) => `${h.file} (${h.cards.join(', ')}: ${h.whys.at(-1)})`).join('; ')}`);
  return out;
}

/**
 * The numbers the kit's changes are judged by, the last `days` (14) against the `days` before: tokens per card by effort and the
 * cache's share of the input first, then rounds per card, the share of ships that are bugs, cards opened against closed (`cards`:
 * the board's, with createdAt and closedAt; left out without), and "came back". A number that moved by a fifth or more ends in "(moved)": /retro passes on only those.
 */
export function trendLines(records, { now = new Date(), cards = null, days = 14 } = {}) {
  const t = now.getTime();
  const span = days * 864e5;
  const inSpan = (d, k) => { const x = Date.parse(d); return x > t - (k + 1) * span && x <= t - k * span; };
  const ships = [0, 1].map((k) => records.filter((r) => inSpan(r.at, k)));
  if (!ships[0].length && !ships[1].length) return [];
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  // from nothing to something is a move too
  const moved = (a, b) => a != null && b != null && (b === 0 ? a !== 0 : Math.abs(a - b) / Math.abs(b) >= 0.2);
  const row = (what, [a, b], show, note = '') => (a == null && b == null ? [] : [`  ${what}: ${a == null ? 'none' : show(a)} (was ${b == null ? 'none' : show(b)})${note}${moved(a, b) ? ' (moved)' : ''}`]);
  const one = (n) => String(Math.round(n * 10) / 10);
  const pct = (n) => `${Math.round(n * 100)}%`;
  const out = [`The last ${days} days against the ${days} before (${ships[0].length} ships, was ${ships[1].length}):`];
  // what a card costs comes first: the number a kit change is judged by. New tokens (fresh input, cache writes, output) where the
  // record has its parts, else all of them; the cache's share says whether the text the chats re-read stays the same turn to turn
  for (const e of [...EFFORTS, 'none']) {
    const of = (s) => s.filter((r) => (r.effort ?? 'none') === e && r.measure === 'chats' && r.tokens);
    // both spans counted the same way: new tokens only when every record of them has its parts
    const fresh = ships.every((s) => of(s).every((r) => r.tokenParts));
    const tok = ships.map((s) => { const x = of(s).map((r) => (fresh ? workTokens(r) : r.tokens)); return x.length ? median(x) : null; });
    out.push(...row(`tokens ${fresh ? 'new' : 'in all'} per ${e === 'none' ? 'unlabelled' : e} card`, tok, (n) => `${Math.round(n / 1000)} k`));
  }
  const cacheShare = (s) => { const p = s.filter((r) => r.tokenParts); const read = p.reduce((t, r) => t + r.tokenParts.cached, 0); const all = p.reduce((t, r) => t + r.tokenParts.cached + r.tokenParts.fresh + r.tokenParts.written, 0); return all ? read / all : null; };
  out.push(...row('input read from the cache', ships.map(cacheShare), pct));
  out.push(...row('rounds with you per card', ships.map((s) => mean(s.filter((r) => r.rounds != null).map((r) => r.rounds))), one));
  out.push(...row('ships that are bugs', ships.map((s) => (s.length ? s.filter(REPAIR).length / s.length : null)), pct));
  out.push(...row('ships that move or reshape code', ships.map((s) => (s.length ? s.filter(RESHAPE).length / s.length : null)), pct));
  if (cards) {
    const opened = [0, 1].map((k) => cards.filter((c) => c.createdAt && inSpan(c.createdAt, k)).length);
    const closed = [0, 1].map((k) => cards.filter((c) => c.closedAt && inSpan(c.closedAt, k)).length);
    out.push(...row('cards opened for each one closed', [0, 1].map((k) => (closed[k] ? opened[k] / closed[k] : null)), one, ` [${opened[0]} opened, ${closed[0]} closed]`));
  }
  out.push(...row('came back (repairs on files a feature changed in the 7 days before)', ships.map((s) => (s.length ? s.filter((r) => REPAIR(r) && backOnOf(r, records).length).length : null)), String));
  return out;
}
