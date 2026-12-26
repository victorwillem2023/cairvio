import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';

// Finds Blender on this computer (following the same places as templates/plugins/blender) and runs it without a window.

const isFile = (f: string) => { try { return statSync(f).isFile(); } catch { return false; } };
const envOf = (env: NodeJS.ProcessEnv, key: string) => Object.entries(env).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]?.trim() || null;

/** Looks up `program` on PATH, stripping quotes around folders and skipping unset values. */
export function onCleanPath(program: string, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const raw = envOf(env, 'PATH');
  if (!raw) return null;
  const exts = platform === 'win32' && !program.includes('.') ? ['.exe', '.cmd', '.bat'] : [''];
  for (const part of raw.split(delimiter)) {
    const dir = part.trim().replace(/^"+|"+$/g, '');
    if (!dir) continue;
    for (const ext of exts) {
      const full = join(dir, program + ext);
      if (isFile(full)) return full;
    }
  }
  return null;
}

/** Newest `blender.exe` inside a `Blender Foundation` folder (e.g. `Blender 5.3` over `Blender 4.2`). */
function newestIn(base: string): string | null {
  if (!existsSync(base)) return null;
  const direct = join(base, 'blender.exe');
  if (isFile(direct)) return direct;
  let dirs: string[];
  try { dirs = readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return null; }
  dirs.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  for (const d of dirs) {
    const exe = join(base, d, 'blender.exe');
    if (isFile(exe)) return exe;
  }
  return null;
}

/** Path to Blender on this computer, or `null` when it is not installed. Never downloads or opens a window. */
export function findBlender(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const viaPath = onCleanPath('blender', env, platform);
  if (viaPath) return viaPath;
  if (platform === 'win32') {
    for (const key of ['ProgramFiles', 'ProgramFiles(x86)']) {
      const root = envOf(env, key);
      const found = root ? newestIn(join(root, 'Blender Foundation')) : null;
      if (found) return found;
    }
    const local = envOf(env, 'LOCALAPPDATA');
    return local ? newestIn(join(local, 'Programs', 'Blender Foundation')) : null;
  }
  if (platform === 'darwin') {
    const mac = '/Applications/Blender.app/Contents/MacOS/Blender';
    return isFile(mac) ? mac : null;
  }
  return ['/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender'].find(isFile) ?? null;
}

/** Function that runs an external command with arguments. Replaceable in tests. */
export type RunProgram = (file: string, args: string[], timeoutMs: number) => Promise<{ out: string; err: string }>;

const defaultRun: RunProgram = (file, args, timeout) => new Promise((yes, no) => {
  execFile(file, args, { windowsHide: true, encoding: 'utf8', timeout, maxBuffer: 16 << 20 }, (e, out, err) => {
    if (e) no(Error(err.trim().split('\n').at(-1) || e.message));
    else yes({ out, err });
  });
});

/** Runs Blender headless to give a `.glb` model a Smart UV Project layout and write it to `outputGlb`. */
export async function runBlenderUnwrap(
  blender: string,
  script: string,
  inputGlb: string,
  outputGlb: string,
  run: RunProgram = defaultRun,
): Promise<void> {
  if (!existsSync(script)) throw Error('The UV layout helper script is missing.');
  try {
    await run(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', inputGlb, outputGlb], 120_000);
  } catch (e) {
    throw Error(`Blender couldn’t make a UV layout for this model. ${e instanceof Error ? e.message : ''}`.trim());
  }
  const ok = existsSync(outputGlb) && readFileSync(outputGlb).subarray(0, 4).toString('latin1') === 'glTF';
  if (!ok) throw Error('Blender finished, but no unwrapped model was written.');
}
