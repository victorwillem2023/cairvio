// `cairvio new <dir> --with <plugin>`: a new project from what a plugin brings. Its files come from outside Cairvio and its commands run
// at each check, so one of the person's own plugins starts nothing before their yes. The free ones that come with Cairvio are Cairvio's own.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAgentEnvironment } from './config.mjs';
import { freeFolder, isHere } from './free-tools.mjs';
import { OURS, reach, readPlugin } from './plugin-format.mjs';
import { listFree, listPlugins, pluginsOn } from './plugins.mjs';
import { startFiles } from './plugin-start.mjs';

/** The plugin to start with, or why that can't be. `print`: what the owner was shown and said yes to just now. */
function chosen(name, context, print) {
  const own = listPlugins(context).find(p => p.name === name), free = listFree(context).some(t => t.name === name) ? freeFolder(name) : null;
  if (free) { const p = readPlugin(free); if (!own || own.print === p.print) return { ...p, dir: free }; }
  if (!own) throw Error(`There is no plugin "${name}" here. The ones a project can start with: ${startsHere(context).map(p => p.name).join(', ') || 'none'}.`);
  if (own.why) throw Error(`${name} cannot be used: ${own.why}`);
  const said = own.state === 'on' || own.elsewhere > 0, now = Boolean(print) && print.length >= 12 && own.print.startsWith(print) && !isAgentEnvironment();
  if (!said && !now) throw Error(`The owner has not said yes to the plugin ${name} as it is now. They look at it and switch it on: cairvio plugin look ${name}`);
  return own;
}

/** `{ start, files(name) }` for a new project made with this plugin. */
export function startWith(plugin, context, print) {
  const p = chosen(plugin, context, print);
  if (!p.start?.files.length) throw Error(`The plugin ${plugin} has no start for a new project.`);
  return { start: p.start, files: name => startFiles(p.dir, p.start, name) };
}

/** The plugins on this computer, and the free ones, that a new project can start with. */
export function startsHere(context) {
  const own = listPlugins(context).filter(p => p.start?.files.length && !p.why), free = listFree(context).filter(t => !own.some(p => p.name === t.name)).map(t => ({ ...readPlugin(freeFolder(t.name)), dir: freeFolder(t.name) })).filter(p => p.start?.files.length);
  return [...free, ...own];
}

/** The folder a new one keeps its own code in: where the file is that it is known by. Empty: the project itself. */
const folderOf = ({ in: known, language }) => (known?.[0]?.includes('/') ? known[0].slice(0, known[0].lastIndexOf('/')) : language ? 'src' : '');
/** The same for a person who picks one: what it is, what it can do on this computer, and whether its programs are here. `shown`: it plays in a page, so also in Cairvio. */
export const listStarts = context => startsHere(context).map(p => {
  const m = JSON.parse(readFileSync(join(p.dir, 'plugin.json'), 'utf8')), { use = '', by = '', web, needs = [] } = m.extensions?.[OURS] ?? {};
  let dev;
  try { dev = JSON.parse(readFileSync(join(p.dir, OURS, 'start/files/package.json'), 'utf8')).scripts?.dev; } catch { /* then it opens in a window of its own */ }
  return { name: p.name, title: p.start.title, kind: p.start.kind ?? 'app', folder: folderOf(p.start), shown: Boolean(dev), use: said(use, 80), does: p.description, by: said(by, 160), ...(/^https:\/\//.test(web ?? '') ? { web } : {}), words: p.when?.words ?? [], ours: startsFree(p.name, p.print, context), print: p.print, reach: reach(p),
    needs: (Array.isArray(needs) ? needs : []).filter(n => typeof n?.name === 'string' && /^https:\/\//.test(n.web ?? '')).map(n => ({ name: said(n.name, 40), ...(typeof n.least === 'string' ? { least: said(n.least, 20) } : {}), web: n.web, here: isHere(n) })) };
});
const said = (v, most) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most) : '');
const startsFree = (name, print, context) => listFree(context).some(t => t.name === name) && readPlugin(freeFolder(name)).print === print;

/** What the plugins that are on here say a project can be made in. */
export const madeInOn = context => pluginsOn(context).map(p => p.start).filter(s => s?.code);
