// Starts a command that is already cut in words, on Windows too: npm, npx and what stands in node_modules/.bin are .cmd files there,
// which only cmd.exe can start, and cmd.exe has quotes of its own.
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { delimiter, extname, isAbsolute, join, normalize } from 'node:path';

const SPECIAL = /([()\][%!^"`<>&|;, *?])/g;
const isFile = (f) => { try { return existsSync(f) && statSync(f).isFile(); } catch { return false; } };

/** The file Windows would start for this word, or null: then it is something cmd.exe knows itself. */
export function programOf(word, { env = process.env, cwd = process.cwd(), there = isFile } = {}) {
  const ends = (env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean).map((e) => e.toLowerCase());
  const names = ends.includes(extname(word).toLowerCase()) ? [word] : ends.map((e) => word + e);
  const folders = /[\\/]/.test(word) ? [isAbsolute(word) ? '' : cwd] : (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean);
  for (const f of folders) for (const n of names) { const at = f ? join(f, n) : normalize(n); if (there(at)) return at; }
  return null;
}

/** One word for cmd.exe: first quoted for the program that reads it, then every sign cmd.exe looks at is taken out of its hands. `twice`: it goes through cmd.exe once more. A plain word stays plain, as a .bat file can compare it. */
export function cmdWord(word, twice = false) {
  if (/^[\w.:\\/@+-]+$/.test(word)) return word;
  let w = `"${word.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`.replace(SPECIAL, '^$1');
  if (twice) w = w.replace(SPECIAL, '^$1');
  return w;
}

/** What to hand to spawn: [file, arguments, options]. */
export function windowsCommand([word, ...args], how = {}) {
  const env = how.env ?? process.env, file = programOf(word, how);
  if (file && /\.(?:exe|com)$/i.test(file)) return [file, args, {}];
  // what npm puts in node_modules/.bin hands its words on in a second line
  const passesOn = /[\\/]node_modules[\\/]\.bin[\\/][^\\/]+\.cmd$/i.test(file ?? '');
  const line = [(file ?? word).replace(SPECIAL, '^$1'), ...args.map((a) => cmdWord(a, passesOn))].join(' ');
  return [env.ComSpec || env.COMSPEC || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], { windowsVerbatimArguments: true }];
}

export function startCommand(command, options) {
  const [file, args, more] = process.platform === 'win32' ? windowsCommand(command, { env: options.env }) : [command[0], command.slice(1), {}];
  return spawn(file, args, { ...options, ...more });
}
