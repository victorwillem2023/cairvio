#!/usr/bin/env node
// The module map (/arch design; lib/modules.mjs): where a file sits and what it may use, a first map drawn from the code, and the
// proposals that change the map. The map lives in `modules` in workflow/config/rules.json, which agents cannot edit: a change is
// written as a proposal (docs/architecture/proposals/) and the owner approves or declines it in their own terminal.
//   npm run arch -- --where <file>             the file's module, tier, what it may use and who uses it
//   npm run arch -- --draft [--depth 2]       a first map from the code as it is, with the loops to cut (writes nothing)
//   npm run arch -- --notes                              each module folder's CLAUDE.md gets the map's part (what it may use, owns)
//   npm run arch -- --propose "<title>" [--from-draft]   a new proposal with the map to edit in it (the first map: --from-draft)
//   npm run arch -- --proposals               every proposal and its state
//   npm run arch -- --choices                the big choices the owner made (docs/ARCHITECTURE.md), and how to write one down
//   npm run arch -- --fit                     whether the app is outgrowing its map
//   npm run arch -- --approve <n>   |   --decline <n> "<why>"      the owner only, in their own terminal
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildGraph, projectAliases } from './lib/graph.mjs';
import { codeFiles } from './lib/flows.mjs';
import { configFrom, readConfig, updateConfig } from './lib/config.mjs';
import { cmd, standalone, inMode } from './lib/standalone.mjs';
import { execFileSync } from 'node:child_process';
import { changeBase } from './lib/branch.mjs';
import { globToRegExp } from './lib/glob.mjs';
import { draftMap, mapProblems, moduleOf, shapeLine, shapeProblems, staleNotes, whereLines, withModuleNote } from './lib/modules.mjs';
import { PROPOSALS_DIR, fitLines, listProposals, proposalText, setState } from './lib/proposals.mjs';
import { CHOICES_PAGE, choiceLines } from './lib/choices.mjs';
import { OK_FILE, acceptText, looserRules } from './lib/loosened.mjs';

const DIR = PROPOSALS_DIR;
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const value = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
const config = readConfig();
const map = config.modules ?? null;
const today = new Date().toISOString().slice(0, 10);
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
const isTest = (f) => (config.tests ? globToRegExp(config.tests).test(f) : false);
const graph = () => buildGraph(new Map(codeFiles('.', config).map((f) => [f, readFileSync(f, 'utf8')])), [], { aliases: projectAliases(config.apps, read) });
const proposals = () => listProposals({ existsSync, readdirSync, readFileSync }, DIR);
const ownerOnly = () => { if (!process.stdin.isTTY || process.env.CI) { console.log('Only the owner does this, typing in their own terminal (no pipe, no agent).'); process.exit(1); } };
const ask = async (q) => { const { createInterface } = await import('node:readline/promises'); const rl = createInterface({ input: process.stdin, output: process.stdout }); const a = (await rl.question(q)).trim().toLowerCase(); rl.close(); return a; };
// code under the project's roots that the gate does not read (size.include leaves it out): a language the map cannot hold yet
const SOURCE = /\.(?:ts|tsx|js|mjs|cjs|jsx|rs|py|go|kt|swift|java|cs)$/;
function unreadLines() {
  let listed = [];
  try { listed = execFileSync('git', ['ls-files'], { encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true }).split('\n'); } catch { return []; }
  const read = new Set(codeFiles('.', config));
  // a file at the top (vite.config.ts), a tool's config, a hidden or test folder is not app code; a folder counts from three files
  const candidates = listed.filter((f) => SOURCE.test(f) && f.includes('/') && !read.has(f) && !isTest(f) && !/\.config\.[^/]+$/.test(f) && !f.endsWith('.d.ts')
    && !/(^|\/)(\.[^/]+|node_modules|dist|build|target|workflow|tests?|e2e|scripts|tools|examples?|docs)\//.test(f));
  const perFolder = new Map();
  for (const f of candidates) { const d = f.slice(0, f.lastIndexOf('/')); perFolder.set(d, (perFolder.get(d) ?? 0) + 1); }
  const out = candidates.filter((f) => perFolder.get(f.slice(0, f.lastIndexOf('/'))) >= 3);
  if (!out.length) return [];
  const exts = [...new Set(out.map((f) => f.slice(f.lastIndexOf('.'))))];
  return [inMode`${out.length} code files the gate does not read (${exts.join(', ')}; ${out.slice(0, 3).join(', ')}${out.length > 3 ? ', ...' : ''}): the map cannot hold them. Add their folders to size.include (and their ending to code) in workflow/config/, on the owner's yes`];
}
// each module folder's CLAUDE.md: the map's part written in, the owner's rules beside it kept; a new module's folder is made
// with it, so its first file has a home and the rules before it is written
const writeNotes = (m) => staleNotes(m, read).map((x) => { mkdirSync(x.folder, { recursive: true }); writeFileSync(x.file, withModuleNote(read(x.file), x.module, m, x.folder)); return x.file; });
const find = (n) => proposals().find((p) => p.number === Number(n)) ?? (console.log(`no proposal ${n} in ${DIR}`), process.exit(1));

if (flag('--where')) {
  const file = String(value('--where') ?? '').replace(/\\/g, '/');
  if (!file) { console.log('--where needs a file'); process.exit(1); }
  if (!map?.list?.length) { console.log(inMode`no module map yet (modules in workflow/config/rules.json): /arch design draws the first one`); process.exit(0); }
  console.log(whereLines(file, map).join('\n'));
} else if (flag('--notes')) {
  if (!map?.list?.length) { console.log('no module map yet: /arch design draws the first one'); process.exit(0); }
  const done = writeNotes(map);
  console.log(done.length ? `wrote the map's part in ${done.length} CLAUDE.md: ${done.join(', ')}` : 'each module folder\'s CLAUDE.md holds the map as it is');
} else if (flag('--draft')) {
  for (const l of unreadLines()) console.log(l);
  const d = draftMap(graph(), { roots: config.roots?.length ? config.roots : ['src'], depth: Number(value('--depth') ?? 2), isTest });
  console.log(`${d.list.length} folders as modules, each using what it imports today; ${d.loops.length} loops to cut:`);
  for (const l of d.loops) console.log(`  ${l.length} modules: ${l.join(', ')}`);
  if (flag('--json')) console.log(JSON.stringify({ list: d.list }, null, 2));
  else console.log('the map itself: --draft --json; a proposal with it: --propose "the first map" --from-draft');
} else if (flag('--propose')) {
  const title = String(value('--propose') ?? '').trim();
  if (!title || title.startsWith('--')) { console.log('--propose needs a title: --propose "<what changes>"'); process.exit(1); }
  const start = flag('--from-draft') ? { list: draftMap(graph(), { roots: config.roots?.length ? config.roots : ['src'], depth: Number(value('--depth') ?? 2), isTest }).list, packages: [], wiring: [] } : map ?? { list: [], packages: [], wiring: [] };
  const n = Math.max(0, ...proposals().map((p) => p.number)) + 1;
  const path = `${DIR}/${String(n).padStart(3, '0')}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}.md`;
  mkdirSync(DIR, { recursive: true });
  writeFileSync(path, proposalText({ number: n, title, day: today, map: start }));
  console.log(`${path}: fill in each part and edit the map in it; then the card waits for the owner (${cmd(`arch --approve ${n}`)} or --decline ${n} "<why>")`);
} else if (flag('--proposals')) {
  const all = proposals();
  console.log(all.length ? all.map((p) => `${String(p.number).padStart(3, '0')} ${p.state.padEnd(9)} ${p.title}`).join('\n') : `no proposals yet (${DIR})`);
} else if (flag('--choices')) {
  console.log(choiceLines(read(CHOICES_PAGE)).join('\n'));
} else if (flag('--fit')) {
  const base = read(config.baseline);
  console.log(fitLines({ map, proposals: proposals(), baseline: base ? JSON.parse(base) : {}, today }).join('\n'));
} else if (flag('--approve')) {
  const p = find(value('--approve'));
  if (p.state !== 'waiting') { console.log(`proposal ${p.number} is ${p.state} already`); process.exit(1); }
  if (!p.map) { console.log(`${p.path} holds no map (a json block under "The new map"): nothing to approve`); process.exit(1); }
  const bad = mapProblems(p.map);
  if (bad.length) { console.log(`the map in ${p.path} has problems, so it cannot be approved:\n${bad.map((l) => `  ${l}`).join('\n')}`); process.exit(1); }
  ownerOnly();
  // what it loosens, against the map now and against where the branch started (the lines the gate's *loosened* step asks about)
  const gitOk = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); } catch { return null; } };
  const base = changeBase(gitOk) ?? (gitOk('rev-parse', '--verify', 'HEAD') ? 'HEAD' : null);
  let atBase = null;
  try { atBase = base ? configFrom((f) => gitOk('show', `${base}:${f}`)).modules ?? null : null; } catch { atBase = null; }
  const looser = [...new Set([...looserRules({ modules: map }, { modules: p.map }, ['modules']), ...(atBase ? looserRules({ modules: atBase }, { modules: p.map }, ['modules']) : [])])];
  // files that change module: a new or deeper module takes files from another, with its own uses (no rule line says so)
  const moved = codeFiles('.', config).filter((f) => moduleOf(f, map?.list ?? [])?.name !== moduleOf(f, p.map.list ?? [])?.name)
    .map((f) => `${f}: ${moduleOf(f, map?.list ?? [])?.name ?? 'no module'} -> ${moduleOf(f, p.map.list ?? [])?.name ?? 'no module'}`);
  console.log(`Proposal ${p.number}: ${p.title}`);
  if (looser.length) console.log(`It loosens the map:\n${looser.map((l) => `  ${l}`).join('\n')}`);
  if (moved.length) console.log(`Files that change module (${moved.length}):\n${moved.slice(0, 15).map((l) => `  ${l}`).join('\n')}${moved.length > 15 ? `\n  and ${moved.length - 15} more` : ''}`);
  if ((await ask('Approve it and write the map? Type yes: ')) !== 'yes') { console.log('not approved'); process.exit(1); }
  updateConfig('.', (c) => ({ ...c, modules: p.map }));
  const notes = writeNotes(p.map);
  if (notes.length) console.log(`the map's part written in ${notes.length} module folders' CLAUDE.md`);
  const okFile = standalone ? '.cairvio/loosened-ok.json' : OK_FILE;
  if (looser.length) {
    if (standalone) mkdirSync('.cairvio', { recursive: true });
    writeFileSync(okFile, acceptText(looser, read(okFile), today));
  }
  writeFileSync(p.path, setState(readFileSync(p.path, 'utf8'), `approved ${today}`));
  console.log(`approved: the map is in ${standalone ? '.cairvio/arch-modules.json' : 'workflow/config/rules.json'}${looser.length ? `, ${okFile} records what it loosens` : ''}. ${standalone ? 'Run cairvio gate to check against the updated map' : `Then npm run gate -- --update-baseline --allow-growth "proposal ${p.number}" takes the code's departures from it once`}`);
} else if (flag('--decline')) {
  const p = find(value('--decline'));
  const why = String(args[args.indexOf('--decline') + 2] ?? '').trim();
  if (!why || why.startsWith('--')) { console.log('--decline needs a reason: --decline <n> "<why>"'); process.exit(1); }
  ownerOnly();
  writeFileSync(p.path, setState(readFileSync(p.path, 'utf8'), `declined ${today}: ${why}`));
  console.log(`declined: ${p.path} keeps the case and your reason, so it is not argued again without something new`);
} else {
  if (!map?.list?.length) { console.log(`no module map yet: /arch design draws the first one with you (${cmd('arch --draft')} shows the code as it is)`); process.exit(0); }
  const bad = mapProblems(map);
  for (const l of unreadLines()) console.log(l);
  console.log(`${map.list.length} modules, ${(map.packages ?? []).length} packages, ${(map.wiring ?? []).length} wiring files${bad.length ? `; the map has problems:\n${bad.map((l) => `  ${l}`).join('\n')}` : ', no loops'}`);
  // the tiers, highest first, as the map reads top down: what plugs in where
  const tiers = [...new Set(map.list.map((m) => m.tier ?? 0))].sort((a, b) => b - a);
  for (const t of tiers) console.log(`  tier ${t}: ${map.list.filter((m) => (m.tier ?? 0) === t).map((m) => m.name).join(', ')}`);
  // where the folders differ from the map: each a refactor card (a module into its own folder, a file into its module's)
  const shape = shapeProblems(map, codeFiles('.', config), { isTest });
  if (shape.length) console.log(`the folders differ from the map in ${shape.length} places (the gate holds this count; each goes on a refactor card):\n${shape.slice(0, 20).map((k) => `  ${shapeLine(k, map)}`).join('\n')}${shape.length > 20 ? `\n  and ${shape.length - 20} more` : ''}`);
  else console.log('the folders follow the map: each module is one folder');
}
