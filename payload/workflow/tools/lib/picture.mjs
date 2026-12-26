// The picture of one change, for the owner before a build and after it (workflow/tools/picture.mjs): the app's main parts as
// boxes, the links between them from the imports, and what this change touches marked: orange where it changes, green dashed
// where it is new, a red arrow for a link the project's layer rules do not allow. Written as a Mermaid flowchart (GitHub
// draws it in a doc), with the plain facts under it that say whether the change fits. Pure.
import { MAX_WORDS } from './diagram.mjs';

/** The part a file belongs to: its first two folders under a root ("src/core"), or its first folder ("tools"). */
export function partOf(file) {
  const segs = String(file).split('/');
  return segs.length >= 3 ? segs.slice(0, 2).join('/') : segs.length === 2 ? segs[0] : '.';
}

const SEP = '\t';
// a part's plain name by its folder's: what it does, as a person would say it (the project's own names in "parts" win)
const PLAIN = { web: 'Screens', ui: 'Screens', client: 'Screens', frontend: 'Screens', app: 'The app', pages: 'Pages', components: 'Screen parts',
  core: "The app's rules", domain: "The app's rules", rules: "The app's rules", server: 'Server', api: 'Server', backend: 'Server',
  data: 'Saved data', db: 'Saved data', store: 'Saved data', storage: 'Saved data', pipeline: 'Processing steps', jobs: 'Background jobs',
  workers: 'Background jobs', lib: 'Shared helpers', utils: 'Shared helpers', shared: 'Shared helpers', scripts: 'Scripts', tools: 'Tools',
  variants: 'Design tries', infra: 'Hosting setup', config: 'Settings', providers: 'Outside services', integrations: 'Outside services' };
const folderOf = (part) => (part === '.' ? 'top folder' : part.split('/').pop());
/** A part's name for the owner: the project's own ("parts" in the config), else the plain one for its folder, else the folder. */
export const partName = (part, own = {}) => own[part] ?? PLAIN[folderOf(part)] ?? folderOf(part);
const base = (f) => f.split('/').pop();
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1));

/** What a spec's "Extends:" line says: { seam, kind } (kind: the new one), or null for none or a line not filled in. */
export function extendsOf(line) {
  const t = String(line ?? '').trim();
  if (!t || /^none\b/i.test(t) || /^</.test(t)) return null;
  const fresh = /^a new seam:\s*(.+)$/i.exec(t);
  if (fresh) return { seam: fresh[1].trim(), kind: null, fresh: true };
  const m = /^([^,]+?)(?:,\s*a new kind:\s*(.+))?$/i.exec(t);
  return m ? { seam: m[1].trim(), kind: m[2]?.trim() ?? null } : null;
}

/** A flow's page (docs/anatomy/<flow>.md) as its steps: { title, jobs: [{ name, homes, ends }] }, the paths each job lives in
 * today (homes) and in the end state (ends), from the backticked paths of its table. */
export function flowSteps(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const title = (lines.find((l) => /^# /.test(l)) ?? '').slice(2).trim();
  const rows = lines.map((l) => l.trim()).filter((l) => l.startsWith('|')).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
  const head = rows[0] ?? [];
  const home = head.findIndex((c) => /home/i.test(c) && !/end/i.test(c));
  const end = head.findIndex((c) => /end state/i.test(c));
  const ticks = (c) => [...String(c ?? '').matchAll(/\x60([^\x60]+)\x60/g)].map((m) => m[1].trim()).filter((t) => /[/.]/.test(t) && !/\s/.test(t));
  const jobs = [];
  for (const cells of rows.slice(1)) {
    const name = String(cells[0] ?? '').replace(/^\d+[.)]\s*/, '').replace(/\x60/g, '').trim();
    if (!name || /^:?-+:?$/.test(name) || name.startsWith('<')) continue;
    jobs.push({ name, homes: ticks(cells[home < 0 ? 1 : home]), ends: end < 0 ? [] : ticks(cells[end]) });
  }
  return { title, jobs };
}

/** Whether a file is the path a flow page names (\x60generate/summit.ts\x60, a folder \x60resolve/\x60, a bare name \x60select.ts\x60). */
export function names(file, path) {
  const t = String(path).replace(/^\.?\//, '');
  return t.endsWith('/') ? ('/' + file).includes('/' + t) : file === t || file.endsWith('/' + t);
}

/** The step (its index in jobs) a file belongs to, or -1: the step whose files today name it; a new file also the step whose
 * end state names it, else the first step with a file in its very folder. */
export function stepOf(jobs, file, isNew = false) {
  const own = jobs.findIndex((j) => [...j.homes, ...(isNew ? j.ends : [])].some((h) => names(file, h)));
  if (own >= 0 || !isNew) return own;
  const dir = (p) => p.slice(0, p.lastIndexOf('/'));
  return jobs.findIndex((j) => j.homes.some((h) => h.includes('/') && !h.endsWith('/') && ('/' + dir(file)).endsWith('/' + dir(h.replace(/^\.?\//, '')))));
}

/** A part's piece a file belongs to: the folder right under the part, or the file itself; and that piece's name in words. */
const pieceIn = (part, f) => { const rest = f.slice(part.length + 1).split('/'); return rest.length > 1 ? part + '/' + rest[0] : f; };
const pieceName = (part, p) => (p.slice(part.length + 1).includes('/') ? p.split('/').pop() : base(p).replace(/\.[^.]+$/, '')).replace(/[-_]+/g, ' ');

// what a part does, by its folder, when the project has not said it ("parts" in the config: { "name", "does" })
const DOES = { web: 'what people see and tap', ui: 'what people see and tap', client: 'what people see and tap', frontend: 'what people see and tap',
  pages: 'the pages people open', components: 'pieces the screens are made of', core: 'decides what the app does',
  domain: 'decides what the app does', rules: 'decides what the app does', server: 'takes requests and sends answers',
  api: 'takes requests and sends answers', backend: 'takes requests and sends answers', data: 'keeps what is saved', db: 'keeps what is saved',
  store: 'keeps what is saved', storage: 'keeps what is saved', jobs: 'work that runs on its own', workers: 'work that runs on its own',
  lib: 'helpers the other parts share', utils: 'helpers the other parts share', shared: 'helpers the other parts share', infra: 'how the app is hosted',
  config: 'the settings' };

/** Mermaid text built box by box: an arrow's colour goes by its place in the list, so the list is kept here. */
function chart(built = false) {
  const out = ['flowchart LR'], edges = [], styles = [];
  const q = (lines) => '"' + lines.join('<br>').replace(/"/g, '#quot;') + '"';
  return {
    box: (id, lines, cls) => out.push('  ' + id + '[' + q(lines) + ']' + (cls ? ':::' + cls : '')),
    // plain, new (green), bad (red, breaks a rule), with (a dashed line: that box belongs with this one, drawn under it)
    edge(a, b, how = 'plain') {
      if (how === 'bad') styles.push('  linkStyle ' + edges.length + ' stroke:#d33,stroke-width:3px');
      if (how === 'new') styles.push('  linkStyle ' + edges.length + ' stroke:#2e8b57');
      // back: the second arrow of two parts that need each other (a loop: a change in one can break the other)
      if (how === 'back') styles.push('  linkStyle ' + edges.length + ' stroke:#c2410c,stroke-width:2px');
      edges.push('  ' + a + (how === 'bad' ? ' -->|breaks a rule| ' : how === 'new' ? ' ==>|new| ' : how === 'back' ? ' -->|and back| ' : how === 'with' ? ' -.- ' : ' --> ') + b);
    },
    // planned: outlined; built: filled; built but not in the plan: red; planned but not built: grey, dashed
    text: () => [...out, ...edges, ...(built ? ['  classDef changed stroke:#d08700,stroke-width:3px,fill:#d0870040', '  classDef new stroke:#2e8b57,stroke-width:2px,fill:#2e8b5740',
      '  classDef planned stroke:#8a8a8a,stroke-width:2px,stroke-dasharray:5 4', '  classDef unplanned stroke:#d33,stroke-width:3px,fill:#dd333340']
      : ['  classDef changed stroke:#d08700,stroke-width:3px', '  classDef new stroke:#2e8b57,stroke-width:2px,stroke-dasharray:5 4']), ...styles].join('\n'),
  };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// a step's or a piece's name in a box: a few words, so the box keeps within the docs check with its second line
const short = (s, n = 5) => { const w = String(s).split(/\s+/).filter(Boolean); return w.length > n ? w.slice(0, n).join(' ') + ' …' : w.join(' '); };
const counted = (c, f) => (c && f ? c + ' changed, ' + f + ' new' : c ? plural(c, 'file') + ' change' + (c === 1 ? 's' : '') : plural(f, 'new file'));
// a name that leaves room for the line under it within the words a box may have
const fit = (name, under) => short(name, Math.max(2, MAX_WORDS - 1 - under.split(' ').length));
const words = (lines) => lines.join(' ').split(/\s+/).filter(Boolean).length;
// a box's look: built but not in the plan, changes, new, planned but not built
const look = (h) => (h.u ? 'unplanned' : h.c ? 'changed' : h.f ? 'new' : h.p ? 'planned' : '');
const what = (h) => (h.c || h.f ? counted(h.c, h.f) : h.p ? 'planned, not built' : 'No change');

/**
 * The picture and its facts: a strip of the app's main parts (the touched ones and those linked to them, the arrows that touch
 * a change), the touched part opened below it (its flow's steps when a flow page names its files, else its pieces), each kind
 * of a thing the app has several of as its own small box, and a line of text the chat shows.
 *   files    every code file of the project (paths); imports: Map file -> the project files it imports
 *   changed  the files the change touches that exist; fresh: the ones it adds
 *   links    after the build: [{ from, to }] file links the change adds; wrong: [{ file, target, rule, why }] links the rules forbid
 *   seam     { name, kinds: [], kind, part, home } when the change adds a kind to (or changes) a kind of thing the app has several of
 *   hot      [{ file, changes, lines, max }] touched files changed often or near their size limit
 *   names    the project's own names for its parts ({ "src/pipeline": "Route building" }, "parts" in the config)
 *   flow     flowSteps() of the flow page that names the touched files, with part: the part its files live in, or null
 *   planned  as built: the files the plan named; a box built as planned is filled, one planned but not built outlined, one
 *            built but not in the plan red
 * The verdict comes first: { word: 'Fits' | 'Watch', text }.
 *   most     the most boxes in a picture
 */
export function changePicture({ files = [], imports = new Map(), changed = [], fresh = [], links = [], wrong = [], seam = null, hot = [], names: own = {}, most = 10, others = [], gone = [], flow = null, planned = null } = {}) {
  // a change that touches no part of the app (a test, a doc, Cairvio's own tools) has no picture: one sentence says so
  const nameOf = (part) => partName(part, own);
  // in a sentence: "the screens", "the app's rules"; a project's own name as it wrote it
  const said = (part) => own[part] ?? (PLAIN[folderOf(part)] ? 'the ' + PLAIN[folderOf(part)].replace(/^The /, '').replace(/^\w/, (c) => (c === c.toUpperCase() && PLAIN[folderOf(part)].startsWith('The ') ? c : c.toLowerCase())) : 'the ' + folderOf(part) + ' folder');
  const kept = new Set(files.map(partOf));
  if (!changed.length && !fresh.length && gone.every((f) => !kept.has(partOf(f)))) {
    const removed = [...new Set(gone.map(partOf))];
    const facts = removed.length ? ['It removes the last code of ' + removed.map(said).join(', ') + ', and changes no other part of the app.']
      : others.length ? ['No part of the app changes: only ' + others.join(', ') + '.'] : ['Nothing changes yet.'];
    return { mermaid: null, inside: null, line: null, verdict: null, touched: [], shown: [], facts };
  }
  const sizes = new Map();
  for (const f of files) sizes.set(partOf(f), (sizes.get(partOf(f)) ?? 0) + 1);
  const touchedBy = new Map();
  const slot = (f) => { const p = partOf(f); if (!touchedBy.has(p)) touchedBy.set(p, { changed: [], fresh: [], planned: [] }); return touchedBy.get(p); };
  // as built, beside the plan: what it named and was not built, and what was built that it did not name
  const built = Array.isArray(planned) && planned.length > 0;
  const plannedSet = new Set(planned ?? []), builtSet = new Set([...changed, ...fresh, ...gone]);
  const notBuilt = built ? planned.filter((f) => !builtSet.has(f)) : [];
  const unplanned = new Set(built ? [...builtSet].filter((f) => !plannedSet.has(f)) : []);
  const isNewFile = (f) => fresh.includes(f) || !files.includes(f);
  // how often a box's files changed lately: the most of any of them (hot lists only the ones changed often)
  const lately = (fs) => Math.max(0, ...hot.filter((h) => h.changes && fs.includes(h.file)).map((h) => h.changes));
  const withLately = (lines, fs) => { const n = lately(fs); return n && words([...lines, n + '× lately']) <= MAX_WORDS ? [...lines, n + '× lately'] : lines; };
  for (const f of changed) slot(f).changed.push(f);
  for (const f of fresh) slot(f).fresh.push(f);
  // a deleted file counts in its part; a part the change removes whole is said, not drawn
  for (const f of gone) if (sizes.has(partOf(f))) slot(f).changed.push(f);
  const removed = [...new Set(gone.map(partOf).filter((p) => !sizes.has(p)))];
  for (const f of notBuilt) slot(f).planned.push(f);
  // the links between parts as they are today (the imports of the files the change does not add)
  const weight = new Map();
  const add = (a, b) => { if (a === b) return; const k = a + SEP + b; weight.set(k, (weight.get(k) ?? 0) + 1); };
  for (const [f, tos] of imports) for (const t of tos) add(partOf(f), partOf(t));
  const before = new Set(weight.keys());
  for (const l of links) add(partOf(l.from), partOf(l.to));
  const bad = new Map();
  for (const v of wrong) bad.set(partOf(v.file) + SEP + partOf(v.target), v);
  const touched = [...touchedBy.keys()].filter((p) => touchedBy.get(p).changed.length || touchedBy.get(p).fresh.length);
  const drawn = [...touched, ...[...touchedBy.keys()].filter((p) => !touched.includes(p))];

  // the touched part opened below the strip: the one with the most touched files
  const zoom = [...touched].sort((a, b) => (touchedBy.get(b).changed.length + touchedBy.get(b).fresh.length) - (touchedBy.get(a).changed.length + touchedBy.get(a).fresh.length))[0];
  const zt = touchedBy.get(zoom);
  // the kinds hang inside the opened part only when they live there; else under their own part in the strip
  const kindsIn = !seam?.part || seam.part === zoom;
  const kindsBoxes = !seam ? 0 : seam.fresh ? 1 : Math.min(5, (seam.kinds ?? []).filter((k) => k !== seam.kind).length) + (seam.kind ? 1 : 0);
  let inside = null, home = null, marked = [], drewFlow = false;
  const pic = chart(built);
  // the kinds of a thing the app has several of: a small box each under the box that holds them, the new one green
  const kinds = (c, at) => {
    if (!seam || !at) return;
    if (seam.fresh) { c.box('k0', [cap(short(seam.name, 6)) + ' (new)'], 'new'); c.edge(at, 'k0', 'with'); return; }
    const rest = (seam.kinds ?? []).filter((k) => k !== seam.kind);
    const shown = rest.length > 5 ? rest.slice(0, 4) : rest;
    shown.forEach((k, i) => { c.box('k' + i, [cap(short(k, 6))]); c.edge(at, 'k' + i, 'with'); });
    if (rest.length > shown.length) { c.box('km', ['+ ' + (rest.length - shown.length) + ' more']); c.edge(at, 'km', 'with'); }
    if (seam.kind) { c.box('kn', [cap(short(seam.kind, 6)) + ' (new)'], 'new'); c.edge(at, 'kn', 'with'); }
  };
  const inZoom = (f) => partOf(f) === zoom;
  const zoomChanged = zt.changed, zoomFresh = zt.fresh, zoomPlanned = zt.planned;
  const count = (c, f, p) => ({ c: c.length, f: f.length, p: p.length, u: [...c, ...f].filter((x) => unplanned.has(x)).length });
  // a flow's steps only for the part it lives in: a bare name on its page (select.ts) says nothing about another part's file
  const steps = flow?.jobs?.length && (!flow.part || flow.part === zoom) ? flow.jobs.map((j, i) => ({ ...j, c: zoomChanged.filter((f) => stepOf(flow.jobs, f) === i), f: zoomFresh.filter((f) => stepOf(flow.jobs, f, true) === i), p: zoomPlanned.filter((f) => stepOf(flow.jobs, f, isNewFile(f)) === i) })) : [];
  if (steps.some((s) => s.c.length || s.f.length)) {
    // its flow's steps in order, the ones it changes marked
    const first = steps.findIndex((s) => s.c.length || s.f.length || s.p.length);
    const room = Math.max(3, most - kindsBoxes - 1);
    const from = steps.length <= room ? 0 : Math.max(0, Math.min(first - 1, steps.length - room));
    const win = steps.slice(from, from + room);
    const c = chart(built);
    win.forEach((s, i) => { const h = count(s.c, s.f, s.p), w = what(h); c.box('s' + i, withLately([fit(cap(s.name), w), w], [...s.c, ...s.f]), look(h)); });
    for (let i = 1; i < win.length; i++) c.edge('s' + (i - 1), 's' + i);
    const placed = new Set(win.flatMap((s) => [...s.c, ...s.f]));
    const loose = [...zoomChanged, ...zoomFresh].filter((f) => !placed.has(f));
    // a planned file no step holds: in the same box, so nothing the plan named goes missing
    const loosePlanned = zoomPlanned.filter((f) => !win.some((s) => s.p.includes(f)));
    if (loose.length || loosePlanned.length) { const h = count(loose.filter((f) => !zoomFresh.includes(f)), loose.filter((f) => zoomFresh.includes(f)), loosePlanned); c.box('o', ['Other files', what(h)], look(h)); }
    const at = win.findIndex((s) => seam?.home && s.homes.some((h) => names(seam.home, h)));
    if (kindsIn) kinds(c, 's' + (at >= 0 ? at : Math.max(0, win.findIndex((s) => s.c.length || s.f.length))));
    marked = win.filter((s) => s.c.length || s.f.length).map((s) => s.name.toLowerCase());
    inside = { title: 'Inside ' + nameOf(zoom).replace(/^The /, 'the ') + ': ' + (flow.title || 'its steps'), mermaid: c.text() };
    drewFlow = true;
  } else {
    // its pieces: a folder under it, or a file of its own; the touched ones and the pieces linked to them
    const pieceOf = (f) => pieceIn(zoom, f), pname = (p) => pieceName(zoom, p);
    const all = new Set(files.filter(inZoom).map(pieceOf));
    const hit = new Map(), filesOf = new Map();
    const put = (f, key) => { const p = pieceOf(f); const h = hit.get(p) ?? { c: 0, f: 0, p: 0, u: 0 }; h[key]++; if (unplanned.has(f)) h.u++; hit.set(p, h); if (key !== 'p') filesOf.set(p, [...(filesOf.get(p) ?? []), f]); };
    for (const f of zoomChanged) put(f, 'c');
    for (const f of zoomFresh) put(f, 'f');
    for (const f of zoomPlanned) put(f, 'p');
    const room = most - kindsBoxes;
    if (new Set([...all, ...hit.keys()]).size >= 2 && hit.size <= room) {
      const pw = new Map();
      const padd = (a, b) => { if (!inZoom(a) || !inZoom(b)) return; const x = pieceOf(a), y = pieceOf(b); if (x === y) return; const k = x + SEP + y; pw.set(k, (pw.get(k) ?? 0) + 1); };
      for (const [f, tos] of imports) for (const t of tos) padd(f, t);
      const pbefore = new Set(pw.keys());
      for (const l of links) padd(l.from, l.to);
      const pbad = new Set(wrong.filter((v) => inZoom(v.file) && inZoom(v.target)).map((v) => pieceOf(v.file) + SEP + pieceOf(v.target)));
      const near = new Map();
      for (const [k, w] of pw) { const [a, b] = k.split(SEP); if (hit.has(a) && !hit.has(b)) near.set(b, (near.get(b) ?? 0) + w); if (hit.has(b) && !hit.has(a)) near.set(a, (near.get(a) ?? 0) + w); }
      const shown = [...hit.keys(), ...[...near].sort((x, y) => y[1] - x[1]).slice(0, Math.max(0, room - hit.size)).map(([p]) => p)];
      const id = (p) => 'z' + shown.indexOf(p);
      const c = chart(built);
      for (const p of shown) { const h = hit.get(p); c.box(id(p), h ? withLately([fit(cap(pname(p)), what(h)), what(h)], filesOf.get(p) ?? []) : [short(cap(pname(p)))], h ? look(h) : ''); }
      for (const k of pw.keys()) {
        const [a, b] = k.split(SEP);
        if (!shown.includes(a) || !shown.includes(b) || (!hit.has(a) && !hit.has(b))) continue;
        c.edge(id(a), id(b), pbad.has(k) ? 'bad' : pbefore.has(k) ? 'plain' : 'new');
      }
      const at = seam?.home && inZoom(seam.home) && shown.includes(pieceOf(seam.home)) ? pieceOf(seam.home) : shown[0];
      if (kindsIn) kinds(c, id(at));
      marked = [...hit.keys()].filter((p) => hit.get(p).c || hit.get(p).f).map((p) => pname(p));
      inside = { title: 'Inside ' + nameOf(zoom).replace(/^The /, 'the '), mermaid: c.text() };
    }
  }
  const kindsOut = !!seam && (!inside || !kindsIn);

  // the strip: the touched parts between what uses them (left) and what they need (right); an arrow only when it touches a change
  const near = new Map(), side = new Map();
  for (const [k, w] of weight) {
    const [a, b] = k.split(SEP);
    if (touchedBy.has(a) && !touchedBy.has(b)) { near.set(b, (near.get(b) ?? 0) + w); if (!side.has(b)) side.set(b, 1); }
    if (touchedBy.has(b) && !touchedBy.has(a)) { near.set(a, (near.get(a) ?? 0) + w); side.set(a, -1); }
  }
  const room = Math.max(0, most - drawn.length - (kindsOut ? kindsBoxes : 0));
  const context = [...near].sort((x, y) => y[1] - x[1]).slice(0, room).map(([p]) => p);
  const shown = [...context.filter((p) => side.get(p) < 0), ...drawn, ...context.filter((p) => side.get(p) > 0)];
  const idOf = (part) => 'p' + shown.indexOf(part);
  // the kinds under the part that holds them when it is drawn, else under the first touched part
  if (kindsOut) home = seam.part && shown.includes(seam.part) ? seam.part : touched[0];
  for (const p of shown) {
    const t = touchedBy.get(p);
    // a touched part says what changes in it, counted (the files are listed under the picture); the others only their name
    if (!t) { pic.box(idOf(p), [nameOf(p)]); continue; }
    const h = count(t.changed, t.fresh, t.planned);
    const sum = h.c || h.f ? [h.c ? h.c + ' changed' : '', h.f ? h.f + ' new' : ''].filter(Boolean).join(', ') : 'planned, not built';
    pic.box(idOf(p), withLately([nameOf(p), nameOf(p).toLowerCase() === folderOf(p).toLowerCase() ? sum : folderOf(p) + ': ' + sum], [...t.changed, ...t.fresh]), look(h));
  }
  for (const k of weight.keys()) {
    const [a, b] = k.split(SEP);
    if (!shown.includes(a) || !shown.includes(b) || (!touchedBy.has(a) && !touchedBy.has(b) && !bad.has(k))) continue;
    // two parts that need each other: the second arrow says so
    const loop = weight.has(b + SEP + a) && shown.indexOf(b) < shown.indexOf(a) && !bad.has(k) && before.has(k);
    pic.edge(idOf(a), idOf(b), bad.has(k) ? 'bad' : !before.has(k) ? 'new' : loop ? 'back' : 'plain');
  }
  if (home) kinds(pic, idOf(home));

  // the picture in one line of text, for the chat: Screens → Server → [Route building: ways up] → Saved data
  const two = (xs) => xs.slice(0, 2);
  const listed = (xs) => (xs.length > 3 ? xs.slice(0, 3).join(', ') + ' and ' + (xs.length - 3) + ' more' : xs.join(', '));
  const line = [...two(shown.filter((p) => side.get(p) < 0)).map(nameOf), ...touched.map((p) => '[' + nameOf(p) + (p === zoom && marked.length ? ': ' + listed(marked) : '') + ']'), ...two(shown.filter((p) => side.get(p) > 0)).map(nameOf)].join(' → ');

  // the facts the owner judges it by, in plain words: what it adds, what it changes, what breaks a rule and why that matters
  const facts = [];
  const all = new Set([...sizes.keys(), ...touched]).size;
  if (seam?.kind) {
    const others = (seam.kinds ?? []).filter((k) => k !== seam.kind);
    facts.push('It adds ' + seam.kind + ' to the ' + seam.name + (others.length ? ', beside ' + list(others.slice(0, 4)) + (others.length > 4 ? ' and ' + (others.length - 4) + ' more' : '') : '') + '.');
  } else if (seam?.fresh) facts.push('It starts something the app will have several kinds of: ' + seam.name + '.');
  else if (seam) facts.push('It changes what all the ' + seam.name + ' have in common.');
  facts.push("It changes " + touched.length + " of the app's " + all + " parts" + (touched.length ? ': ' + list(touched.map(said)) : '') + '.');
  if (drewFlow) facts.push('In ' + (flow.title || 'its flow').replace(/^\w/, (c) => c.toLowerCase()) + ', the step' + (marked.length === 1 ? '' : 's') + ' it changes: ' + list(marked) + '.');
  const known = new Set(files);
  const newParts = touched.filter((p) => !sizes.has(p) || (!touchedBy.get(p).changed.length && sizes.get(p) === touchedBy.get(p).fresh.filter((f) => known.has(f)).length));
  if (newParts.length) facts.push('A new part: ' + list(newParts.map(said)) + '.');
  for (const v of [...bad.values()].slice(0, 3)) {
    facts.push('**Breaks a rule:** a link from ' + said(partOf(v.file)) + ' to ' + said(partOf(v.target)) + '.' + (v.why ? ' ' + v.why.replace(/\.?$/, '.') : '') + ' (' + base(v.file) + ' uses ' + base(v.target) + '; the rule: ' + v.rule + ')');
  }
  const newer = [...weight.keys()].filter((k) => !before.has(k) && !bad.has(k)).map((k) => 'a link from ' + k.split(SEP).map(said).join(' to '));
  if (newer.length) facts.push('New: ' + newer.join('; ') + '.');
  for (const h of hot) {
    const why = [h.changes ? 'changed ' + plural(h.changes, 'time') + ' in the last 3 months' : '', h.lines && h.max ? h.lines + ' lines of the ' + h.max + ' a file may have' : ''].filter(Boolean).join(', and ');
    facts.push('A file that is costly to change: ' + base(h.file) + ', ' + why + '.');
  }
  if (removed.length) facts.push('It removes the last code of ' + list(removed.map(said)) + '.');
  // two parts that needed each other already, one of them touched
  function loopsOf() { return [...before].filter((k) => { const [a, b] = k.split(SEP); return before.has(b + SEP + a) && touched.includes(a) && (!touched.includes(b) || a < b); }); }
  if (built) {
    if (unplanned.size) facts.push('**Not in the plan:** ' + list([...unplanned].slice(0, 5).map(base)) + (unplanned.size > 5 ? ' and ' + (unplanned.size - 5) + ' more' : '') + '.');
    if (notBuilt.length) facts.push('Planned but not built: ' + list(notBuilt.slice(0, 5).map(base)) + (notBuilt.length > 5 ? ' and ' + (notBuilt.length - 5) + ' more' : '') + '.');
    if (!unplanned.size && !notBuilt.length) facts.push('Built as planned: every file the plan named, and no other.');
  }

  // a loop that was there before is said, not the verdict: on an app with one, every picture would say Watch
  for (const k of loopsOf()) facts.push(cap(k.split(SEP).map(said).join(' and ')) + ' need each other' + (k.split(SEP).every((p) => shown.includes(p)) && !bad.has(k) && !bad.has(k.split(SEP).reverse().join(SEP)) ? ' (the arrow and back)' : '') + ': a change in one can break the other.');
  // the verdict, on top: the one thing to look at, or why it fits
  const busiest = [...hot].filter((h) => h.changes).sort((x, y) => y.changes - x.changes)[0];
  const firstBad = [...bad.values()][0];
  const firstNew = [...weight.keys()].find((k) => !before.has(k) && !bad.has(k));
  const beside = (seam?.kinds ?? []).filter((k) => k !== seam?.kind);
  const verdict = firstBad ? { word: 'Watch', text: said(partOf(firstBad.file)) + ' now reaches ' + said(partOf(firstBad.target)) + ', which a rule of the project forbids' }
    : unplanned.size ? { word: 'Watch', text: 'it changed ' + list([...new Set([...unplanned].map(partOf))].map(said)) + ' in files the plan did not name' }
    : firstNew ? { word: 'Watch', text: firstNew.split(SEP).map(said).join(' now reaches ') }
    : newParts.length ? { word: 'Watch', text: 'it starts a new part of the app: ' + list(newParts.map(said)) }
    : seam?.fresh ? { word: 'Watch', text: 'it starts something the app will have several kinds of: ' + seam.name }
    : busiest ? { word: 'Watch', text: 'the file ' + base(busiest.file) + ' changed ' + busiest.changes + ' times in 3 months: a change there often needs another' }
    : seam?.kind ? { word: 'Fits', text: seam.kind + ' in its own file, one more of the ' + seam.name + (beside.length ? ' beside ' + list(beside.slice(0, 3)) : '') }
    : touched.length === 1 ? { word: 'Fits', text: 'it stays inside ' + said(touched[0]) + (marked.length ? ', in ' + list(marked.slice(0, 3)) : '') }
    : { word: 'Fits', text: 'it changes ' + list(touched.map(said)) + ', and adds no link between parts' };
  verdict.text = verdict.text.replace(/^\w/, (c) => c.toUpperCase());
  return { mermaid: pic.text(), inside, line, verdict, facts, touched, shown, compared: built };
}
