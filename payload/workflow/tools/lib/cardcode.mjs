// A card joined to the state of the code (no I/O here; npm run board -- --next and --show say it as a "code:" line): when the
// card is likely to change a file the code's state already points at (lib/hotspots.mjs: changed often and too big, changed
// often with no test, in an import circle, in the way of earlier cards, coming back after features), the refactor is offered at the moment it pays, right
// before the card that would pay for the mess again. Which files a card will change is read from two things only:
//   the card itself     a path its title or text names
//   its area's history  the files the shipped cards of its area usually changed (lib/shipped.mjs areaFiles)
// A guess, said as one: /spec reads the code and decides.
import { partKey } from './stepskip.mjs';
import { areaFiles } from './shipped.mjs';
import { BACK, backLine } from './hotspots.mjs';
import { isDone } from './cardgraph.mjs'; // a split card in Done is finished, not "that work"
import { inMode } from './standalone.mjs';

/** Evidence for /work and /spec. One bounded history even if both an area and a file were flagged. */
export function shapeEvidence(parts, records) {
  const keys = new Set(parts.map(partKey));
  const hits = (r) => [...(r.files ?? []), ...(r.hard ?? []).map(h => h.file)].some(f => keys.has(partKey(f)));
  // A busy area must not crowd the actual file's repairs out of this short history.
  const direct = [], nearby = [];
  for (let i = records.length - 1; i >= 0 && direct.length < 5; i--) {
    const r = records[i];
    if (hits(r)) direct.push(r);
    else if (nearby.length < 5 && (r.areas ?? []).some(a => keys.has(partKey(a)))) nearby.push(r);
  }
  const related = [...direct, ...nearby].slice(0, 5);
  const lines = ['Inspect during planning: ' + [...new Set(parts)].join(', ')];
  for (const r of related) {
    const cards = r.cards?.map(n => '#' + n).join(', ') || r.topic;
    const files = (r.files ?? []).filter(f => !keys.has(partKey(f)) && !/\.md$/.test(f)).slice(0, 3);
    const cause = r.hard?.find(h => h.why && keys.has(partKey(h.file)));
    const note = cause && 'previous obstacle: ' + String(cause.why).replace(/\s+/g, ' ').slice(0, 140);
    lines.push('  ' + [cards, r.type, r.rounds >= 2 && r.rounds + ' feedback rounds', note, String(r.subject ?? '').split('\n')[0].slice(0, 100), ...files].filter(Boolean).join(' · '));
  }
  lines.push('Verify these clues against the rule, callers and tests. For a recurring cause, plan the failing case, where the rule moves and which callers switch. Frequency alone does not justify a split.');
  return lines;
}

const name = (a) => String(a).replace(/^area:\s*/i, '');

/** The file paths a text names ("src/core/plan.ts", `tests/a.test.ts`): something with a folder and an extension. */
export function filesNamed(text) {
  const found = String(text ?? '').match(/(?<![\w/.:-])(?:[\w.@-]+\/)+[\w.@-]+\.[A-Za-z][A-Za-z0-9]{0,4}(?![\w/])/g) ?? [];
  return [...new Set(found.filter((f) => !/^(https?|www\.)/i.test(f)))];
}

// what is wrong with the file, and what to do first, by the kind of suggestion
const SAY = {
  hotspot: (h, f) => [`it ${h.what.slice(f.length + 1).split(': ')[0]}`, 'inspect the affected rule and callers before proposing a split'],
  'untested-churn': () => ['it is changed often and no test reaches it', 'pin what it does with a test first'],
  circles: () => ['it sits in an import circle, so it cannot change alone', 'untangle the circle first'],
  'in-the-way': (h) => [`it ${h.what.split(' ').slice(1).join(' ').split(': ')[0]}`, 'clean that up first, or in this card when that fits its size'],
  'comes-back': (h, f) => [`it ${h.what.slice(f.length + 1)}`, 'the plan says what it does about its shape: reshape it first, or why not'],
};

/**
 * The line for one card, or null: { file, kind, line }. `spots`: lib/hotspots.mjs's suggestions, best first; `records`: the
 * shipped records; `areas`: the config's area labels; `open`: the open cards (one under `health` that names the file is
 * that work already, and is named instead of a new one); `back`: every file lib/hotspots.mjs comingBack() flags (not only the few
 * among the suggestions). A code health card gets no line: it is the work itself.
 */
export function codeAdvice(card, { spots = [], records = [], areas = [], open = [], health = 'area: Code health', back = [], quiet = new Set() } = {}) {
  if (card.labels.includes(health)) return null;
  const named = filesNamed(`${card.title}\n${card.body ?? ''}`);
  const area = areas.find((a) => card.labels.includes(a));
  const usual = area ? areaFiles(records, area) : [];
  const flagged = back.filter((f) => !spots.some((s) => s.files.includes(f.file))).map((f) => ({ kind: 'comes-back', principle: BACK, files: [f.file], what: backLine(f) }));
  for (const h of [...spots, ...flagged].filter((x) => SAY[x.kind])) {
    const file = h.files.find((f) => named.includes(f)) ?? h.files.find((f) => usual.some((u) => u.file === f));
    if (!file) continue;
    const u = usual.find((x) => x.file === file);
    const reason = named.includes(file) ? 'the card names it' : `${u.of} of the last ${u.total} ${name(area)} cards changed it`;
    const [wrong, first] = SAY[h.kind](h, file);
    const has = open.find((c) => c.number !== card.number && !isDone(c) && c.labels.includes(health) && `${c.title}\n${c.body ?? ''}`.includes(file));
    if (!has && ['hotspot', 'comes-back', 'in-the-way'].includes(h.kind) && quiet.has(partKey(file))) continue;
    const then = has ? inMode`#${has.number} is that work: do it first (npm run board -- --depends ${card.number} ${has.number})` : `${first} (${h.principle.split(':')[0]})`;
    return { file, kind: h.kind, card: has?.number ?? null, line: `code: #${card.number} is likely to change ${file} (${reason}), and ${wrong}: ${then}` };
  }
  return null;
}

/** The words that say a card is about how something moves or feels (`ui.feel` in workflow/config/code.json replaces them). */
export const FEEL = ['swipe', 'drag', 'pinch', 'scroll', 'gesture', 'animation', 'animate', 'transition', 'loading'];

/**
 * The feel: line under a ui card whose text names a gesture or motion, when the app is used on a phone: how a swipe feels on the
 * phone cannot be judged in a desktop browser, so it is proven there first (workflow/guides/SCREENS.md, *Feel*). null otherwise.
 */
export function feelLine(card, { words = FEEL, phone = false, spike = true } = {}) {
  if (!phone || !card.labels.includes('ui')) return null;
  const text = `${card.title}\n${card.body ?? ''}`;
  // a word and its forms: swipe, swiping, swiped; animation, animated
  const hit = words.find((w) => new RegExp(`\\b${String(w).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/(?<=.{3})e$/, '')}(e|es|ed|s|ing|ging|ged|ion|ions)?\\b`, 'i').test(text));
  // a lean install has no /spike: the same advice without the command
  return hit ? `feel: "${hit}" on a phone: prove it on the phone first (${spike ? '/spike' : 'a short try in a folder of its own'}), before the build` : null;
}
