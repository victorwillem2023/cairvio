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

/** What one of its plugins says a project is made in (`start`), as the settings of that project. */
function startSetup(root, start, language, ownTest) {
  const extra = { ...(start.typecheck ? { typecheck: start.typecheck } : {}) };
  if (start.language) return { language, more: { ...(start.test ? { test: start.test } : {}), ...extra } };
  const setup = otherSetup(root, start, ownTest ?? start.test ?? null);
  return { language: 'other', setup: { ...setup, commands: { ...setup.commands, ...extra } } };
}

/**
 * What this project is, and how its checks start: a game made in an engine Cairvio knows, something else, or one of the languages.
 * `start`: the plugin it was just made with; `known`: what the plugins that are on know.
 */
export function whatIsHere(root, opts, { start = null, known = [] } = {}) {
  const said = madeWithSaid(opts), asked = said ? 'other' : opts.language;
  if (said && opts.language && opts.language !== 'other') throw Error('--made-with is for a project in something else: leave --lang out.');
  const ownTest = opts.testCmd ?? (js.runsTests(js.readJsProject(root).scripts?.test) ? 'npm test' : null);
  if (opts.with && !start) throw Error('--with makes a new project: cairvio new DIR --with NAME.');
  if (start) return startSetup(root, start, start.language, ownTest);
  const game = !asked || ENGINE_NAMES.includes(asked) ? engineIn(root, asked) : null;
  if (!game && ENGINE_NAMES.includes(asked)) throw Error(`There is no ${engineTitle(asked)} project in ${root}.`);
  const other = said ?? (!game && (!asked || asked === 'other') ? otherIn(root, [...known, ...others()]) : null);
  if (asked === 'other' && !other) throw Error('Say what it is made with: cairvio init --made-with "<name>" --code .abc');
  const language = game?.engine ?? (other ? 'other' : asked ?? detectLanguage(root));
  // a plugin that is on brings its commands too
  if (other && known.includes(other)) return startSetup(root, other, 'other', ownTest);
  return { language, setup: game ? engineSetup(root, game, ownTest) : other ? otherSetup(root, other, ownTest) : null };
}
