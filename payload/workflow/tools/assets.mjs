#!/usr/bin/env node
// The models, pictures and sounds of the project that are far too big for a game or app, all of them (the gate's *assets* check names
// the ones a change brings in; lib/assets.mjs has the limits, and `assets` in the settings other ones). It changes nothing.
//   npm run assets
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readConfig } from './lib/config.mjs';
import { tooBig } from './lib/assets.mjs';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 << 20 });
process.chdir(git('rev-parse', '--show-toplevel').trim());
const paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((f) => f && existsSync(f));
const { big, unmeasured } = tooBig(paths, { limits: readConfig().assets || {}, inLfs: (f) => /: lfs$/.test(git('check-attr', 'filter', '--', f).trim()) });
console.log(big.length ? big.map((l) => `  ! ${l}`).join('\n') : 'Nothing that could be measured is far too big.');
if (unmeasured.length) console.log(`Not measured (only their weight was looked at): ${unmeasured.slice(0, 5).join(', ')}${unmeasured.length > 5 ? ` and ${unmeasured.length - 5} more` : ''}.`);
