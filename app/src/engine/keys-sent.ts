import { spawn } from 'node:child_process';
import { basename } from 'node:path';
import { git } from './changes';
import { secretsIn } from '../../../payload/workflow/tools/lib/secrets.mjs';

// Before anything leaves this computer: does it hold a key, a password or somebody's own settings? Rather once too often than once too little,
// because what was online for a moment counts as seen.

const SAYS = 1500;
/** Pictures, sound, films, models and programs: reading all of a game's would take very long, and nobody keeps a key in one. */
const KINDS = 'png jpg jpeg gif webp avif bmp tga tif tiff psd exr hdr ico mp3 ogg wav flac aac m4a mp4 mov webm mkv glb fbx obj blend uasset umap ttf otf woff woff2 zip gz 7z exe dll so dylib pdf'.split(' ');
const MEDIA = KINDS.map((x) => `:(exclude,icase)*.${x}`);
export const isMedia = (file: string) => KINDS.includes(file.split('.').at(-1)!.toLowerCase());

/** A line of a settings file: a name in capitals, and a value without quotes. */
const SETTING = /^\s*(?:export\s+)?[A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|TOKEN|KEY)=["']?(?![^\s]*(?:\$|\{|<|example|changeme|placeholder|xxxx|your[-_]))[\w+/.~!@#%^&*=-]{12,}["']?\s*$/;
function inText(text: string): string | null {
  // a text of two bytes a letter, as an older PowerShell writes it, has an empty one between all letters; a very long line is read in pieces that lie over each other
  const lines = text.replaceAll('\0', '').split(/\r?\n/).flatMap((l) => (l.length <= SAYS ? [l] : Array.from({ length: Math.ceil(l.length / (SAYS - 300)) }, (_, i) => l.slice(i * (SAYS - 300), i * (SAYS - 300) + SAYS))));
  // without the file's own name: some kinds are passed over by it, and those go along too
  return secretsIn(new Map([['text', lines]]))[0]?.kind ?? (lines.some((l) => SETTING.test(l)) ? 'a password or key' : null);
}
/** Every text in it by itself, as the person typed it: written as JSON, a key at the start of a line has another letter against it. */
function inValue(v: unknown, name = ''): string | null {
  if (typeof v === 'string') return inText(v) ?? (name && v.length < SAYS ? inText(`${name} = "${v}"`) : null);
  if (!v || typeof v !== 'object') return null;
  for (const [k, x] of Object.entries(v)) { const hit = inText(k) ?? inValue(x, Array.isArray(v) ? '' : k); if (hit) return hit; }
  return null;
}
/** Whether a text holds a key or a password. */
export function secretIn(file: string, text: string): string | null {
  if (!/\.json$/i.test(file)) return inText(text);
  let v: unknown;
  try { v = JSON.parse(text); } catch { return inText(text); }
  return inValue(v);
}

/** Files with somebody's own settings, also a copy of one: ".env copy", ".env_old", "prod.env". An example is meant to be shared. */
export const ownSettings = (files: string[]) => files.filter((f) => {
  const name = basename(f);
  return (/^\.env(?:rc)?(?:$|[^a-z])/i.test(name) || /\.env$/i.test(name)) && !/(?:example|sample|template|dist)$/i.test(name) && !/^\.?(?:example|sample|template)\b/i.test(name);
});

/** Looks through everything a push would send: each line that was ever added, also when it is gone now. */
export async function secretsSent(folder: string, range: string[]): Promise<{ file: string; kind: string } | null> {
  const how = ['--format=', '-m', '--no-renames'], names = (await git(folder, ['log', ...how, '--name-only', '-z', '--diff-filter=d', ...range, '--'], {}, 120_000)).split('\0').map((f) => f.replace(/^\n+/, '')).filter(Boolean);
  const env = ownSettings([...new Set(names)])[0];
  if (env) return { file: env, kind: 'your own settings' };
  const said = inText(await git(folder, ['log', '--format=%B', ...range, '--'], {}, 120_000));
  if (said) return { file: 'the description of a saved step', kind: said };
  let file = '', found: { file: string; kind: string } | null = null;
  await new Promise<void>((done, fail) => {
    const child = spawn('git', ['-c', 'core.quotepath=off', 'log', '-p', ...how, '--no-color', '--no-ext-diff', '--no-textconv', '--text', '--src-prefix=a/', '--dst-prefix=b/', ...range, '--', ':/', ...MEDIA], { cwd: folder, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let rest = '';
    const read = (l: string) => {
      if (l.startsWith('+++ ')) file = l.slice(4).replace(/^b\//, '');
      if (!found && l.startsWith('+')) { const kind = inText(l.slice(1)); if (kind) { found = { file, kind }; child.kill(); } }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => { const lines = (rest + d).split('\n'); rest = lines.pop()!; lines.forEach(read); if (rest.length > 1e6) { read(rest); rest = rest[0]! + rest.slice(-SAYS); } });
    child.on('error', fail);
    child.on('close', (code) => { if (rest) read(rest); if (found || code === 0) done(); else fail(Error('Cairvio couldn’t look for keys in this project, so nothing was sent.')); });
  });
  return found;
}
