// A game that an older Cairvio took for a TypeScript project, because it didn't know the engine yet. Everything asked of it then
// belongs to another kind of project, and the engine itself is never asked. `cairvio sync`, also as part of an update, sets it right.
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { engineIn, engineSetup, onlyCommands } from './engines.mjs';
import { js } from './project.mjs';

/** `{ said, operations }` when the project is such a game, else null. What the owner chose, such as a test command of their own, stays. */
export function becameGame({ projectRoot: root, worktreeRoot }) {
  const doc = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8'));
  const game = doc.language === 'typescript' && onlyCommands(root) ? engineIn(root) : null;
  if (!game) return null;
  const scripts = js.readJsProject(root).scripts ?? {};
  const { test, testFiles, typecheck, ...commands } = doc.commands ?? {};
  const own = test && (test !== 'npm test' || js.runsTests(scripts.test)) ? test : null;
  const ownTypecheck = typecheck && (typecheck !== 'npm run typecheck' || Boolean(scripts.typecheck)) ? typecheck : null;
  const setup = engineSetup(root, game, own), { tests, ...rest } = doc;
  const next = {
    ...rest, language: game.engine, commands: { ...commands, ...(ownTypecheck ? { typecheck: ownTypecheck } : {}), ...setup.commands, ...(own && testFiles ? { testFiles } : {}) },
    roots: [...new Set([...setup.roots, ...(doc.roots ?? []).filter((r) => existsSync(join(root, r)))])], ...(own && tests ? { tests } : {}),
  };
  const at = (path) => join(relative(worktreeRoot, root), path).replaceAll('\\', '/');
  return {
    said: `\nThis is a game made in ${setup.title}, and cairvio.json says so now. Before, it was checked as a TypeScript project, so ${setup.title} was never asked. The rules for TypeScript go with that, and the owner says yes to it once, in a terminal: cairvio gate --ok-loosened`,
    operations: [{ kind: 'write', path: at('cairvio.json'), owner: 'project', content: `${JSON.stringify(next, null, 2)}\n` }, ...setup.files.map((f) => ({ ...f, path: at(f.path) }))],
  };
}
