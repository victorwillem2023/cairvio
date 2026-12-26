// The module map: the architecture the owner chose (/arch design), written once in `modules` (workflow/config/rules.json) and held
// by the gate's *modules* step. A module is one feature folder (or a few files) with an optional front door; it names the
// modules it `uses` and the rules it `owns`. The map itself has no loops and no module uses one of a higher tier, so there is
// always an order to build, test and read in. Outside packages name the modules that may load them (`usedBy`) and those that may
// only name their types (`types`). Files in `wiring` (where the app is put together) may import any module.
//   modules: { list: [{ name, path, tier?, door?, uses?, owns?, about? }], packages?: [{ name, usedBy?, types? }], wiring?: [glob] }
// `path` is a folder (`src/core/weather`), a file (`src/core/analyze.ts`) or a list of both; a file belongs to the module whose path
// matches it most closely. A file in no module is not checked here (the layer rules still are). Pure: no I/O here.
import { matchesAny } from './glob.mjs';
import { cmd, inMode } from './standalone.mjs';

const pathsOf = (m) => (Array.isArray(m.path) ? m.path : m.path ? [m.path] : []).map((p) => String(p).replace(/\\/g, '/').replace(/\/+$/, ''));
const isFilePath = (p) => /\.[^./]+$/.test(p.split('/').pop() ?? '');
/** A test by its name, as the gate's own test search reads them: a Rust `leg_tests.rs` or `tests.rs` beside the code, a `x.test.ts`. */
export const namedTest = (f) => /(?:^|\/)(?:tests?|e2e|specs?)\/|\.(?:test|spec)\.\w+$|_tests?\.\w+$|(?:^|\/)tests?\.\w+$|(?:^|\/)test_\w+\.py$/.test(f);

/** The module a file belongs to (the one whose path matches it most closely), or null. */
export function moduleOf(file, list = []) {
  let best = null, bestLen = -1;
  for (const m of list) {
    for (const p of pathsOf(m)) {
      const hit = isFilePath(p) ? file === p : file === p || file.startsWith(`${p}/`);
      // a file named on its own is closer than any folder
      const len = isFilePath(p) ? Infinity : p.length;
      if (hit && len > bestLen) { best = m; bestLen = len; }
    }
  }
  return best;
}

/** Problems with the map itself, one line each: a name twice, a use of a module that does not exist, a higher tier, a loop. */
export function mapProblems(map) {
  const list = map?.list ?? [];
  const out = [];
  const byName = new Map();
  for (const m of list) {
    if (!m.name) { out.push(`a module with no name (path ${JSON.stringify(m.path)})`); continue; }
    if (byName.has(m.name)) out.push(`two modules are named "${m.name}"`);
    byName.set(m.name, m);
    if (!pathsOf(m).length) out.push(`${m.name} has no path`);
  }
  for (const m of list) for (const u of m.uses ?? []) {
    const t = byName.get(u);
    if (!t) out.push(`${m.name} uses "${u}", which is no module`);
    else if (u === m.name) out.push(`${m.name} uses itself`);
    else if (typeof m.tier === 'number' && typeof t.tier === 'number' && t.tier > m.tier) out.push(`${m.name} (tier ${m.tier}) uses ${u}, a higher tier (${t.tier}): a module uses its own tier or lower`);
  }
  for (const p of map?.packages ?? []) for (const u of [...(p.usedBy ?? []), ...(p.types ?? [])]) if (!byName.has(u)) out.push(`package ${p.name} names "${u}", which is no module`);
  for (const loop of mapLoops(list)) out.push(`these modules use each other in a loop: ${loop.join(', ')}: cut it (one of them must stop using another), so the map has an order`);
  return out;
}

/** The loops in the map's `uses` (strongly connected groups of two or more, or none): [[name, ...]]. */
export function mapLoops(list = []) {
  const g = new Map(list.map((m) => [m.name, (m.uses ?? []).filter((u) => u !== m.name)]));
  return sccs(g).filter((c) => c.length > 1);
}

/** Tarjan's strongly connected groups of a graph (name -> [name]), each in its order of discovery. */
export function sccs(g) {
  let i = 0; const idx = new Map(), low = new Map(), on = new Set(), stack = [], out = [];
  const visit = (v) => {
    idx.set(v, i); low.set(v, i); i++; stack.push(v); on.add(v);
    for (const w of g.get(v) ?? []) {
      if (!g.has(w)) continue;
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const c = []; let w;
      do { w = stack.pop(); on.delete(w); c.push(w); } while (w !== v);
      out.push(c.reverse());
    }
  };
  for (const v of g.keys()) if (!idx.has(v)) visit(v);
  return out;
}

// the import's target is past the used module's door: the door is a file, or a folder whose index file is the door
const pastDoor = (to, m) => {
  if (!m.door) return false;
  const d = String(m.door).replace(/\\/g, '/').replace(/\/+$/, '');
  return isFilePath(d) ? to !== d : !matchesAny(to, [`${d}/index.*`]);
};

/**
 * Every import that breaks the map: [{ rule, file, target, key, from, to, why }], `why` one of
 *   'uses'   the target's module is not in the file's module's `uses`
 *   'door'   the target is in a used module, past its front door
 *   'package' an outside package the file's module may not load (or may only name for its types)
 * Type-only imports count as uses between modules (a dependency is one either way); for a package, a module in `types` may
 * import it for its types only. Tests (`isTest`, or a test by its name) and wiring files are not checked.
 */
export function moduleViolations(graph, map, { isTest = () => false } = {}) {
  const list = map?.list ?? [];
  if (!list.length) return [];
  const wiring = map.wiring ?? [];
  const out = [];
  const add = (file, target, from, to, why) => out.push({ rule: `module ${from.name}`, file, target, key: `module|${file}|${target}`, from: from.name, to, why });
  for (const file of graph.files.keys()) {
    if (isTest(file) || namedTest(file) || matchesAny(file, wiring)) continue;
    const from = moduleOf(file, list);
    if (!from) continue;
    const uses = new Set(from.uses ?? []);
    for (const target of graph.imports.get(file) ?? []) {
      const to = moduleOf(target, list);
      if (!to || to === from || isTest(target)) continue;
      // a module inside another (src/a and src/a/b) may reach its parent's files only through `uses` too
      if (!uses.has(to.name)) add(file, target, from, to.name, 'uses');
      else if (pastDoor(target, to)) add(file, target, from, to.name, 'door');
    }
    for (const p of map.packages ?? []) {
      const named = (u) => u === p.name || u.startsWith(`${p.name}/`);
      // each name is in `uses` once; one in `typeUses` is imported only for its types (a lazy `import()` still loads it)
      const all = [...new Set((graph.uses?.get(file) ?? []).filter(named))];
      const typeOnly = all.filter((u) => graph.typeUses?.get(file)?.has?.(u));
      const runtime = all.filter((u) => !typeOnly.includes(u));
      const may = (p.usedBy ?? []).includes(from.name), mayTypes = may || (p.types ?? []).includes(from.name);
      for (const u of runtime) if (!may) add(file, u, from, p.name, 'package');
      for (const u of typeOnly) if (!mayTypes) add(file, u, from, p.name, 'package');
    }
  }
  return out;
}

/** A violation in words, with the next step. */
export function moduleLine(v, map) {
  const m = (map?.list ?? []).find((x) => x.name === v.to);
  if (v.why === 'door') return `${v.file} (${v.from}) imports ${v.target}, past the front door of ${v.to}: import ${m?.door ?? 'its door'} instead`;
  if (v.why === 'package') return inMode`${v.file} (${v.from}) loads ${v.target}: ${v.from} is not among the modules that may (${v.to} in the module map). Go through the module that may, or propose a change to the map: npm run arch -- --propose "<title>"`;
  return inMode`${v.file} (${v.from}) imports ${v.target} (${v.to}), which ${v.from} does not use in the module map. Plug in where the map allows, or propose a change to the map: npm run arch -- --propose "<title>" (the owner decides)`;
}

/**
 * A first map from the code as it is (for /arch design on a project that has none): one module per folder that holds code
 * under `roots` (at most `depth` folders below a root), each using what it imports today. `loops` names the groups that import
 * each other in a circle: the design round decides where to cut them. Tiers follow the order of the groups.
 */
export function draftMap(graph, { roots = ['src'], depth = 2, isTest = () => false } = {}) {
  const folderOf = (f) => {
    const root = roots.find((r) => f.startsWith(`${r}/`));
    if (!root) return null;
    const rest = f.slice(root.length + 1).split('/').slice(0, -1).slice(0, depth);
    return [root, ...rest].join('/');
  };
  const names = new Map();
  for (const f of graph.files.keys()) { if (isTest(f)) continue; const d = folderOf(f); if (d) names.set(d, (names.get(d) ?? 0) + 1); }
  // the root is left out of a name when there is one root (src/core -> core), kept when there are several (lib/util, src/util)
  const list = [...names.keys()].sort().map((path) => ({ name: roots.length > 1 ? path : path.split('/').slice(1).join('/') || path, path }));
  const uses = new Map(list.map((m) => [m.name, new Set()]));
  for (const [f, tos] of graph.imports) {
    if (isTest(f)) continue;
    const a = moduleOf(f, list);
    if (!a) continue;
    for (const t of tos) { const b = moduleOf(t, list); if (b && b !== a && !isTest(t)) uses.get(a.name).add(b.name); }
  }
  for (const m of list) m.uses = [...uses.get(m.name)].sort();
  const groups = sccs(new Map(list.map((m) => [m.name, m.uses])));
  // Tarjan finds a group after every group it uses: the order found is lowest tier first
  const tierOf = new Map();
  for (const c of groups) {
    const t = Math.max(-1, ...c.flatMap((n) => list.find((m) => m.name === n).uses.filter((u) => !c.includes(u)).map((u) => tierOf.get(u) ?? 0))) + 1;
    for (const n of c) tierOf.set(n, t);
  }
  for (const m of list) m.tier = tierOf.get(m.name) ?? 0;
  return { list, loops: groups.filter((c) => c.length > 1), files: Object.fromEntries(names) };
}

/** What a file may use, for an agent before it writes code: a few lines. */
export function whereLines(file, map) {
  const list = map?.list ?? [];
  if (matchesAny(file, map?.wiring ?? [])) return [`${file} is wiring: it puts the app together and may import any module`];
  const m = moduleOf(file, list);
  if (!m) return [inMode`${file} is in no module of the map (workflow/config/rules.json, modules): only the layer rules hold it`];
  const usedBy = list.filter((x) => (x.uses ?? []).includes(m.name)).map((x) => x.name);
  const doorOf = (n) => { const x = list.find((y) => y.name === n); return x?.door ? `${n} (through ${x.door})` : n; };
  const pk = (map.packages ?? []).filter((p) => (p.usedBy ?? []).includes(m.name) || (p.types ?? []).includes(m.name)).map((p) => ((p.usedBy ?? []).includes(m.name) ? p.name : `${p.name} (types only)`));
  return [
    `${file} is in ${m.name}${typeof m.tier === 'number' ? `, tier ${m.tier}` : ''}${m.about ? `: ${m.about}` : ''}`,
    `it may use: ${(m.uses ?? []).length ? m.uses.map(doorOf).join(', ') : 'no other module'}${pk.length ? `; packages: ${pk.join(', ')}` : ''}`,
    `used by: ${usedBy.length ? usedBy.join(', ') : 'no module'}${(m.owns ?? []).length ? `; owns the rules: ${m.owns.map(ownsText).join('; ')}` : ''}`,
  ];
}

/**
 * The rules the map's modules own, as ratchets (lib/ratchet.mjs): an entry of `owns` written as { rule, patterns } counts each
 * pattern outside its module (and the tests), so a second home for a rule shows as a count that rose. A plain text entry is only
 * said (`--where`); patterns make it checked.
 */
export function ownsRatchets(map, { within = ['**'], tests = null, files = null } = {}) {
  const out = [];
  const list = map?.list ?? [];
  for (const m of list) for (const o of m.owns ?? []) {
    const patterns = !o || typeof o !== 'object' ? [] : Array.isArray(o.patterns) ? o.patterns : o.patterns ? [String(o.patterns)] : [];
    if (!patterns.length) continue;
    // the module's own files: with the file list, exactly those moduleOf puts in it (a module nested inside it is not its own)
    const own = files ? [...files].filter((f) => moduleOf(f, list) === m) : pathsOf(m).map((p) => (isFilePath(p) ? p : `${p}/**`));
    out.push({ name: `${o.rule} (${m.name})`, include: within, exclude: [...own, ...(tests ? [tests] : [])], patterns });
  }
  return out;
}

/** What a module owns, in words: a text entry as it is, a checked one by its rule. */
export const ownsText = (o) => (o && typeof o === 'object' ? o.rule : String(o));

/**
 * Where the folders and the map differ, so the folder tree is the map: a module whose path is not one folder (`loose|<name>`),
 * and a code file in no module beside the modules (`stray|<file>`: under a folder that holds a module's folder; not a test, not
 * wiring). Held like a ratchet (the baseline's `moduleShape`): a new loose module or stray file fails, the ones counted shrink.
 */
export function shapeProblems(map, files = [], { isTest = () => false } = {}) {
  const list = map?.list ?? [];
  const loose = list.filter((m) => { const ps = pathsOf(m); return ps.length !== 1 || isFilePath(ps[0]); }).map((m) => `loose|${m.name}`);
  const parent = (p) => p.split('/').slice(0, -1).join('/');
  const roots = [...new Set(list.flatMap((m) => pathsOf(m).map(parent)).filter(Boolean))];
  const strays = [...files].filter((f) => !isTest(f) && !namedTest(f) && !matchesAny(f, map?.wiring ?? []) && !moduleOf(f, list) && roots.some((r) => f.startsWith(`${r}/`)))
    .map((f) => `stray|${f}`);
  return [...loose, ...strays].sort();
}

/** A shapeProblems key in words, with the way out. */
export function shapeLine(key, map) {
  const [kind, what] = [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)];
  if (kind === 'loose') {
    const m = (map?.list ?? []).find((x) => x.name === what);
    const n = m ? pathsOf(m).length : 0;
    return `${what}: a module is one folder, with its front door in it; its path is ${n === 1 ? 'a file' : `${n} paths`}. Move its files into one folder and point its path there`;
  }
  return `${what}: in no module. Move it into the folder of the module it belongs to, or name it in the map's wiring if it puts the app together`;
}

/** The part of a module folder's CLAUDE.md the map writes (`npm run arch -- --notes`; the rest of the file is the owner's). */
export const NOTE_START = '<!-- the module map: npm run arch -- --notes writes this part from workflow/config/rules.json -->';
export const NOTE_END = '<!-- end of the module map part -->';

/** The modules that are one folder: [{ module, folder }] (a file or a list of paths has no folder of its own). */
export function moduleFolders(map) {
  return (map?.list ?? []).map((m) => ({ module: m, paths: pathsOf(m) })).filter((x) => x.paths.length === 1 && !isFilePath(x.paths[0])).map((x) => ({ module: x.module, folder: x.paths[0] }));
}

/** A module's part of its folder's CLAUDE.md: what it is, what it may use, who uses it, what it owns. Short: it loads on every read there. */
export function moduleNote(m, map) {
  const list = map?.list ?? [];
  const doorOf = (n) => { const x = list.find((y) => y.name === n); return x?.door ? `${n} (through ${x.door})` : n; };
  const usedBy = list.filter((x) => (x.uses ?? []).includes(m.name)).map((x) => x.name);
  const pk = (map?.packages ?? []).filter((p) => (p.usedBy ?? []).includes(m.name) || (p.types ?? []).includes(m.name)).map((p) => ((p.usedBy ?? []).includes(m.name) ? p.name : `${p.name} (types only)`));
  return [
    NOTE_START,
    `**Module ${m.name}**${typeof m.tier === 'number' ? ` (tier ${m.tier})` : ''}${m.about ? `: ${m.about}` : ''}`,
    `- May use: ${(m.uses ?? []).length ? m.uses.map(doorOf).join(', ') : 'no other module'}${pk.length ? `; packages: ${pk.join(', ')}` : ''}. Used by: ${usedBy.length ? usedBy.join(', ') : 'no module'}.`,
    ...(m.door ? [`- Others import it through ${m.door}: what it offers is listed there.`] : []),
    ...((m.owns ?? []).length ? [`- Owns: ${m.owns.map(ownsText).join('; ')}. Nowhere else does this; the gate counts a second copy.`] : []),
    '- A new file made in this folder belongs to this module. Something that needs another use: `' + cmd('arch --propose') + '`.',
    NOTE_END,
  ].join('\n');
}

/** A folder's CLAUDE.md with the module's part written in (a new file when there is none), the rest kept as it is. */
export function withModuleNote(text, m, map, folder) {
  const note = moduleNote(m, map);
  if (text == null || !text.trim()) return `# ${folder}: notes for AI coding agents\n\n${note}\n`;
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const t = text.replace(/\r\n/g, '\n');
  const a = t.indexOf(NOTE_START), b = t.indexOf(NOTE_END);
  const out = a >= 0 && b > a ? t.slice(0, a) + note + t.slice(b + NOTE_END.length)
    // after the title (its first line) when it has one, else on top
    : /^#[^\n]*\n/.test(t) ? t.replace(/^(#[^\n]*\n)\n?/, `$1\n${note}\n\n`) : `${note}\n\n${t}`;
  return out.replace(/\n/g, nl);
}

/** The module folders whose CLAUDE.md lacks the map's part or holds an older one: [{ module, folder, file }]. `read(file)` is its text or null. */
export function staleNotes(map, read) {
  const same = (t) => t.replace(/\r\n/g, '\n').replaceAll('npm run arch -- ', 'cairvio arch '); // the command as either mode names it
  return moduleFolders(map).map(({ module, folder }) => ({ module, folder, file: `${folder}/CLAUDE.md` }))
    .filter((x) => { const t = read(x.file); return t == null || same(withModuleNote(t, x.module, map, x.folder)) !== same(t); });
}
