import { ERRANDS, SKILLS } from './skills';

/** Every command of Cairvio in everyday words, so no command itself has to stand on the screen. The skills have theirs in skills.ts. */
const SKILL: Record<string, string> = {
  ...Object.fromEntries(SKILLS.map((s) => [s.name, s.about])),
  build: 'Build what you approved', ship: 'Put finished work on main', hooks: 'Approve the stop points',
};
export const COMMAND: Record<string, string> = {
  status: 'Where the project stands now', code: 'Where the code goes, and the cards', doctor: 'Is Cairvio set up right?', board: 'The cards, and what comes first', gate: 'Run the checks', work: 'Make a folder for a new session', ship: 'Can this session go to main?',
  session: 'The session folders', computer: 'Keep the hooks and skills once on this computer', 'stop-points': 'Asks for your yes', harness: 'The hooks in your agents', init: 'Start using Cairvio in a project', new: 'Start a new project', setup: 'Fetch a version of Cairvio',
  sync: 'Refresh Cairvio’s own files in the project', eject: 'Take Cairvio out of the project', restore: 'Bring back files from a backup', update: 'Move the project to another version of Cairvio', module: 'Switch extras on or off',
  skill: 'The skills and guides', config: 'Look at or change the settings', models: 'Which model does what', levels: 'Which checks stop you', phase: 'Prototype, pilot or production', 'build:loop': 'Build an approved card by itself',
  verify: 'Which proof a change needs', review: 'A review by fresh eyes', stage: 'What stage the project is in', pilot: 'Is the work getting better?', map: 'One line for every file', health: 'The numbers of the code', anatomy: 'How a part is built',
  arch: 'The map of your app, and proposals to change it', measure: 'Before and after a change', move: 'Move files and everything that points to them', protect: 'Guard the main branch', updates: 'Updates that wait', secops: 'The security scan',
  'setup-check': 'Can a new computer run it?', signoff: 'Sign a sensitive change yourself', access: 'Who can get in', changelog: 'What is new, for your users', retro: 'The numbers of the week', plugin: 'Your own skills and tools', load: 'Many visitors at once', speed: 'How fast it is on a slow phone',
  starts: 'Does the app open?', ahead: 'The final check, while you try it', 'infra-check': 'Are the servers set up safely?', 'infra-plan': 'Change a server, after you read the plan', drill: 'Put a backup back, to prove it works', 'launch-check': 'Is the landing page ready?', costs: 'What it costs to run',
  usage: 'Which parts of Cairvio you use', cost: 'AI use by model and day', shipped: 'What a card really takes', history: 'Plans and decisions you approved', coverage: 'How much the tests cover', library: 'Extra guides you can take in', licences: 'What you may use', assets: 'Models, pictures and sounds that are too big',
  picture: 'Draw what a change touches', names: 'Plain names for parts of the code', drift: 'Values outside your style', leaks: 'Look for passwords', perfbudget: 'How heavy the pages are', unused: 'Code nothing uses', surfaces: 'Where the app is used', release: 'Make a new version',
  schedule: 'Jobs that run by themselves', logs: 'What the server said', notes: 'Notes of the sessions', packages: 'Are the packages the same everywhere?', parts: 'Your parts, for every app', studio: 'The rules of your studio', turn: 'Whose turn it is on this computer', held: 'Who has which scene or picture', decided: 'What was decided, for the whole team', line: 'Repairs for the version that is out',
};

const capital = (s: string) => `${s.slice(0, 1).toUpperCase()}${s.slice(1)}`;
/** What a skill is called, also one the project or a plugin brought along: "city-maps:draw" becomes "Draw". */
export const skillName = (name: string) => (Object.hasOwn(SKILL, name) ? SKILL[name]! : capital((name.split(':').at(-1) || 'a skill').replace(/[-_]+/g, ' ')));

/** Cairvio's own files and settings, by what they are for. */
const FILES: [RegExp, string][] = [
  [/ with `cairvio [^`]*`/g, ''], [/\bto security\.egress in cairvio\.json/g, 'to the services my app may use'], [/\bin licences in cairvio\.json/g, 'in the list of what we may use'],
  [/\.cairvio\/loosened-ok\.json/g, 'my yes'], [/(?:\.cairvio\/[\w-]+|\bcairvio)\.json/g, 'my project’s settings'],
];
const calm = (text: string) => FILES.reduce((s, [what, instead]) => s.replace(what, instead), text);

/** A word that only steers the skill, and says nothing by itself. */
const STEERS = /^(?:design|look|catch-up|names|all|short|roadmap)$/i;
/** What a button sent to the agent, as the person reads it back. */
export function buttonSaid(text: string): string {
  const errand = ERRANDS.find((e) => e.text === text);
  if (errand) return errand.about;
  const m = /^\/([\w:-]+)(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!m) return calm(text);
  const [, name, all = ''] = m;
  const about = skillName(name!);
  if (!all.trim() || STEERS.test(all.trim())) return about;
  const card = /^#?(\d+)$/.exec(all.trim())?.[1];
  if (card) return name === 'work' ? `Work on card #${card}` : `${about.replace(/\?$/, '')}: card #${card}`;
  // the number is for the agent when a sentence of its own follows it
  const rest = calm(all.trim().replace(/^#?\d+ (?=\p{Lu})/u, ''));
  if (name === 'work' || name === 'docs' || /[.!?]\s/.test(rest)) return capital(rest);
  return `${about}${about.endsWith('?') ? '' : ':'} ${rest}`;
}

const SKILLED = Object.keys(SKILL).filter((n) => n !== 'hooks').join('|');
const KNOWN = Object.keys(COMMAND).sort((a, b) => b.length - a.length).join('|');
const TAIL = String.raw`(?: (?:-- )?--?[a-z][\w-]*(?: <[^>\n]*>|[ =]"[^"\n]*")?)*`;
/** `/work 12` between code marks, with everything in it. */
const IN_MARKS = new RegExp(String.raw`${'`'}/(${SKILLED})(?: ([^${'`'}\n]*))?${'`'}`, 'g');
/** The same in a sentence. A path like /docs/run or /work.ts is no command. */
const LOOSE = new RegExp(String.raw`(?<![\w/.:~\\-])/(${SKILLED})(?: (#?\d+))?(?![\w/\\-]|\.\w)`, 'g');
const TYPED = new RegExp(String.raw`${'`'}(?:cairvio|npm run|node workflow/(?:tools|scripts)/)\s*(${KNOWN})(?:\.mjs)?(?: ([^${'`'}\n]*))?${'`'}`, 'g');
const TOLD = new RegExp(String.raw`(?<![\w/.-])(?:cairvio |npm run |node workflow/(?:tools|scripts)/)(${KNOWN})(?:\.mjs)?(?![\w:/-]|\.\w)${TAIL}`, 'g');
const quoted = (s: string) => `“${s}”`;

/** Names that are just as often a page of the person's own app, so on their own they only count as a command when the words around them say so. */
const USUAL = new Set(['build', 'check', 'debug', 'docs', 'idea', 'launch', 'market', 'models', 'next', 'review', 'setup', 'ship', 'spec', 'work']);
/** Right before an address of the app. */
const ADDRESS = /(?:[("'=]|\b(?:pages?|routes?|paths?|urls?|address(?:es)?|endpoints?|links?|screens?|GET|POST|PUT|PATCH|DELETE|HEAD)[:\s]+)`?$/i;
const ORDERS = /(?:\b(?:what|as|say|says|said|type|run|runs|use|start|starts|via|with|call|try|do|next:|or|and|then)\s+|[.!?]\s+|(?:^|\n)\s*(?:[-*]\s+)?)`?$/i;
const isCommand = (before: string, name: string, after: string, sure: boolean) => !ADDRESS.test(before) && !/^(?:[?#]\w|=)/.test(after) && (sure || !USUAL.has(name) || ORDERS.test(before));
/** What stands behind a command, so two choices that differ only there still read differently. */
const behind = (args = '') => { const words = args.trim().replace(/(^|\s)-+(?=\w)/g, '$1').replace(/^-+\s*/, ''); return words ? `: ${words}` : ''; };
/** npm commands every project can have for itself. */
const OWN = new Set(['access', 'config', 'costs', 'coverage', 'health', 'history', 'init', 'library', 'load', 'logs', 'map', 'measure', 'models', 'module', 'move', 'names', 'new', 'notes', 'packages', 'picture', 'pilot', 'release', 'restore', 'review', 'schedule', 'session', 'setup', 'ship', 'skill', 'speed', 'stage', 'starts', 'status', 'sync', 'update', 'updates', 'usage', 'verify', 'work']);

/** What an agent wrote, without commands to type. Code between fences stays as it is. */
export function agentSaid(text: string): string {
  return text.split(/(^ *```[\s\S]*?(?:^ *```[^\n]*$|(?![\s\S])))/m).map((part, i) => (i % 2 ? part : part
    .replace(IN_MARKS, (all, name: string, more: string | undefined, at: number, whole: string) => (isCommand(whole.slice(Math.max(0, at - 30), at), name, '', Boolean(more)) ? quoted(buttonSaid(`/${name} ${more ?? ''}`)) : all))
    .replace(LOOSE, (all, name: string, card: string | undefined, at: number, whole: string) => (isCommand(whole.slice(Math.max(0, at - 30), at), name, whole.slice(at + all.length, at + all.length + 2), Boolean(card)) ? quoted(buttonSaid(`/${name} ${card ?? ''}`)) : all))
    .replace(/`cairvio [^`\n]*`/g, (all) => all.replace(TYPED, (_, name: string, args?: string) => quoted(`${COMMAND[name]!}${behind(args)}`))))).join('');
}
const own = (all: string, name: string) => /^`?npm run /.test(all) && OWN.has(name);
/** What Cairvio printed for somebody in a terminal. */
export const kitSaid = (text: string) => agentSaid(text)
  .replace(TYPED, (all, name: string) => (own(all, name) ? all : quoted(COMMAND[name]!))).replace(TOLD, (all, name: string) => (own(all, name) ? all : quoted(COMMAND[name]!)));
