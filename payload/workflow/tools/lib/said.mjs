// What a check said when it failed: only what failed goes to the agent (lib/onlyfailed.mjs), and all of it is kept in this folder's own
// part of git, until the next time that check fails. `cairvio gate --said <check>` prints it, so nobody runs a check again to read more.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { onlyFailed } from './onlyfailed.mjs';
import { cmd } from './standalone.mjs';

const MOST = 2_000_000; // characters: the end of a longer one is kept
const slug = (name) => name.replace(/[^\w.-]+/g, '-');
const folder = (dir) => resolve(dir, execFileSync('git', ['rev-parse', '--git-path', 'cairvio-said'], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim());

/** What to print of the check `name` that failed with `out`; the rest is kept. `most`: the last lines of an output that can't be read. */
export function sayFailed(dir, name, out, most) {
  // the gate's own line about a failed test file stays last (lib/testrun.mjs)
  const [, said, own = ''] = /^([\s\S]*?)(\nfailed: [^\n]+)?$/.exec(out.trimEnd()), { text, short } = onlyFailed(said, { root: dir, most });
  if (!short) return text + own;
  // on GitHub nobody can ask for the rest afterwards
  if (process.env.CI) return `${text}${own}\n\n${said.trim().split('\n').slice(-most).join('\n')}`;
  try {
    const to = folder(dir);
    mkdirSync(to, { recursive: true });
    // for this person only: a check can print what it read
    writeFileSync(join(to, `${slug(name)}.txt`), said.slice(-MOST), { mode: 0o600 });
  } catch { return `${text}${own}\n\n${said.trim().split('\n').slice(-most).join('\n')}`; }
  return `${text}${own}\n(only what failed; all it said: ${cmd(`gate --said ${slug(name)}`)})`;
}

/** Everything the check `name` said the last time it failed here; without a name the check that failed last. */
export function allSaid(dir, name) {
  let kept = [];
  try { const at = folder(dir); kept = readdirSync(at).map((f) => ({ name: f.slice(0, -4), file: join(at, f), when: statSync(join(at, f)).mtimeMs })).sort((a, b) => b.when - a.when); } catch { /* none yet */ }
  const it = name ? kept.find((k) => k.name === slug(name)) : kept[0];
  if (!it) return `Nothing is kept${name ? ` of ${name}` : ''}: it didn't fail here, or all it said was printed.${kept.length ? ` Kept: ${kept.map((k) => k.name).join(', ')}.` : ''}`;
  return `${it.name}, ${new Date(it.when).toLocaleString('sv')}:\n${readFileSync(it.file, 'utf8')}`;
}
