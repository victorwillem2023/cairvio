#!/usr/bin/env node
// Cairvio's library (lib/library.mjs): guides a project does not get from the start, for the moment its app could use one.
//   cairvio library --list          each guide: what it is, the sign that it may help, and whether this project has it
//   cairvio library --show <name>   the guide's text, from the pinned Cairvio runtime: read it to find the right answer
//                                   for this app, before anything is added
//   cairvio library --add <name>    how to use it in Cairvio (served directly via `cairvio skill guide`)
// The skills that plan big parts (/advise, /arch, /launch, /market) look here before proposing one.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { cmd, standalone } from './lib/standalone.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY, libraryLines, libraryTaken } from './lib/library.mjs';

const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
process.chdir(standalone?.projectRoot ?? (git('rev-parse', '--show-toplevel') ?? '.'));
const mark = existsSync('workflow/record') ? readFileSync('workflow/record', 'utf8') : '';
const taken = libraryTaken(/^library=(.*)$/m.exec(mark)?.[1], (f) => existsSync(f));
const args = process.argv.slice(2);
const named = (flag) => { const n = args[args.indexOf(flag) + 1]; return n && n in LIBRARY ? n : null; };
const unknown = (flag) => { console.error(`library: say which guide: ${flag} <${Object.keys(LIBRARY).join('|')}> (${cmd('library --list')})`); process.exit(1); };
const payloadRoot = standalone?.runtimeRoot
  ? join(standalone.runtimeRoot, 'payload')
  : resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const guideNameOf = (name) => basename(LIBRARY[name].files[0], '.md');

if (args.includes('--show')) {
  const name = named('--show') ?? unknown('--show');
  const [file] = LIBRARY[name].files;
  const from = existsSync(file) ? file : join(payloadRoot, file);
  if (!existsSync(from)) {
    console.error(`library: guide "${name}" not found in Cairvio runtime (try cairvio skill guide ${guideNameOf(name)}).`);
    process.exit(1);
  }
  console.log(readFileSync(from, 'utf8'));
  if (!existsSync(file)) {
    console.log(`\n(from Cairvio's library; read it anytime with cairvio skill guide ${guideNameOf(name)})`);
  }
} else if (args.includes('--add')) {
  const name = named('--add') ?? unknown('--add');
  if (taken.includes(name)) {
    console.log(`library: ${name} is in this project already (${LIBRARY[name].files.join(', ')})`);
    process.exit(0);
  }
  console.log(`library: ${name} is available directly in Cairvio via \`cairvio skill guide ${guideNameOf(name)}\` (read by ${LIBRARY[name].read}; no copy into the project is needed).`);
} else {
  console.log(["Cairvio's library: guides a project reads when its app could use one (--show <name> or `cairvio skill guide <NAME>`).", ...libraryLines(taken).map((l) => `  ${l}`)].join('\n'));
}
