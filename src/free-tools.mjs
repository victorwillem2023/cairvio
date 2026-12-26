// The free tools that come with Cairvio as plugins, ready to add (templates/plugins). They are plugins like any other: adding one
// copies it, and it works only after the owner's yes. What is said about one stands in its plugin.json, under extensions.
// This only looks whether the programs a tool needs are on this computer. It never starts or fetches one.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, delimiter, dirname, join, normalize } from 'node:path';
import { OURS, printOf, reach, readPlugin } from './plugin-format.mjs';
import { runtimeRoot } from './project.mjs';

const FOLDER = join(runtimeRoot, 'templates', 'plugins');
/** Today's free tools come first in this order; any new folder follows by name. */
const ORDER = ['blender', 'godot', 'unity', 'unreal', 'love', 'scans', 'levels', 'music', 'flstudio', 'synkopa', 'reaper', 'fmod', 'wwise', 'story', 'characters', 'balance', 'shorts', 'steam', 'jira', 'linear'];

const rank = name => { const i = ORDER.indexOf(name); return i === -1 ? ORDER.length : i; };
const byOrder = (a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);

/** Subfolder names in a free-tools folder, in display order. Hidden folders and plain files are skipped. */
function subfolders(folder) {
  try {
    return readdirSync(folder, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name).sort(byOrder);
  } catch { return []; }
}

/** Reads one subfolder as a free tool, or null when it is missing Cairvio's part or broken. */
function readFree(folder, name) {
  const dir = join(folder, name);
  try {
    const p = readPlugin(dir);
    if (p.name !== name) return null;
    const m = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8').replace(/^\uFEFF/, ''));
    const own = m.extensions?.[OURS];
    if (!own || typeof own !== 'object' || Array.isArray(own)) return null;
    if (typeof own.title !== 'string' || !own.title.trim()) return null;
    return { name, m, own, p };
  } catch { return null; }
}

/** Every valid free tool found in a folder, in order. Broken folders are skipped. */
const foundIn = folder => subfolders(folder).map(name => readFree(folder, name)).filter(Boolean);

// a program from the Store or a package of Windows stands in WindowsApps as a link that Windows alone can follow
const isFile = f => { try { return statSync(f).isFile(); } catch { if (basename(dirname(f)) !== 'WindowsApps') return false; } try { return Boolean(lstatSync(f)); } catch { return false; } };
const onPath = (program, env) => (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).some(d => (process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : ['']).some(e => isFile(join(d, program + e))));
/** `%ProgramFiles%/Unity` with the folder of this computer in it. Null when it has none. */
function placed(place, env) {
  let known = true;
  const path = place.replace(/%([\w()]+)%/g, (_, k) => { const v = Object.entries(env).find(([n]) => n.toLowerCase() === k.toLowerCase())?.[1]; known &&= Boolean(v); return v ?? ''; });
  return known ? normalize(path) : null;
}
/** A folder counts when something is in it: Windows leaves empty ones behind. `UE_*` is any name that starts so. */
const there = path => { try {
  if (path.endsWith('*')) return readdirSync(dirname(path)).some(n => n.startsWith(basename(path).slice(0, -1)));
  return statSync(path).isDirectory() ? readdirSync(path).length > 0 : true;
} catch { return false; } };

/** Whether a program or folder that a tool needs is already on this computer. */
export const isHere = (need, env = process.env) => (Array.isArray(need?.programs) ? need.programs : []).some(p => typeof p === 'string' && onPath(p, env)) || (Array.isArray(need?.places) ? need.places : []).some(p => { if (typeof p !== 'string') return false; const at = placed(p, env); return at !== null && there(at); });

/** The folder of a free tool found in `folder` (by default `templates/plugins`). Refuses unknown names and paths. */
export function freeFolder(name, folder = FOLDER) {
  if (typeof name === 'string' && subfolders(folder).includes(name) && readFree(folder, name)) return join(folder, name);
  const names = foundIn(folder).map(f => f.name);
  throw Error(`There is no free tool "${name}". There are ${names.join(', ') || 'none'}.`);
}

/**
 * Every free tool, with what it needs. `added`: "yes", "older" (another version of it is here), "other" (a plugin of the person has
 * that name), or "no". `print` and `reach`: exactly what comes with this Cairvio and what it can do, also before it is added.
 * `copyOf`: where Cairvio keeps the plugin of a name; `oursOf`: whether that one was added from here; `folder`: where free tools live.
 */
export function freeTools({ copyOf, oursOf, folder = FOLDER }, env = process.env) {
  return foundIn(folder).map(({ name, m, own, p }) => {
    const { title, use = '', by = '', web, untried, first, also, needs = [] } = own;
    const copy = copyOf(name);
    let added = 'no';
    if (existsSync(copy)) {
      let same = false;
      try { same = printOf(copy) === p.print; } catch { /* then it is another one */ }
      added = same ? 'yes' : oursOf(name) ? 'older' : 'other';
    }
    const items = (Array.isArray(needs) ? needs : []).filter(n => n && typeof n === 'object');
    return {
      name, title, use, does: m.description ?? '', by,
      ...(web ? { web } : {}), ...(untried ? { untried } : {}), ...(first ? { first } : {}), ...(also ? { also } : {}),
      needs: items.map(n => ({ name: n.name, ...(n.least ? { least: n.least } : {}), web: n.web, ...(n.winget ? { winget: n.winget } : {}), here: isHere(n, env) })),
      added, print: p.print, reach: reach(p), when: p.when,
    };
  });
}

/** Plain-English lines describing a list of free tools and what each needs. */
export function sayFree(tools) {
  return tools.map(t => [
    `${t.name}: ${t.use}${{ yes: ' (added)', older: ' (added, but not the same as the one in this Cairvio)', other: ' (you have another plugin with this name)', no: '' }[t.added]}`,
    `  ${t.does}`, `  ${t.by}${t.web ? `, ${t.web}` : ''}`,
    ...(t.untried ? [`  Not tried: ${t.untried}`] : []),
    ...t.needs.map(n => `  Needs ${n.name}${n.least ? ` ${n.least} or newer` : ''}: ${n.here ? `found on this computer${n.least ? ', its version was not looked at' : ''}` : `not found here, get it at ${n.web}`}`),
  ].join('\n')).join('\n\n');
}
