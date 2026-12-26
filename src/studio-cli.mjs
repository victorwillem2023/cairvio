// `cairvio studio`: shows the rules of the studio (src/studio-rules.mjs), and changes them for everyone in it.
import { isAgentEnvironment } from './config.mjs';
import { choices, listPlugins } from './plugins.mjs';
import { followRules, setRules, studioRules } from './studio-rules.mjs';
import { studioOf } from './studio.mjs';

const USAGE = 'Usage: cairvio studio [--json] | studio offline on|off | studio plugins chosen|all | studio allow NAME | studio refuse NAME';

/** What changes for `offline on`, `plugins chosen` and so on. Choosing begins with what this computer uses already, so nothing stops unseen. */
function changeFor([what, value], context) {
  const can = () => choices(context);
  if (what === 'offline' && ['on', 'off'].includes(value)) return rules => ({ ...rules, offline: value === 'on' });
  if (what === 'plugins' && value === 'all') return rules => ({ ...rules, plugins: null });
  if (what === 'plugins' && value === 'chosen') {
    const used = new Set(listPlugins(context).filter(p => p.state === 'on' || p.elsewhere > 0).map(p => p.name));
    return rules => ({ ...rules, plugins: rules.plugins ?? Object.fromEntries(can().filter(c => used.has(c.name) && c.pick).map(c => [c.name, c.pick])) });
  }
  if (!['allow', 'refuse'].includes(what) || !value) throw Error(USAGE);
  return rules => {
    if (!rules.plugins) throw Error('Your studio allows all plugins now. First say that only chosen ones count: cairvio studio plugins chosen');
    if (what === 'refuse') { const { [value]: _gone, ...rest } = rules.plugins; return { ...rules, plugins: rest }; }
    const c = can().find(x => x.name === value && x.pick);
    if (!c) throw Error(`There is no plugin "${value}" on this computer. Add it here first, so you can see what it does.`);
    return { ...rules, plugins: { ...rules.plugins, [value]: c.pick } };
  };
}

function said({ folder, there, offline, only, plugins }) {
  if (!folder) return 'This computer has no folder of a studio yet. Set it with: cairvio parts studio FOLDER';
  const chosen = plugins.filter(p => p.chosen).map(p => p.name);
  return [`The rules of your studio, in ${folder}${there ? '' : ". It can't be reached now, so this is how they were the last time"}:`,
    `  claude.ai: ${offline ? 'nothing goes there' : 'you can put a page there'}`,
    `  plugins: ${!only ? 'all' : chosen.length ? `only ${chosen.join(', ')}` : 'none, until you allow one'}`].join('\n');
}

/** Everything about it at once, for the window too. */
function studioNow(context, there) {
  const folder = studioOf(context.home), rules = studioRules(context.home);
  return { folder, there, offline: rules.offline, only: rules.plugins !== null, plugins: choices(context) };
}

export async function runStudioCli(args, context) {
  const json = args.includes('--json'), rest = args.filter(a => a !== '--json');
  if (rest.length) {
    if (rest.length !== 2) throw Error(USAGE);
    if (isAgentEnvironment()) throw Error('The rules of a studio are for a person to change: in the app under Collection, All my apps, or in their own terminal.');
    setRules(context.home, changeFor(rest, context));
  }
  // the window looks in the folder itself, and never waits here for a drive that is away
  const now = studioNow(context, json || (await followRules(context.home)) !== false);
  console.log(json ? JSON.stringify(now, null, 2) : said(now));
}
