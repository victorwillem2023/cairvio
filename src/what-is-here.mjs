// What a project is made in, when Cairvio starts in it: a game made in an engine Cairvio knows, one of its languages, or something else.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ENGINE_NAMES, engineIn, engineSetup, engineTitle } from './engines.mjs';
import { otherIn, others, otherSetup, wrongMadeWith } from './other.mjs';
import { js } from './project.mjs';

function detectLanguage(root) {
  if (existsSync(join(root, 'pyproject.toml')) || existsSync(join(root, 'requirements.txt'))) return 'python';
  if (existsSync(join(root, 'go.mod'))) return 'go';
  if (existsSync(join(root, 'Cargo.toml'))) return 'rust';
  return 'typescript';
}

/** What `--made-with "Nim" --code .nim` says: one Cairvio knows by that name, or a new one. Null when nothing was said. */
function madeWithSaid({ madeWith: title, code }) {
  if (!title && !code) return null;
  const known = title && others().find(o => o.title.toLowerCase() === title.toLowerCase());
  const said = { ...(known ?? { title }), ...(code ? { code } : {}) };
  const { skip, needs, ...m } = said, wrong = !title ? '--code goes with --made-with "<name>"' : !m.code ? `Cairvio doesn't know ${title} yet. Say which files are its code, such as --code .abc` : wrongMadeWith(m);
  if (wrong) throw Error(wrong);
  return said;
}

/** What this project is, and how its checks start: a game made in an engine Cairvio knows, something else, or one of the languages. */
export function whatIsHere(root, opts) {
  const said = madeWithSaid(opts), asked = said ? 'other' : opts.language;
  if (said && opts.language && opts.language !== 'other') throw Error('--made-with is for a project in something else: leave --lang out.');
  const game = !asked || ENGINE_NAMES.includes(asked) ? engineIn(root, asked) : null;
  if (!game && ENGINE_NAMES.includes(asked)) throw Error(`There is no ${engineTitle(asked)} project in ${root}.`);
  const other = said ?? (!game && (!asked || asked === 'other') ? otherIn(root) : null);
  if (asked === 'other' && !other) throw Error('Say what it is made with: cairvio init --made-with "<name>" --code .abc');
  const language = game?.engine ?? (other ? 'other' : asked ?? detectLanguage(root));
  const ownTest = opts.testCmd ?? (js.runsTests(js.readJsProject(root).scripts?.test) ? 'npm test' : null);
  return { language, setup: game ? engineSetup(root, game, ownTest) : other ? otherSetup(root, other, ownTest) : null };
}
