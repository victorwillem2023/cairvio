// The figures of a built change and of the trouble spots as data for Cairvio's window (lib/inwindow.mjs): the same facts lib/changetext.mjs
// and lib/troublemap.mjs write as text, in the form the window draws. Pure: data in, data out.
import { filled, looksOf, stOf, stopsOf, titleOf } from './changetext.mjs';
import { sayValue } from './figures.mjs';
import { partName } from './picture.mjs';

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const MOVED = 6;

/** A value the change moved: before and now, with their numbers when both have one, or what it takes and picks as lines. */
function movedOf(f) {
  const say = (v) => sayValue(v, f.unit), out = { title: f.title, ...(f.why ? { why: f.why } : {}) };
  const fresh = (c) => (c.st === 'new' || c.fresh ? ' (new)' : c.st === 'moved' ? ' (moved here)' : c.st === 'gone' ? ' (taken out)' : '');
  if (f.kind === 'takes') return { ...out, lines: ['yes', 'no'].filter((k) => k !== f.otherwise).concat(f.otherwise).map((k) => cap(k) + (k === f.otherwise ? ', otherwise' : ' when') + ((f.sides[k] ?? []).length ? ': ' + f.sides[k].map((c) => c.t + fresh(c)).join(', ') : '')) };
  if (f.kind === 'picks') return { ...out, lines: f.options.map((o) => o.v + ': ' + (o.when ? 'when ' + o.when : 'otherwise') + (f.options.every((x) => x.fresh) ? '' : fresh(o))) };
  if (f.kind === 'stops') return { ...out, lines: f.stops.map((s) => 'It does nothing when ' + s.t + fresh(s)) };
  const range = (r) => sayValue(r.min, f.unit) + ' up to ' + sayValue(r.max, f.unit);
  if (f.kind === 'range') {
    const span = (r) => [r.min / r.k, r.max / r.k].map((x) => sayValue(Math.round(x * 10) / 10, f.inUnit)).join(' to '), was = f.was && range(f.was), now = range(f);
    const line = 'It grows with ' + (f.inputWords || 'what goes in') + ', from ' + span(f) + (f.was && span(f.was) !== span(f) ? ' (before: from ' + span(f.was) + ')' : '');
    return { ...out, ...(was === now ? { same: true } : was ? { was } : {}), now, lines: [line] };
  }
  const num = typeof f.now === 'number' && typeof f.was === 'number' && f.was >= 0 && f.now >= 0;
  return { ...out, ...(f.was === undefined ? {} : { was: say(f.was) }), now: say(f.now), ...(num ? { from: f.was, to: f.now } : {}) };
}

/** A built change, from the data of npm run picture -- --built. */
export function builtShown(data) {
  const d = filled(data), b = d.brief ?? {}, own = d.names ?? {};
  const app = d.nodes.filter((n) => n.app && n.kind !== 'affected'), name = new Map([...d.parts, ...(d.appPartNames ?? [])].map((p) => [p.part, p.name]));
  const touched = [...new Set(app.map((n) => n.part))];
  const isNot = (c) => (c.files ?? []).some((f) => app.some((n) => n.unplanned && (n.path === f || n.path.endsWith('/' + f))));
  return {
    built: true, topic: d.topic, headline: cap(b.headline) || null, verdict: d.verdict?.word === 'Fits' ? d.verdict : null,
    line: (stopsOf(d)?.stops ?? []).map((s) => ({ title: cap(s.title), st: s.st === 'same' ? '' : 'changed' })),
    parts: touched.map((p) => ({ name: name.get(p) ?? p, files: app.filter((n) => n.part === p).map((n) => ({ title: cap(own[n.path] || titleOf(d, n)), st: stOf(n), ...(n.unplanned ? { unplanned: true } : {}) })) })),
    untouched: (d.appPartNames ?? []).filter((p) => !touched.includes(p.part)).map((p) => p.name),
    looks: looksOf(d).map(({ pill, text }) => ({ pill, text })),
    moved: (d.figures ?? []).slice(0, MOVED).map(movedOf),
    words: (b.cards ?? []).map((c) => ({ title: c.title, before: c.before, now: c.now, ...(isNot(c) ? { unplanned: true } : {}) })),
    about: [...(d.size ? [d.size.title] : []), ...(!b.wrote ? ['The agent wrote no summary, so this was put together from ' + (b.from === 'card' ? 'the card and the code' : b.from === 'plan' ? 'the plan and the code' : 'the code alone')] : b.from === 'card' ? ['The headline is the title of the card'] : []), ...(b.wrote && b.stale ? ['The agent wrote its own lines before its last change, so parts of them may be out of date'] : [])],
  };
}

const REPAIR = /\b(fix(es|ed)?|repairs?|repaired|bugs?)\b/i;
/** The trouble spots, from the parts lib/troublemap.mjs flags. */
export function troubleShown({ card = null, why = [], parts = [], names = {}, titles = {}, all = [] }) {
  const flagged = new Set(parts.map((p) => p.part)), title = (f) => cap(titles[f] || f.slice(f.lastIndexOf('/') + 1).replace(/(?<=.)\.\w+$/, ''));
  return { ...(card ? { card: { number: card.number, title: card.title } } : {}), why, quiet: [...new Set(all)].filter((p) => !flagged.has(p)).map((p) => partName(p, names)),
    parts: parts.map((p) => ({ name: partName(p.part, names), of: p.of, files: p.files.map((f) => ({ title: title(f.file), changes: f.ships, repairs: f.back })), last: p.ships.map((s) => ({ at: s.at, says: s.subject || s.tag, ...(REPAIR.test(s.subject) ? { repair: true } : {}) })) })) };
}
