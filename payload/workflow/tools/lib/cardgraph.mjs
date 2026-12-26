// Which cards need which (no I/O here): a card's text says what must be done before it, one line `Depends on: #1, #3` (also
// "After:", "Needs:", "Blocked by:", the colon always: "Needs its own spec (#380 later)" is a sentence, not a dependency). From those lines: what each open card still waits for, how many open cards each one
// unlocks (directly or further down), and the loops, so the order of work follows the graph before it follows value.

// the colon outside or inside the bold ("Depends on: #1", "**Depends on**: #1", "**Depends on:** #1"), or the card number right
// after the words ("Depends on #1"); never a sentence that only starts with them ("Needs its own spec ... (#380)")
const LINE = /^\s*(?:[-*]\s*)?\**(?:depends on|after|needs|blocked by)(?:\**\s*:|\s*:\s*\**|\**\s+(?=#\d|[\w.-]+\/[\w.-]+#\d|https:\/\/github\.com\/))\s*(.+)$/gim;

// a card in another repo: "owner/repo#852" or its GitHub link; every other "#852" is this board's (ownRefs makes this repo's own
// name or link a bare number first, so a card that names its own repo still waits for its own card)
const ELSEWHERE = /(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/|(?<![\w.-])([\w.-]+\/[\w.-]+)#)(\d+)/g;

/** The card's dependency lines with this repo's own cards written as "#852" (the rest of the text, links too, as it was). */
export const ownRefsOnLines = (body, repo) => (body ? String(body).replace(LINE, (l) => ownRefs(l, repo)) : body);

/** The text with this repo's own cards written as "#852" ("owner/repo#852" and its link name this board too). */
export function ownRefs(body, repo) {
  // only a full owner/name: a bare name ("app") would also match someone-else/app#8
  if (!body || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) return body;
  const r = repo.replace(/[.]/g, '\\.');
  return String(body).replace(new RegExp(`(?:https://github\\.com/${r}/issues/|(?<![\\w./-])${r}#)(\\d+)`, 'gi'), '#$1');
}

// any card on a dependency line: another repo's (as in ELSEWHERE) or this board's bare "#n"
const ANY = /(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/|(?<![\w.-])([\w.-]+\/[\w.-]+)#)(\d+)|#(\d+)/g;

/** Every card named anywhere in the text ("#5", "owner/repo#5", its link) passed to `fn({ repo, n })`, as mapDepends does on its lines. */
export function mapRefs(body, fn) {
  if (!body) return body;
  return String(body).replace(ANY, (m, a, b, n1, n2) => fn({ repo: a ?? b ?? null, n: Number(n1 ?? n2) }) ?? m);
}

/** The text with each card on its dependency lines passed to `fn({ repo, n })` (repo null: this board's); what it returns
 *  replaces that card's text, null keeps it. The rest of the text is left as it is. */
export function mapDepends(body, fn) {
  if (!body) return body;
  return String(body).replace(LINE, (line) => line.replace(ANY, (m, a, b, n1, n2) => fn({ repo: a ?? b ?? null, n: Number(n1 ?? n2) }) ?? m));
}

/** The card numbers on this board a card's text says it depends on (a card in another repo is not one: dependsElsewhere). */
export function dependsOn(body) {
  const out = new Set();
  for (const m of String(body ?? '').matchAll(LINE)) for (const n of m[1].replace(ELSEWHERE, '').matchAll(/#(\d+)/g)) out.add(Number(n[1]));
  return [...out].sort((a, b) => a - b);
}

/** The cards in other repos a card's text says it depends on, as "owner/repo#852" (written the way the card wrote the repo). */
export function dependsElsewhere(body) {
  const out = new Set();
  for (const m of String(body ?? '').matchAll(LINE)) for (const n of m[1].matchAll(ELSEWHERE)) out.add(`${n[1] ?? n[2]}#${n[3]}`);
  return [...out].sort();
}

/** Only the dependency lines of a card's text (what the board keeps, so it never carries whole card texts around). */
export const dependsOnLines = (body) => (String(body ?? '').match(LINE) ?? []).map((l) => l.trim()).join('\n');

/** A card's text with a dependency line added (or the existing "Depends on:" line extended), for --depends. Accepts numbers or "owner/repo#n" strings. */
export function addDepends(body, items) {
  const text = String(body ?? '');
  const existing = /^[ \t]*\**depends on\**[ \t]*:?.*$/im;
  const nums = items.filter((x) => typeof x === 'number');
  const away = items.filter((x) => typeof x === 'string' && /^[\w.-]+\/[\w.-]+#\d+$/.test(x));
  return setDepends(text, [...dependsOn(text), ...nums], [...dependsElsewhere(existing.exec(text)?.[0]), ...away]);
}
/** The card text without those dependencies (the line goes when none are left). */
export function removeDepends(body, items) {
  const text = String(body ?? '');
  const existing = /^[ \t]*\**depends on\**[ \t]*:?.*$/im;
  const nums = new Set(items.filter((x) => typeof x === 'number'));
  const away = new Set(items.filter((x) => typeof x === 'string').map((s) => s.toLowerCase()));
  return setDepends(text, dependsOn(text).filter((n) => !nums.has(n)), dependsElsewhere(existing.exec(text)?.[0]).filter((r) => !away.has(r.toLowerCase())));
}
function setDepends(body, numbers, awayItems = null) {
  const all = [...new Set(numbers)].sort((a, b) => a - b);
  const text = String(body ?? '');
  // [ \t] and not \s at the start: \s would swallow the blank line above the existing line
  const existing = /^[ \t]*\**depends on\**[ \t]*:?.*$/im;
  const seen = new Map();
  for (const r of awayItems ?? dependsElsewhere(existing.exec(text)?.[0])) {
    const k = r.toLowerCase();
    if (!seen.has(k)) seen.set(k, r);
  }
  const elsewhere = [...seen.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  if (!all.length && !elsewhere.length) return text.replace(/\n*^[ \t]*\**depends on\**[ \t]*:?.*$/im, '');
  const line = `Depends on: ${[...all.map((n) => `#${n}`), ...elsewhere].join(', ')}`;
  return existing.test(text) ? text.replace(existing, line) : `${text.replace(/\s*$/, '')}\n\n${line}\n`;
}

/** Displays a card id: bare number 42 -> "#42", qualified "route#12" -> "route#12". */
export const cardTag = (id) => (typeof id === 'string' && id.includes('#') ? id : `#${id}`);

/** Stable order over mixed card ids (parent numbers numerically first, then qualified child ids). */
export const cmpCardId = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : typeof a === 'number' ? -1 : typeof b === 'number' ? 1 : String(a).localeCompare(String(b)));

// any alias#n dependency on a dependency line (e.g. "Depends on: route#12" or "Depends on: 3d#12")
const ALIAS_REF = /(?<![\w./-])([\w.-]+)#(\d+)/g;

function resolvedDeps(cards) {
  const byNo = new Map(cards.map((c) => [c.number, c]));
  const repoToAlias = new Map();
  const aliasSet = new Map();
  for (const c of cards) {
    if (c.repo) repoToAlias.set(String(c.repo).toLowerCase(), c.alias ?? null);
    if (c.alias) aliasSet.set(String(c.alias).toLowerCase(), c.alias);
  }
  const mapRef = (ref) => {
    const [repo, n] = ref.split('#');
    const k = repo.toLowerCase();
    if (!repoToAlias.has(k)) return null;
    const alias = repoToAlias.get(k);
    const id = alias ? `${alias}#${Number(n)}` : Number(n);
    return byNo.has(id) ? id : null;
  };
  const resolver = (c) => {
    const local = new Set();
    const external = [];
    for (const n of dependsOn(c.body)) local.add(c.alias ? `${c.alias}#${n}` : n);
    if (aliasSet.size) {
      for (const m of String(c.body ?? '').matchAll(LINE)) {
        for (const a of m[1].replace(ELSEWHERE, '').matchAll(ALIAS_REF)) {
          const canon = aliasSet.get(a[1].toLowerCase());
          if (canon) local.add(`${canon}#${Number(a[2])}`);
        }
      }
    }
    const rawAway = c.waitsElsewhere ?? dependsElsewhere(c.body);
    for (const ref of rawAway) {
      const hit = mapRef(ref);
      if (hit != null) local.add(hit);
      else external.push(ref);
    }
    // Also check all dependsElsewhere (not only waitsElsewhere) so closed cross-repo cards resolve as done in-graph
    for (const ref of dependsElsewhere(c.body)) {
      const hit = mapRef(ref);
      if (hit != null) local.add(hit);
    }
    local.delete(c.number);
    return { local: [...local], external };
  };
  resolver.inGraph = (ref) => mapRef(ref) != null;
  return resolver;
}

/** The graph as text: each card that nothing waits on at the top, what depends on it indented below, so the order reads down. */
export function renderTree(cards) {
  const open = cards.filter((c) => !isDone(c));
  const { waitsFor, loops, elsewhere } = cardGraph(cards);
  const byNo = new Map(cards.map((c) => [c.number, c]));
  const children = new Map();
  for (const [n, ws] of waitsFor) for (const d of ws) children.set(d, [...(children.get(d) ?? []), n]);
  const lines = [];
  const shown = new Set();
  const draw = (n, depth) => {
    const c = byNo.get(n);
    const away = elsewhere.get(n) ? ` (waits on another repo: ${elsewhere.get(n).join(', ')})` : '';
    lines.push(`${'  '.repeat(depth)}${depth ? '└ ' : ''}${cardTag(n)} ${c?.title ?? ''}${shown.has(n) ? ' (above)' : away}`);
    if (shown.has(n)) return;
    shown.add(n);
    for (const k of (children.get(n) ?? []).sort(cmpCardId)) draw(k, depth + 1);
  };
  for (const c of open.filter((x) => !(waitsFor.get(x.number) ?? []).length).sort((a, b) => cmpCardId(a.number, b.number))) draw(c.number, 0);
  if (loops.length) lines.push('', ...loops.map((l) => `LOOP: ${l.map(cardTag).join(' waits for ')} waits for ${cardTag(l[0])}: none of them can start; take one dependency out`));
  return lines.join('\n');
}

/** A card counts as done when it is closed or in the Done column (--finish moves it there; GitHub may never close it). */
export const isDone = (c) => !c || c.state !== 'open' || c.column === 'Done';

/** The `needs first:` line under a card (board --show), so /work reads what it waits for without a second command: the cards its
 *  "Depends on:" line names that are still open, with their column, or null when it names none. `deps`: those cards as read. */
export function needsLine(deps, elsewhere = []) {
  if (!deps.length && !elsewhere.length) return null;
  // a card that could not be read ({ number, missing: true }) is said, never dropped; one in another repo is looked at there
  const open = [...deps.filter((d) => d.missing || !isDone(d)).map((d) => (d.missing ? `#${d.number} (could not be read)` : `#${d.number} ${d.title} (${d.column ?? 'not on the board'})`)),
    ...elsewhere.map((r) => `${r} (another repo: look there)`)];
  if (!open.length) return `needs first: nothing open (${deps.map((d) => `#${d.number}`).join(', ')} done)`;
  return `needs first: ${open.join('; ')}`;
}

/** The graph of the open cards: { waitsFor: Map<n, [open deps]>, unlocks: Map<n, count>, unknown: Map<n, [missing #]>,
 *  elsewhere: Map<n, ["owner/repo#852"]> (cards in other repos it still waits for: open there, or not looked at), loops: [[n...]] }. */
export function cardGraph(cards) {
  const byNo = new Map(cards.map((c) => [c.number, c]));
  const resolve = resolvedDeps(cards);
  const waitsFor = new Map(), unknown = new Map(), elsewhere = new Map();
  for (const c of cards.filter((x) => !isDone(x))) {
    const { local, external } = resolve(c);
    if (external.length) elsewhere.set(c.number, external);
    waitsFor.set(c.number, local.filter((d) => byNo.has(d) && !isDone(byNo.get(d))));
    const missing = local.filter((d) => !byNo.has(d));
    if (missing.length) unknown.set(c.number, missing);
  }
  // who needs whom, the other way round: dependents[n] = the open cards that list n
  const dependents = new Map();
  for (const [n, ws] of waitsFor) for (const d of ws) dependents.set(d, [...(dependents.get(d) ?? []), n]);
  const unlocks = new Map(), unlocked = new Map();
  for (const n of waitsFor.keys()) {
    const seen = new Set();
    const walk = (x) => { for (const y of dependents.get(x) ?? []) if (!seen.has(y) && y !== n) { seen.add(y); walk(y); } };
    walk(n);
    unlocks.set(n, seen.size);
    unlocked.set(n, seen);
  }
  return { waitsFor, unlocks, unlocked, unknown, elsewhere, loops: findLoops(waitsFor) };
}

/** Cards that wait for each other in a circle (none of them can ever start): each loop once, smallest id first. */
function findLoops(waitsFor) {
  const loops = [], seen = new Set();
  const visit = (n, path) => {
    if (path.includes(n)) {
      const loop = path.slice(path.indexOf(n));
      const sorted = [...loop].sort(cmpCardId);
      const key = sorted.join(',');
      if (!seen.has(key)) { seen.add(key); const i = loop.indexOf(sorted[0]); loops.push([...loop.slice(i), ...loop.slice(0, i)]); }
      return;
    }
    if (path.length > 50) return;
    for (const d of waitsFor.get(n) ?? []) visit(d, [...path, n]);
  };
  for (const n of waitsFor.keys()) visit(n, []);
  return loops;
}

/**
 * The open cards a card finished in the last `days` (3) let start: every card they wait for is done now, and one of those
 * was done that recently. [{ card, by: [numbers] }], in id order. Only cards in a column work starts from (`startable`:
 * not one in progress, built and waiting for a check, blocked or off the board); a card waiting for the owner's yes is kept:
 * a planned card that was sorted aside must not drop out of view when its turn comes.
 */
export function freshlyUnlocked(cards, { days = 3, now = Date.now(), startable = ['Backlog', 'Ready'], shippedAt = {} } = {}) {
  const byNo = new Map(cards.map((c) => [c.number, c]));
  const resolve = resolvedDeps(cards);
  // when it was done: closed on GitHub, else shipped (Cairvio's record: --finish moves a card to Done and nothing closes it);
  // never its last edit, or a comment on a card done weeks ago would unlock its followers again
  const doneAt = (c) => Date.parse(c.closedAt ?? shippedAt[c.number] ?? '') || 0;
  const out = [];
  for (const c of cards) {
    if (isDone(c) || !startable.includes(c.column)) continue;
    const { local, external } = resolve(c);
    const ds = local.map((n) => byNo.get(n)).filter(Boolean);
    // a card in another repo counts once the board read it closed there (closedElsewhere), skipping repos already resolved in-graph
    const there = Object.entries(c.closedElsewhere ?? {}).filter(([r]) => !resolve.inGraph(r));
    if ((!ds.length && !there.length) || !ds.every(isDone) || external.length) continue;
    const recent = (at) => now - (Date.parse(at ?? '') || 0) <= days * 86_400_000;
    const by = [...ds.filter((d) => now - doneAt(d) <= days * 86_400_000).map((d) => d.number), ...there.filter(([, at]) => recent(at)).map(([r]) => r)];
    if (by.length) out.push({ card: c, by });
  }
  return out.sort((a, b) => cmpCardId(a.card.number, b.card.number));
}
