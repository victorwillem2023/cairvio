// The picture of one change, for the owner to judge before it is built and to check after (lib/picture.mjs): the app's main
// parts, what the change touches marked, the links between them, and the facts under it in plain words, as a figure in text
// for the chat (lib/changetext.mjs, lib/textfigure.mjs). No page is made and nothing opens.
//   npm run picture -- <topic>                  from the spec's "Files that change" (and its "Extends:" line)
//   npm run picture -- <topic> --files a,b      a plan with no spec: the files it will change or add
//   npm run picture -- <topic> --built          in the session folder: the change as it is (new links, links the rules forbid),
//                                                beside the plan, with the review's findings
//   --words                                     with --built: each changed file in words instead of the figure (the brief's Step sections)
//   --json                                      the figure's data as one line of JSON instead ("data: {...}"), for a tool or a test
//   --steps                                     with --built: each changed file's steps as the code reads them, numbered, for
//                                                the brief's Step sections (lib/briefsteps.mjs)
//   --figures                                   with --built: the values the change moved, with their code names, for the
//                                                brief's Name: lines (lib/figures.mjs)
//   npm run picture -- --trouble '<json>'        the trouble spots (lib/troublemap.mjs): { card, why, files, areas }, from board --show
// It prints the picture as one line ("line: Screens → [Route building: ways up] → Saved data"), then the figure between a
// "figure:" line and an "end of figure" line, for the answer as it is in a code block, and the facts.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { buildGraph, keepsTypeBraces, projectAliases } from './lib/graph.mjs';
import { findViolations } from './lib/boundaries.mjs';
import { doorRules } from './lib/seams.mjs';
import { resolvePath, specFiles, specSection } from './lib/claims.mjs';
import { extendsLineOf } from './lib/extends.mjs';
import { changePicture, extendsOf, flowSteps, names, partName, partOf, stepOf } from './lib/picture.mjs';
import { codeTest } from './lib/lang.mjs';
import { globToRegExp, matchesAny } from './lib/glob.mjs';
import { MAIN } from './lib/branch.mjs';
import { fileNamed, stepWords } from './lib/briefsteps.mjs';
import { briefOf, changeText, findingsOf, looksOf, openingWords, parsePatch, planText, stepsText } from './lib/changetext.mjs';
import { loadParser, projectWords, readable, readFunctions } from './lib/codereader.mjs';
import { CODE_VALUE, figureSentence, figuresOf, sayValue, settingsOf, sizeOf } from './lib/figures.mjs';
import { changeSteps, importersOf, leaning, wayThrough } from './lib/steps.mjs';
import { isRust } from './lib/rustreader.mjs';
import { troubleParts, troubleText } from './lib/troublemap.mjs';
import { shippedRecords } from './lib/codestate.mjs';
import { GENERATED } from './lib/shipped.mjs';
import { namesFile, asName, nameProblem, readNames } from './lib/names.mjs';
import { ghRun } from './lib/gh.mjs';
import { readCard } from './lib/board.mjs';
import { readConfig } from './lib/config.mjs';
import { cmd, standalone, inMode } from './lib/standalone.mjs';
import { IN_WINDOW, toWindow } from './lib/inwindow.mjs';
import { builtShown, troubleShown } from './lib/windowdata.mjs';
// core.quotePath off: a name with an accent comes back as written, not quoted
const git = (...a) => { try { return execFileSync('git', ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).trim(); } catch { return ''; } };
const root = standalone?.projectRoot ?? (git('rev-parse', '--show-toplevel') || process.cwd());
process.chdir(root);
const main = resolve(git('worktree', 'list', '--porcelain').split('\n')[0].replace(/^worktree /, '').trim() || root);
const args = process.argv.slice(2);
const topic = args.find((a) => !a.startsWith('--') && !['--files', '--trouble'].includes(args[args.indexOf(a) - 1]));
const trouble = args.includes('--trouble') ? args[args.indexOf('--trouble') + 1] : null;
const built = args.includes('--built');
// the session's card is a bug or small (its labels), and how many lines the change has to look at: set by changeData
let cardSmall = false, pageLooks = 0;
// a figure for the answer: between two lines of its own, so whoever reads the output takes it whole, as it is
const showFigure = (lines) => console.log(['figure:', ...lines, 'end of figure'].join('\n'));
// the code reader for the change's steps (lib/codereader.mjs): the project's own, or none
const parser = built ? await loadParser(process.cwd()) : null;
if (trouble === null && (!topic || !/^[\w.-]+$/.test(topic))) { console.log(`usage: ${cmd('picture <topic> [--files a,b] [--built]')}   or   ${cmd('picture --trouble "<json>"')}`); process.exit(1); }
const config = readConfig();
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
// a part's name and what it does: "parts" in the config, a name alone or { name, does }
const partNames = {}, partDoes = {};
for (const [k, v] of Object.entries(config.parts ?? {})) { if (typeof v === 'string') partNames[k] = v; else if (v && typeof v === 'object') { if (v.name) partNames[k] = String(v.name); if (v.does) partDoes[k] = String(v.does); } }
// the project's names (lib/names.mjs): a part by its folder, a file by its path, a setting or a function by its code name
const NAMES_FILE = namesFile();
const { names: ownNames, problems: nameProblems } = readNames(read(NAMES_FILE));

// a part with no name of its own or plain one: what its folder's CLAUDE.md says it is ("# src/router: our own router, in Rust")
const titled = (part) => { const t = /^#\s+[^:\n]+:\s+([^\n]+)/.exec(read(join(part, 'CLAUDE.md')) ?? '')?.[1]?.split(/[,;(—]/)[0].trim(); return t && !/notes|where things are|^rules/i.test(t) && t.length < 40 ? t[0].toUpperCase() + t.slice(1) : null; };

// the app's code: what the gate reads, less the kit's own machinery and the tests
const isTest = config.tests ? (f) => globToRegExp(config.tests).test(f) : () => false;
const isCode = codeTest(config);
const app = (f) => isCode(f) && !isTest(f) && !f.startsWith('workflow/') && !/(^|\/)tests?\//.test(f);
const tracked = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter((f) => f && existsSync(f));
const codeFiles = tracked.filter((f) => (config.roots ?? ['src']).some((r) => f.startsWith(r + '/')) && !matchesAny(f, config.skipFiles ?? []) && app(f));
const aliases = projectAliases(config.apps, read), keepBraces = keepsTypeBraces(config.apps, read);
const graph = buildGraph(new Map(codeFiles.map((f) => [f, readFileSync(f, 'utf8')])), tracked.filter((f) => !isCode(f)), { aliases, keepBraces });
// a file of the app's own: code the gate reads, or another file (styles, a page, data) in a part that holds some
const codeParts = new Set(codeFiles.map(partOf));
// a key of the names file that is a part (its folder, as partOf gives it: "src/web", "lib"), named like any other part; a
// key that is neither a part nor a path is a code name (a setting, a function)
const allParts = new Set(tracked.map(partOf)), all0 = (k) => tracked.includes(k);
const partKey = (k) => allParts.has(k.replace(/\/$/, '')) || k.endsWith('/');
for (const [k, v] of ownNames) if (partKey(k)) partNames[k.replace(/\/$/, '')] = v;
const codeNames = [...ownNames].filter(([k]) => !partKey(k) && !k.includes('/') && !all0(k));
for (const p of new Set(tracked.filter((f) => (config.roots ?? ['src']).some((r) => f.startsWith(r + '/'))).map(partOf))) if (!partNames[p] && partName(p) === p.split('/').pop()) { const t = titled(p); if (t) partNames[p] = t; }
const inApp = (f) => (isCode(f) ? (config.roots ?? ['src']).some((r) => f.startsWith(r + '/')) && !matchesAny(f, config.skipFiles ?? []) && app(f) : codeParts.has(partOf(f)) && !isTest(f) && !/(^|\/)tests?\//.test(f));

// a short path (`climb/route-up.ts`) to the file it names; a new one to the folder that ends the same way
const all = new Set(tracked);
const dirs = [...new Set(tracked.map((f) => f.slice(0, f.lastIndexOf('/'))))];
const tops = new Set(tracked.map((f) => f.split('/')[0]));
const full = (p) => { if (tops.has(p.split('/')[0])) return [p]; const hit = resolvePath(p, all); if (hit.length !== 1 || hit[0] !== p || existsSync(p) || !p.includes('/')) return hit; const dir = p.slice(0, p.lastIndexOf('/')); const at = dirs.filter((d) => d.endsWith('/' + dir)); return at.length === 1 ? [at[0] + p.slice(dir.length)] : [p]; };

// the flows' pages (docs/anatomy/<flow>.md) as their steps, each with the part its files live in
const pages = (() => { try { return readdirSync('docs/anatomy').filter((f) => f.endsWith('.md') && f !== 'README.md'); } catch { return []; } })()
  .map((f) => ({ slug: f.slice(0, -3), ...flowSteps(read(join('docs/anatomy', f))) }))
  // the part a flow lives in: the one holding most of the files its page names
  .map((p) => { const by = new Map(); for (const f of codeFiles) if (p.jobs.some((j) => j.homes.some((h) => names(f, h)))) by.set(partOf(f), (by.get(partOf(f)) ?? 0) + 1); return { ...p, part: [...by].sort((a, b) => b[1] - a[1])[0]?.[0] }; });

// the trouble spots: the parts a card lands on that the records flag, with what keeps coming back there
if (trouble !== null) {
  let t;
  try { t = JSON.parse(trouble); } catch { console.log('picture: --trouble takes { card, why, files, areas } as JSON'); process.exit(1); }
  const parts = troubleParts({ records: shippedRecords(root), files: t.files ?? [], areas: t.areas ?? [] });
  if (!parts.length) { console.log('figure: none, no shipped record says which part of the code that is'); process.exit(0); }
  // each file by its name, else its opening words; and every part of the app, to say the rest is quiet
  const titles = Object.fromEntries(parts.flatMap((p) => p.files.map((f) => { const x = read(f.file); return [f.file, ownNames.get(f.file) || (x ? openingWords(x.split('\n').map((l) => ['+', l])) : null)]; })).filter(([, w]) => w));
  if (toWindow('trouble', troubleShown({ card: t.card ?? null, why: t.why ?? [], parts, names: partNames, titles, all: [...new Set(codeFiles.map(partOf))] }), t.card?.number)) { console.log(IN_WINDOW); process.exit(0); }
  showFigure(troubleText({ card: t.card ?? null, why: t.why ?? [], parts, names: partNames, titles, all: [...new Set(codeFiles.map(partOf))] }));
  process.exit(0);
}

const specDir = standalone?.specDir ?? 'workflow/specs';
const spec = read(join(root, specDir, topic + '.md')) ?? read(join(main, specDir, topic + '.md'));
let changed = [], fresh = [], links = [], wrong = [], others = [], gone = [], planned = null;
let isNew = (f) => !existsSync(f), wasDeleted = new Set(), base = '', ownTouched = [];
const planNamed = new Set();
// the app's own files for the brief and the verdict: what the gate reads, and other source under the roots (a Rust core, a
// style sheet), less tests and notes
const ownFile = (f) => inApp(f) || ((config.roots ?? ['src']).some((r) => f.startsWith(r + '/')) && !matchesAny(f, config.skipFiles ?? []) && !isTest(f) && !/(^|\/)tests?\//.test(f) && !/[._-](test|spec)s?\.[^./]+$/.test(f) && !/\.(md|txt|lock|png|jpe?g|gif|webp|ico|woff2?|ttf|bin)$/i.test(f) && !GENERATED.test(f));
let imports = graph.imports;
if (built) {
  base = git('merge-base', MAIN, 'HEAD');
  if (!base) { console.log('picture: no ' + MAIN + ' to compare with: run --built in the session folder'); process.exit(1); }
  const status = git('diff', '--name-status', '--no-renames', base).split('\n').filter(Boolean).map((l) => l.split('\t'));
  const added = new Set([...status.filter(([s]) => s === 'A').map(([, f]) => f), ...git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean)]);
  const all = [...new Set([...status.filter(([s]) => s !== 'D').map(([, f]) => f), ...added])];
  const touched = all.filter(inApp);
  // what the plan named; a bare file name ("walk.rs") names the one changed file of that name
  for (const f of specFiles(spec ?? '').flatMap(full)) planNamed.add(f);
  const bare = (f) => f.slice(f.lastIndexOf('/') + 1), every = [...all, ...status.filter(([s]) => s === 'D').map(([, f]) => f)];
  for (const n of [...planNamed]) if (!n.includes('/')) { const hit = every.filter((f) => bare(f) === n); if (hit.length === 1) planNamed.add(hit[0]); }
  ownTouched = every.filter(ownFile);
  others = all.filter((f) => !inApp(f));
  isNew = (f) => added.has(f);
  // a file the change deletes counts as changed: a clean-up still changes its part
  const deleted = status.filter(([s]) => s === 'D').map(([, f]) => f);
  gone = deleted.filter(inApp);
  others.push(...deleted.filter((f) => !inApp(f)));
  wasDeleted = new Set(deleted);
  // what the plan named, to draw beside what was built
  planned = [...planNamed].filter(inApp);
  fresh = touched.filter((f) => added.has(f));
  changed = touched.filter((f) => !added.has(f));
  // the imports as they were: the changed files as on main, the new files left out; what the change adds is the difference
  const was = buildGraph(new Map(changed.filter(isCode).map((f) => [f, git('show', base + ':' + f)])), [...graph.known], { aliases, keepBraces });
  imports = new Map([...graph.imports].filter(([f]) => !added.has(f)).map(([f, tos]) => [f, changed.includes(f) ? was.imports.get(f) ?? [] : tos]));
  for (const f of touched) for (const to of graph.imports.get(f) ?? []) if (!(imports.get(f) ?? []).includes(to)) links.push({ from: f, to });
  const baseline = (() => { try { return JSON.parse(read(config.baseline ?? 'workflow/tools/baseline.json') ?? '{}').boundaries ?? []; } catch { return []; } })();
  wrong = findViolations(graph, [...(config.boundaries ?? []), ...doorRules(config.seams, { tests: config.tests })]).filter((v) => touched.includes(v.file) && !baseline.includes(v.key) && codeFiles.includes(v.target));
} else {
  const named = args.includes('--files') ? (args[args.indexOf('--files') + 1] ?? '').split(',').map((f) => f.trim()).filter(Boolean) : specFiles(spec ?? '');
  if (!named.length) { console.log('picture: no files to draw: the spec ' + topic + ' names none under "Files that change" (or give --files a,b)'); process.exit(1); }
  const paths = named.flatMap(full);
  const code = paths.filter(inApp);
  others = paths.filter((f) => !code.includes(f));
  changed = code.filter((f) => existsSync(f));
  fresh = code.filter((f) => !existsSync(f));
}

// the kind of thing it builds on, from the spec's Extends line and the seams in the config
const ext = extendsOf(extendsLineOf(spec ?? ''));
const seamCfg = ext && (config.seams ?? []).find((s) => s.name === ext.seam);
const seam = ext ? { name: ext.seam, kinds: seamCfg?.values ?? [], kind: ext.kind, fresh: ext.fresh, part: seamCfg?.interface ? partOf(seamCfg.interface) : undefined, home: seamCfg?.interface } : null;

// the flow the change lands in: the one the spec's Flow: line names, else the one whose steps live in most of the touched
// files; its steps are drawn with the changed ones marked
const flowLineText = (/^Flow:\s*(.+)$/im.exec(spec ?? '')?.[1] ?? '').toLowerCase();
const score = (p) => [...changed, ...fresh].filter((f) => (!p.part || partOf(f) === p.part) && stepOf(p.jobs, f, fresh.includes(f)) >= 0).length;
// a name counts as a whole word: "climb" is not named by "hill-climb"; of several named, the longest
const says = (name) => !!name && new RegExp('(^|[^\\w-])' + name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\w-])').test(flowLineText);
const scored = pages.map((p) => ({ p, n: score(p), named: [p.slug, p.slug.replace(/-/g, ' '), p.title].filter(says).sort((a, b) => b.length - a.length)[0]?.length ?? 0 })).filter((s) => s.n);
const flow = ([...scored].filter((s) => s.named).sort((a, b) => b.named - a.named)[0] ?? scored.sort((a, b) => b.n - a.n)[0])?.p ?? null;

// the touched files that are costly to change: changed often lately, or near their size limit
const counts = new Map();
if (changed.length) for (const f of git('log', '--since=90.days', '--format=', '--name-only', '--', ...changed).split('\n').filter(Boolean)) counts.set(f, (counts.get(f) ?? 0) + 1);
const max = config.size?.maxLines;
const hot = changed.map((f) => {
  const lines = (read(f) ?? '').split('\n').length;
  const limit = max && matchesAny(f, config.size?.include ?? []) ? max : 0;
  return { file: f, changes: counts.get(f) ?? 0, lines, max: limit };
}).filter((h) => h.changes >= 6 || (h.max && h.lines >= h.max * 0.8)).map((h) => ({ ...h, changes: h.changes >= 6 ? h.changes : 0, lines: h.max && h.lines >= h.max * 0.8 ? h.lines : 0 }));

// a broken rule says why it is there (its "why" in the config), and the parts go by the project's own names ("parts")
const whyOf = new Map((config.boundaries ?? []).map((b) => [b.name, b.why]));
const pic = changePicture({ files: codeFiles, imports, changed, fresh, links, wrong: wrong.map((v) => ({ ...v, why: whyOf.get(v.rule) })), seam, hot, names: partNames, others, gone, flow, planned });
const missed = built && planNamed.size ? ownTouched.filter((f) => !inApp(f) && !planNamed.has(f)) : [];
if (missed.length) {
  if (pic.verdict?.word === 'Fits') pic.verdict = { word: 'Watch', text: 'It changed files the plan did not name (' + [...new Set(missed.map((f) => partName(partOf(f), partNames)))].join(', ') + ')' };
  pic.facts = pic.facts.filter((f) => !f.startsWith('Built as planned')).concat('**Not in the plan:** ' + missed.slice(0, 5).map((f) => ownNames.get(f) || f.slice(f.lastIndexOf('/') + 1)).join(', ') + (missed.length > 5 ? ' and ' + (missed.length - 5) + ' more' : '') + '.');
}
const pageFiles = [...changed.map((path) => ({ path })), ...fresh.map((path) => ({ path, fresh: true })), ...gone.map((path) => ({ path, gone: true })), ...others.map((path) => (wasDeleted.has(path) ? { path, gone: true } : { path, fresh: isNew(path) }))];
// the picture in one line first, then its figure: the plan and the hand-over show both in the chat as they are
if (pic.verdict) console.log('verdict: ' + pic.verdict.word + ': ' + pic.verdict.text);
if (pic.line) console.log('line: ' + pic.line);
const data = built ? changeData() : pic.mermaid ? planData() : null;
// a bug or a small card with nothing to look at: the hand-over draws no figure, its message says the change in a sentence
const quiet = built && args.includes('--handover') && cardSmall && pageLooks === 0 && pic.verdict?.word !== 'Watch';
if (!data) console.log('figure: none, ' + (built ? 'nothing changed against ' + MAIN + ' yet' : 'no part of the app changes'));
else if (args.includes('--json')) console.log('data: ' + JSON.stringify(data));
else if (quiet) console.log('figure: none, a small change with nothing to look at');
else if (!args.includes('--words') && toWindow('change', built ? builtShown(data) : data, topic)) console.log(IN_WINDOW);
else showFigure(!built ? planText(data) : args.includes('--words') ? stepsText(data) : changeText(data));
for (const f of pic.facts) console.log('  ' + f);

/** The plan's figure (lib/changetext.mjs planText): each file by the words the spec gives it (or its opening comment, or its
 * name) under its part, the way a request goes, and what to look at. */
// the picture's line ("Screens → [The app's rules: own router] → Saved data") as stops: a part in brackets is one the change
// touches, its steps after the colon
function lineStops(line) {
  return String(line ?? '').split(' → ').filter(Boolean).map((s) => { const m = /^\[(.+?)(?::\s*(.+))?\]$/.exec(s); const sub = m?.[2]?.split(/\s+/); return m ? { title: m[1], sub: sub ? sub.join(' ') : '', st: 'changed' } : { title: s, sub: '', st: 'same' }; });
}

function planData() {
  const cap1 = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const st = (f) => (f.gone ? 'removed' : f.fresh ? 'new' : 'changed');
  // the spec's own words for a file: "- \`src/a.ts\`: what it does" (its first eight words)
  // the spec's own words for a file, from its line under "Files that change" ("- \x60src/a.ts\x60: what it does"), its first eight
  // words; a line naming two files says neither alone
  // (the same section the files are read from, lib/claims.mjs; a note with no headings is its own section)
  const section = specSection(spec, 'Files that change', Infinity) || (/^##\s/m.test(spec ?? '') ? '' : spec ?? '');
  const specWords = (f) => {
    // a line names it by its path, or any end of it (\x60core/total.ts\x60, \x60total.ts\x60)
    const names = (x) => (x.match(/\x60([^\x60]+)\x60/g) ?? []).some((t) => { t = t.slice(1, -1); return f === t || f.endsWith('/' + t); });
    const l = section.split(/\r?\n/).find((x) => /^\s*[-*]\s/.test(x) && names(x));
    if (!l || (l.match(/\x60[^\x60]+\x60/g) ?? []).length > 1) return null;
    const w = /\x60[^\x60]+\x60\s*[:—–-]\s*(.+)$/.exec(l)?.[1]?.trim();
    // eight words at most, or its first part up to a comma or a dash when that fits; longer is not cut but left for the next words
    const first = w?.split(/\s*(?:[,;(]|\s[—–-]\s)/)[0];
    return w && !/^(changes?|changed|new|edited|deleted|removed|updated|added)\.?$/i.test(w) ? [w, first].find((x) => x && x.split(/\s+/).length <= 8) ?? null : null;
  };
  const opening = (f) => { const t = read(f); return t ? openingWords(t.split('\n').map((l) => ['+', l])) : null; };
  const titleOf = (f) => ownNames.get(f) || specWords(f) || opening(f) || f.slice(f.lastIndexOf('/') + 1);
  const files = pageFiles.map((f) => ({ path: f.path, title: titleOf(f.path), st: st(f), app: ownFile(f.path) }));
  const touched = [...new Set(files.filter((f) => f.app).map((f) => partOf(f.path)))];
  const parts = touched.map((p) => ({ name: partName(p, partNames), files: files.filter((f) => f.app && partOf(f.path) === p).map((f) => ({ title: cap1(f.title), st: f.st })) }));
  const untouched = [...new Set(codeFiles.map(partOf))].filter((p) => !touched.includes(p)).map((p) => partName(p, partNames));
  // the way a request goes, from the picture's line: a part in brackets is one it changes, its steps after the colon
  const line = lineStops(pic.line);
  // what to look at: a broken rule, a file that is costly to change, two parts that need each other
  const looks = [
    ...wrong.map((v) => ({ pill: 'Breaks a rule', text: cap1(whyOf.get(v.rule) || 'a link from ' + partName(partOf(v.file), partNames) + ' to ' + partName(partOf(v.target), partNames)) })),
    ...hot.map((x) => ({ pill: x.changes ? 'Often changed' : 'Near its size limit', text: cap1(titleOf(x.file)) + (x.changes ? ' changes a lot (' + x.changes + ' times in 3 months): check it still does one job' : ' is near its size limit (' + x.lines + ' lines of ' + x.max + '): check whether it should be split') })),
    ...pic.facts.filter((f) => / need each other/.test(f)).map((f) => ({ pill: 'Tied together', text: f.replace(/\*\*/g, '').replace(/\s*\(.*$/, '').replace(/\.$/, '') })),
    // a new kind of thing, a new part, the last code of one gone: said once each
    ...pic.facts.filter((f) => /^(It adds |It starts something|It changes what all|A new part|It removes the last code)/.test(f)).map((f) => ({ pill: 'Also', text: f.replace(/\*\*/g, '').replace(/\.$/, '') })),
  ];
  return { topic, headline: briefOf(null, spec).headline, verdict: pic.verdict, line, parts, untouched, looks };
}
/** The change's data, from the real diff against main (lib/changetext.mjs); null when nothing changed. */
function changeData() {
  const raw = (...a) => { try { return execFileSync('git', ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 << 20 }); } catch { return ''; } };
  // counted as the finish counts them (lib/shipped.mjs): a binary or a generated file is left out, a new file is all added lines
  const rows = git('diff', '--numstat', '--no-renames', base).split('\n').filter(Boolean).map((l) => l.split('\t'));
  // a file each: a repository git does not know comes as its folder, which is no file to show
  const loose = git('ls-files', '--others', '--exclude-standard').split('\n').filter((f) => f && !f.endsWith('/') && existsSync(f) && statSync(f).isFile());
  for (const f of loose) { const t = read(f); rows.push(t == null || t.slice(0, 8000).includes('\0') ? ['-', '-', f] : [String((t.match(/\n/g)?.length ?? 0) + (t && !t.endsWith('\n') ? 1 : 0)), '0', f]); }
  const kept = rows.filter(([a, , f]) => a !== '-' && !GENERATED.test(f));
  if (!kept.length) return null;
  const paths = kept.map((r) => r[2]), inChange = new Set(paths);
  const lines = {};
  const known = paths.filter((f) => !loose.includes(f));
  for (let i = 0; i < known.length; i += 40) Object.assign(lines, parsePatch(raw('diff', '-U100000', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', base, '--', ...known.slice(i, i + 40)), known.slice(i, i + 40)));
  for (const f of loose) if (inChange.has(f)) { const t = (read(f) ?? '').replace(/\r\n/g, '\n'); lines[f] = (t.endsWith('\n') ? t.slice(0, -1) : t).split('\n').map((l) => ['+', l]); }
  // what the plan named, as written: a file of the app it did not name needs a look
  const named = planNamed;
  const nodes = kept.map(([a, d, f], i) => ({ id: 'n' + i, path: f, part: partOf(f), kind: isNew(f) ? 'added' : wasDeleted.has(f) ? 'removed' : 'changed', added: Number(a), removed: Number(d), app: ownFile(f), unplanned: named.size > 0 && ownFile(f) && !named.has(f), lines: lines[f] ?? null }));
  const idOf = new Map(nodes.map((n) => [n.path, n.id]));
  const add = (f, kind = 'affected') => { if (!idOf.has(f)) { const n = { id: 'n' + nodes.length, path: f, part: partOf(f), kind, added: 0, removed: 0, lines: null }; nodes.push(n); idOf.set(f, n.id); } return idOf.get(f); };
  // the files that use a changed one, most-linked first, at most 40
  const users = [...graph.imports].filter(([f]) => !inChange.has(f)).map(([f, tos]) => [f, tos.filter((t) => inChange.has(t)).length]).filter(([, n]) => n).sort((x, y) => y[1] - x[1]);
  for (const [f] of users.slice(0, 40)) add(f);
  const bad = new Map(wrong.map((v) => [v.file + '\t' + v.target, { rule: v.rule, why: whyOf.get(v.rule) ?? '' }]));
  for (const v of wrong) { add(v.file); add(v.target); }
  const links = [];
  for (const n of [...nodes]) for (const t of graph.imports.get(n.path) ?? []) if (idOf.has(t)) links.push({ from: n.id, to: idOf.get(t), bad: bad.get(n.path + '\t' + t) ?? null });
  // the parts left to right as they need each other: a part before the ones it uses
  const parts = [...new Set(nodes.map((n) => n.part))], layer = new Map(parts.map((p) => [p, 0]));
  const partById = new Map(nodes.map((n) => [n.id, n.part]));
  for (let k = 0; k < parts.length; k++) for (const l of links) { const a = partById.get(l.from), b = partById.get(l.to); if (a !== b) layer.set(b, Math.max(layer.get(b), Math.min(parts.length, layer.get(a) + 1))); }
  // the app's own parts first, then the rest (docs, tests, scripts)
  const own = new Set(nodes.filter((n) => inApp(n.path)).map((n) => n.part));
  parts.sort((x, y) => Number(own.has(y)) - Number(own.has(x)) || layer.get(x) - layer.get(y) || x.localeCompare(y));
  // the review's list (/review step 3): not a .md file, so the gate still finds the one spec in the folder
  const review = read(join(root, specDir, topic + '.review.txt')) ?? read(join(main, specDir, topic + '.review.txt'));
  const findings = findingsOf(review, nodes.map((n) => n.path)).map((f) => ({ n: f.n, text: f.text, id: f.path ? idOf.get(f.path) : null, line: f.line }));
  // the top as the builder wrote it for the owner (lib/changetext.mjs briefOf): said when missing or full of code names
  const briefFile = [join(root, specDir, topic + '.brief.txt'), join(main, specDir, topic + '.brief.txt')].find(existsSync);
  const brief = briefOf(briefFile ? read(briefFile) : null, spec);
  // no Headline: of the builder's: the title of the card the session was started with (session.mjs keeps it as branch.<topic>.card),
  // before the plan's End state; the board unreachable or no card: as before
  // and the card's labels: a bug or a small card with nothing to look at gets no figure at the hand-over (above)
  {
    // (a session of several cards (--card 12,14) is never small: one of them may be large)
    const cards = git('config', '--get', 'branch.' + topic + '.card').match(/\d+/g) ?? [], card = cards[0];
    // the board's repo as gh wants it, owner/repo (the config keeps them apart, as lib/access.mjs reads them)
    const repo = config.board?.owner && config.board?.repo && !String(config.board.repo).includes('/') ? config.board.owner + '/' + config.board.repo : config.board?.repo ?? config.repo;
    let got = null;
    try {
      if (card && config.board?.use === 'cairvio') got = readCard(config.board, ghRun, card);
      else if (card) { const r = ghRun(['issue', 'view', card, ...(repo ? ['--repo', repo] : []), '--json', 'title,labels'], undefined, { timeout: 10000 }); got = r.status === 0 ? JSON.parse(r.stdout) : null; }
    } catch {}
    const labels = (got?.labels ?? []).map((l) => String(l?.name ?? l).toLowerCase());
    cardSmall = cards.length === 1 && (labels.includes('bug') || labels.some((l) => /^effort:\s*small$/.test(l)));
    const t = brief.from !== 'brief' ? String(got?.title ?? '').trim() : '';
    if (t) { brief.headline = t; brief.from = 'card'; brief.names = [...new Set([...brief.names, ...(t.match(/\b[a-z]+[A-Z]\w*\b|\b[A-Za-z0-9]+_\w+\b/g) ?? [])])]; }
  }
  // written before the build last changed (a round of feedback may have made it untrue): the brief as first seen beside its
  // diff (<topic>.brief.seen), and the same brief now beside another diff; main coming in leaves the session's own diff as it is
  const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  if (briefFile && brief.wrote) {
    const seenFile = briefFile.replace(/\.txt$/, '.seen'), now = { brief: hash(read(briefFile)), diff: hash(JSON.stringify(paths.map((f) => [f, lines[f]]))) };
    let seen = null;
    try { seen = JSON.parse(read(seenFile) ?? 'null'); } catch {}
    brief.stale = seen?.brief === now.brief && seen.diff !== now.diff;
    if (seen?.brief !== now.brief) writeFileSync(seenFile, JSON.stringify(now));
  }
  if (brief.stale) console.log(inMode`brief: written before the last change to the build: still true? (workflow/specs/` + topic + '.brief.txt)');
  if (!brief.wrote) console.log('brief: none written: the figure starts from ' + (brief.from === 'card' ? "the card's title" : brief.from ? "the plan's end state" : 'the topic') + inMode` (workflow/specs/` + topic + '.brief.txt, tools README)');
  if (brief.names.length) console.log('brief: names from the code in its lines: ' + brief.names.join(', '));
  for (const x of brief.named.filter((y) => y.t && !ownNames.has(y.code))) console.log('brief: Name: ' + x.code + ': names go in ' + NAMES_FILE + ' now, as "' + x.code + '": "' + x.t + '"');
  for (const l of brief.long) console.log('brief: too long, shorten it and hand over again: ' + l);
  // each changed file as a step: read aloud against before, where its code went, what leans on it; the way a request goes
  // (Rust's functions are listed, not read aloud: lib/rustreader.mjs)
  const reading = nodes.filter((n) => n.kind !== 'affected' && n.app && (readable(n.path) || isRust(n.path)));
  if (reading.some((n) => readable(n.path)) && !parser) console.log('steps: not read aloud: the project has no code reader (npm i -D @babel/parser)');
  const words = parser && reading.some((n) => readable(n.path)) ? projectWords(codeFiles.filter(readable).map((f) => [f, read(f) ?? '']), codeFiles.filter((f) => /\.d\.(m|c)?ts$/.test(f)).map((f) => [f, read(f) ?? ''])) : null;
  const per = words || reading.some((n) => isRust(n.path)) ? changeSteps(parser, reading.filter((n) => isRust(n.path) || words).map((n) => ({ path: n.path, was: n.kind === 'added' ? null : raw('show', base + ':' + n.path), now: n.kind === 'removed' ? null : read(n.path) })), words ?? {}) : {};
  const titles = new Map();
  // the steps the agent wrote (lib/briefsteps.mjs): each on one changed file, its title used wherever the file is named
  if (brief.sections.late) console.log('brief: ' + brief.sections.late + ' Headline:/Card:/Name: lines come after the sections and are not read: put them first');
  const ownPaths = nodes.filter((x) => x.kind !== 'affected' && x.app).map((x) => x.path), written = new Map();
  // a Step may name several files doing one job: said once, under the first file
  const sameAs = new Map();
  for (const w of brief.sections.steps) {
    const named = w.file.split(/\s*,\s*/).filter(Boolean).map((name) => { const f = fileNamed(name, ownPaths); if (!f) console.log('brief: Step: ' + name + ' names no one changed file'); return f; }).filter(Boolean);
    // a file the reader reads with changed steps of its own keeps its own Step: the shared one's numbers are the first file's
    const fs = [...new Set(named)].filter((f, i) => { if (i === 0 || !(per[f]?.fns ?? []).some((x) => x.st !== 'moved')) return true; console.log('brief: Step: ' + w.file + ': ' + f + ' has changed steps of its own (functions the code reads): give it its own Step'); return false; });
    if (!fs.length) continue;
    for (const f of fs) {
      if (written.has(f) || sameAs.has(f)) console.log('brief: Step: ' + f + ' is in an earlier Step too: only this one is shown');
      if (f === fs[0]) { written.set(f, w); sameAs.delete(f); } else { sameAs.set(f, fs[0]); written.delete(f); }
      if (w.title) { titles.set(f, w.title); if (!ownNames.has(f)) console.log('brief: Title: ' + w.title + ': names go in ' + NAMES_FILE + ' now, as "' + f + '": "<at most four words>"'); }
    }
  }
  // every changed file of the app is said in words (--words): one with none is said, so the builder writes it
  const unwritten = ownPaths.filter((f) => !written.has(f) && !sameAs.has(f));
  if (brief.wrote && unwritten.length) console.log('brief: no Step: for ' + unwritten.join(', ') + ' (nothing says in words what changed in it)');
  // a file by its name in the names file; else its opening words when they make a name (four words at most); else the part's
  // name and a number ("Screens, file 3"), plain about the gap rather than a long sentence
  const nth = new Map(), unnamed = new Set();
  const titleOf = (f) => {
    if (ownNames.has(f)) return ownNames.get(f);
    if (!titles.has(f)) titles.set(f, asName(openingWords((read(f) ?? raw('show', base + ':' + f)).split('\n').slice(0, 60).map((l) => ['+', l]))) || (() => { const p = partName(partOf(f), partNames); nth.set(p, (nth.get(p) ?? 0) + 1); unnamed.add(f); return p + ', file ' + nth.get(p); })());
    return titles.get(f);
  };
  const screen = (f) => partName(partOf(f), partNames) === 'Screens' || /^(web|ui|client|frontend|pages|components|screens|views)$/.test(partOf(f).split('/').pop());
  // a link to a step only for a file this change changed: a file only linked to it has no step
  const stepIds = new Set(nodes.filter((x) => x.kind !== 'affected' && x.app).map((x) => x.id));
  const up = importersOf(graph.imports), named2 = (f) => ({ title: titleOf(f), id: stepIds.has(idOf.get(f)) ? idOf.get(f) : null });
  const steps = {};
  for (const n of nodes.filter((x) => x.kind !== 'affected' && x.app)) {
    const lean = graph.imports.has(n.path) || up.has(n.path) ? leaning(n.path, graph.imports, up, screen) : { seen: [], askedBy: [], asks: [] };
    steps[n.id] = { title: titleOf(n.path), ...(per[n.path] ?? {}), lean: { seen: lean.seen.map(named2), askedBy: lean.askedBy.map(named2), asks: lean.asks.map(named2) } };
    for (const m of steps[n.id].moved ?? []) m.from = titleOf(m.from);
    for (const m of steps[n.id].movedOut ?? []) m.to = titleOf(m.to);
    for (const x of steps[n.id].fns ?? []) if (x.from) x.from = titleOf(x.from);
    if (sameAs.has(n.path)) steps[n.id].sameAs = idOf.get(sameAs.get(n.path));
    if (!written.has(n.path)) continue;
    steps[n.id].written = stepWords(written.get(n.path), per[n.path]);
    for (const p of steps[n.id].written.problems) console.log('brief: Step: ' + written.get(n.path).file + ': ' + p);
  }
  // what an unplanned file is for, in the brief's words: its Step's title (a Step over several files names their one job), else
  // the card that names it; the plan table groups the files by it
  const cardOf = (f) => brief.cards.find((c) => c.files.some((x) => fileNamed(x, ownPaths) === f))?.title;
  for (const n of nodes) if (n.app && n.unplanned && !ownNames.has(n.path)) { const t = written.get(sameAs.get(n.path) ?? n.path)?.title || cardOf(n.path); if (t) n.what = t; }
  // why a file the plan did not name is here: the builder's one line, beside it under Worth checking
  const notPlanned = nodes.filter((n) => n.app && n.unplanned && n.kind !== 'affected');
  // (a Why: that names no such file may name a figure, below)
  const whyUsed = new Set();
  for (const w of brief.whys) { const f = fileNamed(w.file, notPlanned.map((n) => n.path)); const n = notPlanned.find((x) => x.path === f); if (n) { n.why = w.t; whyUsed.add(w); } }
  if (brief.wrote) for (const n of notPlanned) if (!n.why) { const short = n.path.slice(n.path.lastIndexOf('/') + 1); console.log('brief: ' + n.path + ' was not planned: say why, Why: ' + (fileNamed(short, notPlanned.map((x) => x.path)) === n.path ? short : n.path) + ' | <one line>'); }
  // for the writer: each changed file's steps as the code reads them, numbered as a Step's rows name them
  if (args.includes('--steps')) for (const n of reading) {
    const o = per[n.path]?.order;
    if (isRust(n.path)) {
      // Rust: its functions that changed, by title; the Step's rows say them with new:/changed:/same: (not checked)
      const fs = (per[n.path]?.fns ?? []).filter((f) => f.st !== 'moved');
      console.log('steps: ' + n.path + ': not read aloud (Rust); write its Step with new:, changed: and same: rows' + (fs.length ? ', for: ' + fs.map((f) => f.title + ' ' + (f.st === 'movedChanged' ? 'moved and changed' : f.st)).join('; ') : ': no function in it changed'));
      continue;
    }
    console.log('steps: ' + n.path + (o ? ' (' + o.title + ')' : !parser ? ': not read (no code reader: npm i -D @babel/parser)' : per[n.path]?.unread ? ': the reader could not read it' : ': no function in its order changed'));
    o?.steps.forEach((s, i) => console.log('  ' + String(i + 1).padStart(2) + ' ' + (o.st === 'new' ? 'new' : s.st).padEnd(7) + ' ' + '  '.repeat(s.d) + s.t));
    const other = (per[n.path]?.fns ?? []).filter((f) => f.key !== o?.key && f.st !== 'moved');
    if (other.length) console.log('  outside the order (Outside: <name> | <words>): ' + other.map((f) => f.key + ' ' + f.st).join(', '));
  }
  // the values the change moved, read from the code: the figures; the builder may name one (Name:), never give its numbers
  const texts = nodes.filter((x) => x.app && x.kind !== 'affected' && isCode(x.path)).map((x) => ({ id: x.id, path: x.path, was: x.kind === 'added' ? null : raw('show', base + ':' + x.path), now: x.kind === 'removed' ? null : read(x.path) }));
  // a setting a range takes from another file: the file it imports it from (as it was, or as it is), else the one file
  // of the project that holds that name
  let every = null;
  const sideOf = (path, side) => { const t = texts.find((x) => x.path === path); return t ? t[side] : read(path); };
  const lookup = (n, f, side) => {
    const m = new RegExp('import\\s*(?:type\\s*)?\\{[^}]*\\b' + n + '\\b[^}]*\\}\\s*from\\s*[\'"](\\.[^\'"]+)[\'"]').exec(f[side] ?? '');
    if (m) { const at = join(dirname(f.path), m[1]).replace(/\\/g, '/'); const file = [at, ...['.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.js'].map((e) => at.replace(/\.js$/, '') + e)].find((x) => texts.some((t) => t.path === x) || (existsSync(x) && statSync(x).isFile())); return file ? settingsOf(sideOf(file, side) ?? '').get(n)?.value : undefined; }
    // a file of the change that holds the name, as it was or as it is; else the project's one file that holds it
    const inChange = texts.map((t) => settingsOf(t[side] ?? '').get(n)).filter(Boolean);
    if (inChange.length === 1) return inChange[0].value;
    if (!every) { every = new Map(); for (const p of codeFiles) for (const [k, v] of settingsOf(read(p) ?? '')) every.set(k, every.has(k) && every.get(k) !== v.value ? null : v.value); }
    return every.get(n) ?? undefined;
  };
  // where a function now does nothing, read aloud by the code reader (none without one, or for a file it does not read)
  const fnsOf = parser ? (path, t) => (t == null || !readable(path) ? null : readFunctions(parser, path, t, words ?? {}) ?? null) : null;
  const { figures, notes } = figuresOf({ texts, brief: { ...brief, named: [...brief.named, ...codeNames.map(([code, t]) => ({ code, t, kept: true }))] }, lookup, fnsOf });
  for (const n of notes) console.log(n);
  // each figure's title as one fixed sentence from the names (lib/figures.mjs figureSentence); what grows in a range by its name
  const namedNow = new Map([...brief.named.filter((x) => x.t).map((x) => [x.code, x.t]), ...codeNames]);
  const nameOf = (k) => namedNow.get(k) ?? null;
  for (const f of figures) {
    // what grows, by its name in that function first ("warmRadiusM.km": an argument's name is rarely one name project-wide)
    // (a range read from no named function goes by its cap setting)
    const key = f.kind === 'range' ? [f.fn, f.maxName, f.minName].find((k) => /^[A-Za-z_$]/.test(k ?? '')) ?? null : null;
    const input = f.kind === 'range' ? [key && key + '.' + f.input, f.input].find((k) => k && nameOf(k)) ?? (key ? key + '.' + f.input : f.input) : null;
    if (f.kind === 'range') f.rangeKey = key;
    if (f.kind === 'range') f.inputWords = nameOf(input) || 'Name needed';
    const n = nodes.find((x) => x.id === f.id);
    f.title = figureSentence({ ...f, input }, nameOf, n ? titleOf(n.path) : null);
  }
  // why a figure changed, under it: the builder's Why: line that names its function or value (Why: ownTakes | ...);
  // only the first six are drawn (lib/changetext.mjs), so a Why: for a later one is said
  const low = (s) => String(s ?? '').toLowerCase(), figWhy = (f) => brief.whys.find((x) => [f.name, f.key].some((k) => k && low(x.file) === low(k)));
  figures.forEach((f, i) => { const w = figWhy(f); if (!w) return; whyUsed.add(w); if (i < 6) f.why = w.t; else console.log('brief: Why: ' + w.file + ' names a figure past the first six, which is not drawn'); });
  for (const w of brief.whys) if (!whyUsed.has(w)) console.log('brief: Why: ' + w.file + ' names no figure, and no file the plan left out');
  if (brief.wrote && figures.length && !figures.some((f) => f.why) && !figures.slice(0, 6).some(figWhy)) console.log('brief: a figure can say why it changed: Why: ' + figures[0].name + ' | <one line>');
  // how big it really is: every file of the change by kind, the binary and generated ones too
  const size = sizeOf(rows.map(([a, d, f]) => ({ path: f, added: Number(a) || 0, removed: Number(d) || 0, binary: a === '-' })), { isApp: ownFile, isTest, isCode, isMade: (f) => GENERATED.test(f) });
  if (args.includes('--figures') && size) console.log('size (no Name: needed, its title is its count): ' + size.title + ' · ' + size.groups.map((g) => g.label + ' ' + g.files).join(', '));
  if (args.includes('--figures')) for (const f of figures) console.log('figures: ' + f.name + ' (' + nodes.find((x) => x.id === f.id).path + '): ' + (f.kind === 'takes' ? 'takes: ' + Object.entries(f.sides).map(([k, cs]) => k + ' ' + cs.map((c) => c.t + (c.st === 'same' ? '' : ' (' + c.st + ')')).join(', ')).join('; ') : f.kind === 'picks' ? 'picks ' + f.options.map((o) => o.v + (o.when ? ' when ' + o.when : ' otherwise') + (o.fresh ? ' (new)' : '')).join('; ') : f.kind === 'stops' ? 'does nothing when ' + f.stops.map((s) => s.t + (s.fresh ? ' (new)' : '')).join('; ') : f.kind === 'range' ? 'a range, ' + sayValue(f.min, f.unit) + ' up to ' + sayValue(f.max, f.unit) : (f.was === undefined ? 'new, ' : sayValue(f.was, f.unit) + ' → ') + sayValue(f.now, f.unit)) + ' · ' + f.title);
  // the way a request goes as the agent wrote it, each stop on a changed file marked from it; else read from the imports
  const path = brief.sections.path?.map((s) => { const f = fileNamed(s.file, ownPaths), n = f ? nodes.find((x) => x.path === f) : null; if (s.file && !f) console.log('brief: Path: ' + s.file + ' names no one changed file'); return { title: s.t, id: n?.id ?? null, changed: !!n, added: n?.kind === 'added', removed: n?.kind === 'removed' }; }) ?? null;
  const way = wayThrough(graph.imports, new Set(nodes.filter((x) => x.app && (x.kind === 'changed' || x.kind === 'added') && graph.imports.has(x.path)).map((x) => x.path)), screen);
  // the names the figure needs and the project has not given (lib/names.mjs): said, for the builder to add before handing over
  for (const p of nameProblems) console.log('names: ' + p);
  const need = new Map();
  const fileNeeds = (f) => { if (!ownNames.has(f) && (unnamed.has(f) || nameProblem(titleOf(f)))) need.set(f, titleOf(f)); };
  if (!path && way) for (const s of way) fileNeeds(s.path);
  for (const n of notPlanned) if (!n.what) fileNeeds(n.path);
  for (const p of new Set(codeFiles.map(partOf))) if (!ownNames.has(p) && !ownNames.has(p + '/') && partName(p, partNames) === p.split('/').pop()) need.set(p, partName(p, partNames));
  // every new file of the app gets its name in the change that makes it, so the list grows with the app (npm run names: the rest)
  for (const f of fresh) if (codeFiles.includes(f) && !ownNames.has(f)) need.set(f, titleOf(f));
  // and the folder inside a part that a new file sits in, so the names file reads like the folders
  for (const f of fresh) if (codeFiles.includes(f) && partOf(f) !== '.') for (let d = f.slice(0, f.lastIndexOf('/')); d.length > partOf(f).length; d = d.slice(0, d.lastIndexOf('/'))) if (!ownNames.has(d) && !ownNames.has(d + '/')) need.set(d, d.split('/').pop());
  for (const f of figures.slice(0, 6)) {
    const key = f.kind === 'range' ? f.rangeKey : f.name;
    if (f.kind !== 'size' && !(f.shape?.kind === 'wait') && key && !nameOf(key)) need.set(key, f.title);
    if (f.kind === 'range' && f.input && !(key && nameOf(key + '.' + f.input)) && !nameOf(f.input)) need.set(key ? key + '.' + f.input : f.input, f.title);
    // a wait is said by the name of the file it is in
    if (f.shape?.kind === 'wait') { const n = nodes.find((x) => x.id === f.id); if (n) fileNeeds(n.path); }
    // a code value in quotes in a pick or a case (lib/figures.mjs figureSentence says it by its name)
    const said = f.kind === 'picks' ? f.options.flatMap((o) => [o.v, o.when]) : f.kind === 'stops' ? f.stops.map((s) => s.t) : [];
    for (const t of said) {
      for (const w of String(t ?? '').match(/[\w$]+(?:\.[\w$]+)*/g) ?? []) if (CODE_VALUE.test(w) && !nameOf(w)) need.set(w, f.title);
      for (const m of String(t ?? '').matchAll(/"([^"]*)"/g)) if (m[1] && !nameOf(m[1])) need.set(m[1], f.title);
    }
  }
  for (const [k, now] of need) console.log('names: ' + k + ' needs a name (at most four words) in ' + NAMES_FILE + ': the figure says "' + now + '"');
  const data = { topic, verdict: pic.verdict, brief, figures, reader: !!parser, steps, path, // no way through the imports (code it cannot follow, as Rust): the parts' line the plan's picture draws
    way: way ? way.map((s) => ({ ...named2(s.path), changed: s.changed })) : lineStops(pic.line).map((s) => ({ title: s.title, id: null, changed: s.st === 'changed' })), appParts: new Set(codeFiles.map(partOf)).size, appPartNames: [...new Set(codeFiles.map(partOf))].map((p) => ({ part: p, name: partName(p, partNames) })), planned: named.size > 0, totals: { files: kept.length, added: kept.reduce((s, r) => s + Number(r[0]), 0), removed: kept.reduce((s, r) => s + Number(r[1]), 0) },
    size, skipped: rows.length - kept.length, parts: parts.map((p) => ({ part: p, name: partName(p, partNames) })), nodes, links, findings,
    // the project's names for the changed files and the folders they sit in, so a touched part opens by its folders
    names: Object.fromEntries(nodes.filter((n) => n.app).flatMap((n) => { const out = []; for (let k = n.path; k.includes('/'); k = k.slice(0, k.lastIndexOf('/'))) { const n = ownNames.get(k) ?? ownNames.get(k + '/'); if (n) out.push([k, n]); } return out; })) };
  pageLooks = looksOf({ ...data, findings: data.findings ?? [], links: data.links ?? [] }).length;
  return data;
}
