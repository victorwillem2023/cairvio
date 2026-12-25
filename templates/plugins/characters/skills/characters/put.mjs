#!/usr/bin/env node
// Has Blender put a movement in a model, without its window.
//   node put.mjs <nel.blend> <movement.json> <nel.glb>
// The movement comes from the Moves page of Cairvio: how each bone turns, in the axes of Blender. The walk that Cairvio
// put in before is replaced. One that somebody else made, or changed, stays as walk_before, and so does the rest of the model. Blender keeps the file from before beside it, as nel.blend1.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const win = process.platform === 'win32', isFile = f => { try { return statSync(f).isFile(); } catch { return false; } };
const within = dir => { try { return readdirSync(dir).filter(d => /^Blender \d/.test(d)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map(d => join(dir, d, 'blender.exe')); } catch { return []; } };

export function blender({ env } = process) {
  const name = win ? 'blender.exe' : 'blender';
  const found = [env.BLENDER, ...(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).map(d => join(d, name)), ...within(join(env.ProgramFiles ?? '', 'Blender Foundation')), join(env['ProgramFiles(x86)'] ?? '', 'Steam', 'steamapps', 'common', 'Blender', name), '/Applications/Blender.app/Contents/MacOS/Blender'].filter(Boolean).find(isFile);
  if (!found) throw Error('Blender was not found on this computer. It is free: https://www.blender.org/download/');
  return found;
}
/** Blender doesn't say which file it has open, so any open window counts: what it holds would be lost, or lose this. */
function open() {
  const { stdout = '' } = win ? spawnSync('tasklist', ['/fi', 'IMAGENAME eq blender.exe', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true }) : spawnSync('ps', ['-A', '-o', 'comm='], { encoding: 'utf8' });
  return win ? /blender\.exe/i.test(stdout ?? '') : (stdout ?? '').split('\n').some(l => /(?:^|\/)blender$/i.test(l.trim()));
}

export function put(blend, move, glb) {
  for (const f of [blend, move]) if (!existsSync(f)) throw Error(`There is no ${f}.`);
  const program = blender();
  if (open()) throw Error('Blender is open. Save your work there and close it, and then try again.');
  const run = spawnSync(program, ['--background', '--factory-startup', '--disable-autoexec', resolve(blend), '--python-exit-code', '1', '--python', fileURLToPath(new URL('put.py', import.meta.url)), '--', resolve(move), resolve(glb)], { encoding: 'utf8', timeout: 300_000, windowsHide: true, maxBuffer: 32 << 20 });
  const lines = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.split(/\r?\n/), said = k => lines.find(l => l.startsWith(`@${k} `))?.slice(k.length + 2);
  if (said('done')) return JSON.parse(said('done'));
  throw Error(said('wrong') ?? (run.error ? `Blender didn’t finish: ${run.error.message}` : `Blender couldn’t do this.\n${lines.filter(l => l.trim()).slice(-8).join('\n')}`));
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  const given = process.argv.slice(2);
  try { if (given.length !== 3) throw Error('node put.mjs <file.blend> <movement.json> <file.glb>'); console.log(JSON.stringify(put(...given))); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
