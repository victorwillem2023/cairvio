// The free tools that come with Cairvio as plugins, ready to add (templates/plugins). They are plugins like any other: adding one
// copies it, and it works only after the owner's yes. What is said about one stands in its plugin.json, under extensions.
// This only looks whether the programs a tool needs are on this computer. It never starts or fetches one.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, delimiter, dirname, join, normalize } from 'node:path';
import { OURS, printOf, reach, readPlugin } from './plugin-format.mjs';
import { runtimeRoot } from './project.mjs';

const FOLDER = join(runtimeRoot, 'templates', 'plugins');
/** The order in which they are shown. */
const NAMES = ['blender', 'godot', 'unity', 'unreal', 'love', 'scans', 'levels', 'music', 'flstudio', 'synkopa', 'reaper', 'fmod', 'wwise', 'story', 'characters', 'balance', 'shorts', 'steam', 'jira', 'linear'];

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
export const isHere = (need, env = process.env) => (need.programs ?? []).some(p => onPath(p, env)) || (need.places ?? []).some(p => { const at = placed(p, env); return at !== null && there(at); });

/** The folder of a free tool. */
export function freeFolder(name) {
  if (!NAMES.includes(name)) throw Error(`There is no free tool "${name}". There are ${NAMES.join(', ')}.`);
  return join(FOLDER, name);
}

/**
 * Every free tool, with what it needs. `added`: "yes", "older" (another version of it is here), "other" (a plugin of the person has
 * that name), or "no". `print` and `reach`: exactly what comes with this Cairvio and what it can do, also before it is added. `copyOf`: where Cairvio keeps the plugin of a name; `oursOf`: whether that one was added from here.
 */
export function freeTools({ copyOf, oursOf }, env = process.env) {
  return NAMES.map(name => {
    const m = JSON.parse(readFileSync(join(FOLDER, name, 'plugin.json'), 'utf8')), { title, use, by, web, untried, first, also, needs } = m.extensions[OURS];
    const copy = copyOf(name), p = readPlugin(join(FOLDER, name));
    let added = 'no';
    if (existsSync(copy)) {
      let same = false;
      try { same = printOf(copy) === p.print; } catch { /* then it is another one */ }
      added = same ? 'yes' : oursOf(name) ? 'older' : 'other';
    }
    return { name, title, use, does: m.description, by, ...(web ? { web } : {}), ...(untried ? { untried } : {}), ...(first ? { first } : {}), ...(also ? { also } : {}), needs: needs.map(n => ({ name: n.name, ...(n.least ? { least: n.least } : {}), web: n.web, ...(n.winget ? { winget: n.winget } : {}), here: isHere(n, env) })), added, print: p.print, reach: reach(p), when: p.when };
  });
}

export function sayFree(tools) {
  return tools.map(t => [
    `${t.name}: ${t.use}${{ yes: ' (added)', older: ' (added, but not the same as the one in this Cairvio)', other: ' (you have another plugin with this name)', no: '' }[t.added]}`,
    `  ${t.does}`, `  ${t.by}${t.web ? `, ${t.web}` : ''}`,
    ...(t.untried ? [`  Not tried: ${t.untried}`] : []),
    ...t.needs.map(n => `  Needs ${n.name}${n.least ? ` ${n.least} or newer` : ''}: ${n.here ? `found on this computer${n.least ? ', its version was not looked at' : ''}` : `not found here, get it at ${n.web}`}`),
  ].join('\n')).join('\n\n');
}
