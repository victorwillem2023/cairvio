// `cairvio parts share` and `cairvio parts studio`: the parts of one person in the folder of their studio (src/studio.mjs). Only a
// person's own press or command shares one. An agent can look and take. `context.agent`: an agent gave this command.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isName, mark, newer, ownPart, readPart, studioShelf, USAGE } from './parts.mjs';
import { followRules } from './studio-rules.mjs';
import { followStudio, giveStudio, setStudio, studioOf } from './studio.mjs';

const say = (s) => console.log(s);
/** Whether two folders hold the same part, whatever its version says. */
const alike = (a, x, b, y) => [...x.files].sort().join('\n') === [...y.files].sort().join('\n') && x.files.every((f) => mark(readFileSync(join(a, f))) === mark(readFileSync(join(b, f))));
/** Puts a part of the person's own in the folder of their studio, with the ones it needs. One the studio changed meanwhile is never written over. */
export async function sharePart(home, name) {
  if (!studioOf(home)) throw Error('This computer has no folder of a studio yet. Set it with: cairvio parts studio FOLDER');
  if (!(await followStudio(home))) throw Error(`The folder of your studio can't be reached now: ${studioOf(home)}`);
  const there = new Map(studioShelf(home).map((p) => [p.name, p])), todo = [], seen = new Set();
  const want = (n, by) => {
    if (seen.has(n)) return;
    seen.add(n);
    const folder = ownPart(home, n), has = there.get(n);
    if (!isName(n) || !existsSync(folder)) { if (by && has) return; throw Error(by ? `"${by}" needs the part "${n}", and your studio doesn't have that, nor is it one of your own.` : `"${n}" is not one of your own parts. Run cairvio parts to see what there is.`); }
    const part = readPart(folder);
    if (has && !newer(part.version, has.version)) {
      if (alike(folder, part, has.folder, has) || by) return;
      throw Error(`Your studio has another "${n}", version ${has.version}, and yours is ${part.version}. Nothing was written over. Take theirs in a project, bring your change in, and keep it again: then it follows on theirs.`);
    }
    part.needs.forEach((x) => want(x, n));
    todo.push({ part, folder });
  };
  want(name);
  let git = false;
  for (const { part, folder } of todo) ({ git } = await giveStudio(home, part, folder));
  await followStudio(home);
  return { shared: todo.map(({ part }) => ({ name: part.name, version: part.version })), folder: studioOf(home), git };
}

const OWNERS = 'What a studio shares is the owner\'s to say: in the app under Collection, All my apps, or in their own terminal.';
async function runStudio(rest, context) {
  if (rest.length > 1) throw Error(USAGE);
  if (rest.length) {
    if (context.agent) throw Error(OWNERS);
    if (rest[0] !== '--off' && rest[0].startsWith('-')) throw Error(USAGE);
    await setStudio(context.home, rest[0] === '--off' ? null : resolve(context.startDir ?? '.', rest[0]));
    if (rest[0] === '--off') return say('This computer no longer uses a folder of a studio. The folder itself stays as it is.');
  }
  const folder = studioOf(context.home);
  if (!folder) return say('This computer has no folder of a studio yet. Set it with: cairvio parts studio FOLDER');
  await followRules(context.home);
  const there = await followStudio(context.home), n = studioShelf(context.home).length;
  say(`${folder}: ${n} part${n === 1 ? '' : 's'}${there ? '' : ". It can't be reached now, so this is how it was the last time"}.`);
  if (there && existsSync(join(folder, '.git'))) say('It is a git repository: pull to get what others shared.');
}
export async function runShare([what, ...rest], context) {
  if (what === 'studio') return runStudio(rest, context);
  if (rest.length !== 1 || rest[0].startsWith('-')) throw Error(USAGE);
  if (context.agent) throw Error(OWNERS);
  const r = await sharePart(context.home, rest[0]);
  return say(r.shared.length ? `Your studio has it now: ${r.shared.map((p) => `${p.name} ${p.version}`).join(', ')}.${r.git ? ` Commit and push ${r.folder}, and the others get it.` : ''}` : 'Your studio has it already.');
}
