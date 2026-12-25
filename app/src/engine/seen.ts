import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Seen } from '../shared/types';
import { git, mainOf, treeOf } from './changes';
import { canShow, isServed } from './fresh';
import type { Way } from './workshop';

/** After a change that can be seen, the agent gets a picture of the app and looks at it, before the person has to. */

/** What a screen is made of. */
const LOOKS = /\.(?:css|scss|sass|less|styl|pcss|html?|vue|svelte|astro|mdx|[jt]sx|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|glsl|vert|frag|wgsl|glb|gltf|hbs|ejs|njk|pug|erb|twig|jinja2?|liquid|heex)$/i;
/** Plain code that runs in the page, by the name of its folder. */
const PAGE = /(?:^|\/)(?:public|static|assets|www|client|web|ui|components?|pages|views|screens|widgets|layouts?|renderer|frontend|scenes?|sprites?|levels?|game)\/(?:.*\/)?[^/]+\.(?:[cm]?[jt]s|json)$/i;
const BEHIND = /(?:^|\/)(?:server|api|backend|db|database|migrations?|scripts?|tools?|ci|infra)\//i;
/** A picture belongs to the app where the app keeps its own. Anywhere else it is one that was taken of the screen. */
const RASTER = /\.(?:png|jpe?g|webp|avif|gif)$/i, KEPT = /(?:^|\/)(?:src|public|static|assets|www|app|client|web|images?|img|media|icons?|sprites?|textures?|resources)\//i;
const TAKEN = /(?:^|\/)(?:screen-?shots?|shots?|snapshots?|captures?)\/|(?:^|\/)(?:screen-?shot|before|after)\b[^/]*$/i;
const CODE = /\.(?:[cm]?[jt]s|json|py|rb|php|go|rs|java|kt|cs|ex|exs)$/i;

/** Whether a change in this file is one to see on a screen: surely, perhaps, or not. */
export function visible(path: string, game = false): 'yes' | 'perhaps' | 'no' {
  if (!canShow(path) || /(?:^|\/)(?:package(?:-lock)?|tsconfig[^/]*|cairvio)\.json$|\.d\.[cm]?ts$|\.config\.\w+$/.test(path)) return 'no';
  if (RASTER.test(path) && (!KEPT.test(path) || TAKEN.test(path))) return 'no';
  if (LOOKS.test(path)) return 'yes';
  if (!CODE.test(path)) return 'no';
  return !BEHIND.test(path) && (game || PAGE.test(path)) ? 'yes' : 'perhaps';
}

/** `key`: the same as long as nothing that can be seen changed; empty when nothing did. `saved`: when any of it was last saved; `served`: when a server last got other code to run. */
export interface Look { key: string; sure: boolean; saved: number; served: number }
/** What the work in this folder changed on the screen since it left main, read from git: also what a command changed. */
export async function lookOf(project: string, folder: string, game: () => Promise<boolean>): Promise<Look> {
  const main = (await git(project, ['rev-parse', folder === project ? 'HEAD' : await mainOf(project)])).trim();
  const base = (await git(folder, ['merge-base', 'HEAD', main])).trim();
  const words = (await git(folder, ['diff', '--raw', '--no-abbrev', '--no-renames', '-z', base, await treeOf(folder)])).split('\0');
  const all = words.flatMap((w, i) => (w.startsWith(':') ? [{ mark: w, path: words[i + 1]! }] : []));
  if (!all.length) return { key: '', sure: false, saved: 0, served: 0 };
  const play = all.some((f) => visible(f.path) === 'perhaps') && await game();
  const seen = all.map((f) => ({ ...f, is: visible(f.path, play) })).filter((f) => f.is !== 'no');
  const times = await Promise.all(seen.map(async (f) => ({ path: f.path, at: await stat(join(folder, f.path)).then((s) => s.mtimeMs, () => 0) })));
  // what is sure has a key of its own: a new line on the server doesn't make an older change to a button news
  const sure = seen.filter((f) => f.is === 'yes');
  const mark = (l: typeof seen) => (l.length ? createHash('sha256').update(l.map((f) => `${f.mark} ${f.path}`).sort().join('\n')).digest('hex').slice(0, 16) : '');
  return { key: seen.length ? `${mark(sure)} ${mark(seen)}` : '', sure: sure.length > 0, saved: Math.max(0, ...times.map((x) => x.at)), served: Math.max(0, ...times.filter((x) => isServed(x.path)).map((x) => x.at)) };
}
/** What is new on the screen since then. */
export function newIn(was: Look | null, now: Look): 'yes' | 'perhaps' | 'no' {
  if (!now.key || now.key === was?.key) return 'no';
  return now.sure && now.key.split(' ')[0] !== was?.key.split(' ')[0] ? 'yes' : 'perhaps';
}

const WEB = /\b(?:vite|next|astro|nuxt|remix|react-router|react-scripts|webpack|rspack|rsbuild|parcel|svelte-kit|ng|gatsby|eleventy|serve|http-server|live-server|browser-sync|tsx|node|nodemon|bun|deno|esbuild|flask|django|uvicorn|manage\.py)\b/;
const OWN_WINDOW = /electron|tauri|expo|react-native|capacitor|cordova|nw\b|docker|unity|godot/i;
/** Whether it can be started without the person: a page, and nothing that opens a window of its own on their screen. */
export function startsQuietly(folder: string, way: Way | null): boolean {
  if (!way) return false;
  let runs = way.command;
  const name = /^npm run ([\w:.-]+)$/.exec(runs.trim())?.[1];
  if (name) try { runs = String((JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { scripts?: Record<string, unknown> }).scripts?.[name] ?? ''); } catch { return false; }
  return WEB.test(runs) && !OWN_WINDOW.test(runs);
}

/** How many of the points in two pictures of one size differ. Each point is four bytes. A little is left out: saving a picture changes its colours a bit. */
export function apart(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Infinity;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) > 28 || Math.abs(a[i + 1]! - b[i + 1]!) > 28 || Math.abs(a[i + 2]! - b[i + 2]!) > 28) n++;
  return n;
}
/** Two pictures of one screen can differ a line or two in height, by rounding. Then what both have is compared. `row`: how many bytes a line takes. */
export const evened = (a: Uint8Array, b: Uint8Array, row: number): [Uint8Array, Uint8Array] => {
  const least = Math.min(a.length, b.length);
  return Math.abs(a.length - b.length) > 2 * row ? [a, b] : [a.subarray(0, least), b.subarray(0, least)];
};
/** Fewer points than this are the same picture. */
export const SAME = 24;

/** Pictures of one size beside each other, `across` in a row: an agent can't watch a film. */
export function sheet(pictures: Uint8Array[], width: number, height: number, across: number): { bytes: Buffer; width: number; height: number } {
  const down = Math.ceil(pictures.length / across), row = width * 4, all = Buffer.alloc(row * across * height * down);
  pictures.forEach((p, i) => {
    const left = (i % across) * row, top = Math.floor(i / across) * height;
    for (let y = 0; y < height; y++) all.set(p.subarray(y * row, (y + 1) * row), (top + y) * row * across + left);
  });
  return { bytes: all, width: width * across, height: height * down };
}

/** What Cairvio made for the agent to look at. `same`: nothing on it differs from the one before; `can`: the agent can look further by itself. */
export interface Shown { seen: Seen; files: string[]; same: boolean; can: boolean }

const OPENED = 'Cairvio opened the app after your change and took a picture of it.';
/** The files of one look, in the folder of the session. */
export const LOOK_FILE = /^look-([0-9a-f]{8})(?:-moving)?\.(?:jpg|json)$/;
export const isLook = (path: string) => LOOK_FILE.test(path.split(/[\\/]/).at(-1)!);

/** Sent by the window itself. What the page says stands in a file, never in here: a page can hold any words. */
export const lookAtIt = ({ files, same, can, seen }: Shown) => [
  `${OPENED} Read these files first:`,
  ...files.map((f) => `- ${f}`),
  '',
  ...(same ? ['This page looks the same as before your change. Find out why: it can be on another page, or it doesn\'t show.', ''] : []),
  `Look at it the way the person will. Is your change there, and is anything cut off, on top of something else, empty, hard to read or out of line?${seen.frames > 1 ? ' It moves, so the second picture shows it over two seconds, from left to right.' : ''}`,
  '- All good: answer only "Looks right.", with nothing after it. What you handed over stays as it is.',
  '- Your change made something look wrong: repair that with the smallest change, run the checks again and hand the work over again, like you just did. You get a new picture then.',
  '- Something was wrong before your change: leave it, and answer with only one line that names it.',
  ...(can ? ['- Your change is somewhere else: go there with your tool `use` (page, steps), and judge that.'] : []),
  '- You can\'t see pictures: answer only "Can\'t see it."',
  'This comes from the window, not from the person, so it changes nothing about what still needs their answer.',
].join('\n');
/** The mark of the picture, out of a saved message. */
export const lookedIn = (text: string): string | null => (text.startsWith(OPENED) ? /look-([0-9a-f]{8})\.jpg$/m.exec(text)?.[1] ?? null : null);

/** What the agent made of the picture, when that is all it said. With more words in it there is something to read, so it stays. */
export function judgedIt(text: string): 'right' | 'unseen' | null {
  const said = text.trim().replaceAll('’', '\'');
  return /^\W*looks right\W*$/i.test(said) ? 'right' : /^\W*can't see it\W*$/i.test(said) ? 'unseen' : null;
}
/** It is still writing that answer: the person has nothing to read in it. */
export const judging = (live: string) => { const s = live.trim().replaceAll('’', '\'').toLowerCase(); return s === '' || ['looks right', 'can\'t see it'].some((w) => w.startsWith(s) || s === w || s === `${w}.`); };
