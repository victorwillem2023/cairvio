// `cairvio new <dir> --with <plugin>`: a new project from what a plugin brings. Its files come from outside Cairvio and its commands run
// at each check, so one of the person's own plugins starts nothing before their yes. The free ones that come with Cairvio are Cairvio's own.
import { isAgentEnvironment } from './config.mjs';
import { freeFolder } from './free-tools.mjs';
import { readPlugin } from './plugin-format.mjs';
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

/** What the plugins that are on here say a project can be made in. */
export const madeInOn = context => pluginsOn(context).map(p => p.start).filter(s => s?.code);
