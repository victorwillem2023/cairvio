// The project's named flows, read cheaply (no file is opened): the `seams` in workflow/config/code.json (`anatomy.flows` before 4.30) and the app map's kinds
// (lib/anatomy.mjs namedFlows), each with its code files and its page (docs/anatomy/<flow>.md). npm run anatomy reads the code
// itself for its findings; npm run board -- --show only needs which flow a card lands in, so both get the flows from here.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { namedFlows, slug } from './anatomy.mjs';
import { matchesAny } from './glob.mjs';
import { seamFlows } from './seams.mjs';
import { codeTest } from './lang.mjs';
import { inMode, standalone } from './standalone.mjs';

/** Path to a map-module helper (lib/worksheet.mjs): from Cairvio's runtime in standalone when the map module is enabled, else in the repo. */
export const mapModuleLib = (root, file = 'worksheet.mjs') => (standalone
  ? (standalone.modules?.includes('map') ? join(standalone.runtimeRoot, 'modules/map/payload/workflow/tools/lib', file) : '')
  : join(root, 'workflow', 'tools', 'lib', file));

/** Advice when code named in docs/flow/map.js changed while the map did not (map module). */
export async function staleMapLines(root, changed) {
  const lib = mapModuleLib(root, 'worksheet.mjs');
  if (!lib || !existsSync(lib) || !existsSync(join(root, 'docs', 'flow', 'map.js'))) return [];
  try {
    const w = await import(pathToFileURL(lib).href);
    return w.staleMapAdvice(w.loadFlow(root), changed);
  } catch { return []; }
}

/** The code files npm run anatomy looks at: tracked or new, code, inside `size.include`, not the kit's own or skipped. */
export function codeFiles(root, config) {
  const isCode = codeTest(config);
  let listed = [];
  try { listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true }).split('\n'); } catch { /* no git: no files */ }
  return listed.filter((f) => f && isCode(f) && matchesAny(f, config.size?.include ?? ['**']) && !matchesAny(f, ['workflow/**', 'tools/**', ...(config.skipFiles ?? [])]) && existsSync(join(root, f)));
}

/** The app map's kinds and the files of each part (its src and every f: in its tree), when the map module is there. */
export async function mapKinds(root) {
  const lib = mapModuleLib(root, 'worksheet.mjs');
  if (!lib || !existsSync(lib) || !existsSync(join(root, 'docs', 'flow', 'map.js'))) return { kinds: {}, partFiles: {} };
  try {
    const flow = (await import(pathToFileURL(lib).href)).loadFlow(root);
    const partFiles = {};
    const walk = (nodes, out) => { for (const n of nodes ?? []) { if (n.f) out.push(...String(n.f).split(/[,\s]+/).filter(Boolean)); walk(n.yes, out); walk(n.no, out); for (const [, o] of n.opts ?? []) walk(o, out); } return out; };
    for (const part of flow.groups.flatMap((g) => g.stages ?? [g])) if (part.id) partFiles[part.id] = walk(part.tree, part.src ? [part.src] : []);
    return { kinds: flow.kinds, partFiles };
  } catch { return { kinds: {}, partFiles: {} }; }
}

/** The named flows with their files and page: [{ name, from, files: Set, page: path | null }]. `files`: codeFiles(), when read already. */
export async function flowsOf(root, config, files = codeFiles(root, config)) {
  const { kinds, partFiles } = await mapKinds(root);
  return namedFlows(files, { named: seamFlows(config.seams, config.anatomy?.flows), match: matchesAny, kinds, partFiles }).map((f) => {
    const page = join('docs', 'anatomy', `${slug(f.name)}.md`);
    return { ...f, page: existsSync(join(root, page)) ? page.replace(/\\/g, '/') : null };
  });
}

/**
 * The flow a card lands in, from the files it names or touches (and its area's usual files): the flow holding most of them,
 * two when they tie; [] when none holds one. `flows`: flowsOf().
 */
export function flowsFor(cardFiles, flows) {
  const hits = flows.map((f) => ({ f, n: cardFiles.filter((x) => f.files.has(x)).length })).filter((h) => h.n).sort((a, b) => b.n - a.n || a.f.files.size - b.f.files.size);
  return hits.filter((h) => h.n === hits[0]?.n).slice(0, 2).map((h) => h.f);
}

/** "flow: to-a-top (docs/anatomy/to-a-top.md)" or "flow: one-way, no page yet: ..." for a card, or null. */
export function flowLine(found) {
  if (!found.length) return null;
  const say = (f) => (f.page ? `${f.name} (${f.page})` : inMode`${f.name}, no page yet: the first card there writes it as the code is now (npm run anatomy -- --flow "${f.name}" --page)`);
  return `flow: ${found.map(say).join('; or ')}`;
}
