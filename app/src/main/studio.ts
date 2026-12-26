import { copyFileSync, cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { alone } from '../engine/own-script';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { dialog, nativeImage, type BrowserWindow } from 'electron';
import { sizesOf } from '../engine/draw';
import type { Keep } from '../engine/keep';
import { kindOf as likeKind, type LikesShelf } from '../engine/likes';
import { isForGame } from '../engine/menus';
import { takenIn, type Models } from '../engine/models';
import { withDrawing } from '../engine/pointed';
import { isPicture, USE_PICTURE, workNow } from '../engine/use-picture';
import type { Store } from '../engine/store';
import type { Studio } from '../engine/studio';
import { FROM, SOURCES, type From } from '../shared/found';
import { FRAMES, LONGEST, readReel } from '../shared/reel';
import { readScene, readView, STYLES, viewText, type Style } from '../shared/scene';
import { readSprite, sheetOf } from '../shared/sprite';
import { NO_OTHERS } from '../shared/starting';
import type { Card, Drawing, Linked, Note, Shape, Version } from '../shared/types';
import makeSource from '../scene/make.ts?raw';
import sceneSource from '../shared/scene.ts?raw';
import foundSource from '../shared/found.ts?raw';
import { film, photograph, photographReel, reelFrames } from './easel';
import type { LiveApp } from './live';
import type { WantedShelf } from './wanted';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** What the window made of a video or music, under the names it may have. */
export type ReelFile = { name: string; bytes: Uint8Array };

interface Needs {
  studio: Studio;
  models: Models;
  kept: Keep;
  likes: LikesShelf;
  wantedShelf: WantedShelf;
  notes: string;
  win: () => BrowserWindow | null;
  live: () => LiveApp | null;
  wanted: () => string | null;
  store: () => Store;
  known: (path: string) => string;
  family: (project: string) => Promise<Linked[]>;
  isGame?: (project: string) => Promise<boolean>;
  /** Why this drawing can't be thrown away yet. */ needed: (id: string) => string | null;
  drop: (id: string) => void;
  /** They go on with this version: it stands for the drawing from now on, and says what they like. */
  took: (d: Drawing, version: string) => void;
  /** Says this in a talk that is there already, open or not. */
  say: (id: string, words: string) => Promise<void>;
  start: (project: string, text: string, card: Card | null, title?: string, send?: (id: string) => string) => string;
}

const fileName = (name: string) => name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'Drawing';

/** All pictures of a sprite in one, at their real size and see-through, as a game reads them. */
function sheetPng(text: string): Buffer {
  const { width, height, pixels } = sheetOf(readSprite(text));
  return nativeImage.createFromBitmap(Buffer.from(pixels), { width, height }).toPNG();
}

/** A 3D scene as files: its data, how it looked, and the code that drew it here, so the app can show the very same thing. */
async function sceneFilesOf(n: Needs, d: Drawing, v: Version) {
  const [scene, [day], [evening]] = await Promise.all([n.studio.html(d.id, v.id), photograph(d.id, v.id, 'scene'), photograph(d.id, v.id, 'scene', undefined, true)]);
  const beside = await Promise.all(takenIn(readScene(scene)).map(async (x) => ({ ...x, at: await n.models.fetched(x.from, x.name, x.what) })));
  return (session: string): string[] => {
    const folder = join(n.notes, session, `scene-${Date.now()}`);
    mkdirSync(folder, { recursive: true });
    const about = { name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea }, how: 'scene.json is the scene. make.ts makes the things in it with three.js (makeScene) and the light they stand in (lightsFor), as in the pictures; the camera and the clicks are yours to make. The soft dark where things meet comes from the package n8ao on top of that (N8AOPass: aoRadius 0.6, distanceFalloff 0.6, intensity 2.4, gammaCorrection false), then OutputPass and SMAAPass of three.js. scene.ts reads scene.json and says what may be in it. Take both into the app as they are, or as far as they fit. "does" on a blueprint is what that thing has to do in the app, and "on" of a thing is how it stands at first. The models and surfaces it uses are in m/, at <maker>/<name>/<file>: copy them into the app, and give take() the address they get there.', madeBy: beside.map((x) => (x.from === 'own' ? `${x.name}: the person’s own model` : `${x.name}: ${SOURCES[x.from].name}, free to use and change (CC0), ${SOURCES[x.from].web}`)) };
    for (const x of beside) {
      const to = join(folder, 'm', x.from, x.name);
      mkdirSync(to, { recursive: true });
      if (x.from === 'polyhaven') cpSync(x.at, to, { recursive: true }); else copyFileSync(join(x.at, `${x.name}.glb`), join(to, 'model.glb'));
    }
    const all: [string, string | Buffer][] = [['scene.json', scene], ['about.json', JSON.stringify(about, null, 2)], ['make.ts', makeSource.replace('../shared/scene', './scene').replace('../shared/found', './found')], ['found.ts', foundSource], ['scene.ts', sceneSource], ['day.png', day!.toPNG()], ['evening.png', evening!.toPNG()]];
    return all.map(([name, what]) => { writeFileSync(join(folder, name), what); return join(folder, name); });
  };
}

/** A sprite as files a game can use at once, and as the data it was drawn in. */
async function spriteFilesOf(n: Needs, d: Drawing, v: Version) {
  const [text, [look]] = await Promise.all([n.studio.html(d.id, v.id), photograph(d.id, v.id, 'sprite')]);
  return (session: string): string[] => {
    const folder = join(n.notes, session, `sprite-${Date.now()}`);
    mkdirSync(folder, { recursive: true });
    const about = { name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea }, how: 'sheet.png holds every picture at its real size, a row for each movement, see-through where nothing is drawn. sheet.json says where each picture is, how long it stays and which ones make a movement, the way Aseprite writes it, so many engines read the two together. Put both in the game as they are; never draw them again, smooth them or save them as another kind of picture. Show them with hard pixels (nearest neighbour) and only in whole steps of size. sprite.json is the same sprite as Cairvio keeps it, and look.png a large picture of it: those two are only to look at.' };
    const all: [string, string | Buffer][] = [['sheet.png', sheetPng(text)], ['sheet.json', JSON.stringify(sheetOf(readSprite(text)).list, null, 2)], ['about.json', JSON.stringify(about, null, 2)], ['sprite.json', text], ['look.png', look!.toPNG()]];
    return all.map(([name, what]) => { writeFileSync(join(folder, name), what); return join(folder, name); });
  };
}

/** A video or music as files: the ones that play, each track by itself, and the tracks as data. */
async function reelFilesOf(n: Needs, d: Drawing, v: Version, made: ReelFile[]) {
  const [reel, sheet] = await Promise.all([n.studio.html(d.id, v.id), d.shape === 'video' ? photographReel(d.id, v.id, { sheet: 9 }, { width: 1280, height: 744 }) : null]);
  return (session: string): string[] => {
    const folder = join(n.notes, session, `${d.shape}-${Date.now()}`);
    mkdirSync(folder, { recursive: true });
    const about = { name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea }, how: 'The .mp4 or .webm is the video with its sound, sound.wav all sound together, and each track-….wav one track by itself, as loud as it is in the whole. tracks.json says what is on each track and when, in seconds.' };
    const all: [string, string | Buffer][] = [['tracks.json', reel], ['about.json', JSON.stringify(about, null, 2)], ...(sheet ? [['moments.png', sheet.toPNG()] as [string, Buffer]] : []), ...made.filter((m) => /^[\w-]{1,60}\.(mp4|webm|wav)$/.test(m.name)).map((m): [string, Buffer] => [m.name, Buffer.from(m.bytes)])];
    return all.map(([name, what]) => { writeFileSync(join(folder, name), what); return join(folder, name); });
  };
}

async function makeFilesOf(n: Needs, id: string, version: string, made: ReelFile[] = []) {
  const d = n.studio.get(id), v = n.studio.version(id, version);
  if (d.shape === 'scene') return sceneFilesOf(n, d, v);
  if (d.shape === 'sprite') return spriteFilesOf(n, d, v);
  if (d.shape === 'video' || d.shape === 'music') return reelFilesOf(n, d, v, made);
  const [html, [browser, phone]] = await Promise.all([n.studio.html(id, version), photograph(id, version, d.shape, sizesOf(d))]);
  const beside = await Promise.all([...new Set([...html.matchAll(/\ba\/([\da-f]{16}\.\w+)/g)].map((m) => m[1]!))].map(async (name) => ({ name, bytes: await n.studio.kept(id, name).then((k) => k.bytes, () => null) })));
  return (session: string): string[] => {
    const folder = join(n.notes, session);
    mkdirSync(folder, { recursive: true });
    const at = join(folder, `drawing-${Date.now()}`);
    writeFileSync(`${at}.html`, alone(html));
    writeFileSync(`${at}-about.json`, JSON.stringify({ name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea } }, null, 2));
    // its pictures and letters, where the page looks for them
    for (const { name, bytes } of beside) if (bytes) { mkdirSync(join(folder, 'a'), { recursive: true }); writeFileSync(join(folder, 'a', name), bytes); }
    const files = [`${at}.html`, `${at}-about.json`];
    for (const [name, picture] of [['browser', browser], ['phone', phone]] as const) if (picture && !picture.isEmpty()) { writeFileSync(`${at}-${name}.png`, picture.toPNG()); files.push(`${at}-${name}.png`); }
    return files;
  };
}

function registerStudioCore(handle: Handle, n: Needs): void {
  const { studio, models, kept, likes, wantedShelf, known, family, needed, drop } = n;
  handle('studio', (project: string) => studio.list(known(project)));
  handle('studio-game', async (project: string) => {
    const parts = [known(project), ...(await family(project).catch(() => [])).flatMap((l) => l.path ?? [])];
    return (await Promise.all([...new Set(parts)].map((p) => (n.isGame ?? isForGame)(p).catch(() => false)))).includes(true);
  });
  handle('studio-make', (project: string, shape: Shape, words: string, style?: Style, own?: string) => (shape === 'own' ? studio.make(known(project), 'own', String(words), undefined, undefined, undefined, wantedShelf.kinds.find((k) => k.id === own))
    : studio.make(known(project), (['post', 'story', 'banner', 'scene', 'sprite', 'video', 'music'] as const).find((s) => s === shape) ?? 'screen', String(words), undefined, undefined, STYLES.find((s) => s === style))));
  handle('studio-models', (words: string, from?: From, what?: string) => models.find(String(words), what === 'surface' ? 'surface' : 'model', FROM.find((f) => f === from)));
  handle('studio-show', (id: string, jpg: Uint8Array) => {
    studio.get(id);
    if (!(jpg instanceof Uint8Array) || jpg[0] !== 0xff || jpg[1] !== 0xd8 || jpg.length > 12 << 20) throw Error('This picture can’t be shown here.');
    return studio.keep(id, Buffer.from(jpg), 'jpg');
  });
  handle('studio-kept', () => kept.list());
  handle('studio-keep', (scene: string, what: string, key: string) => { kept.add(readScene(String(scene)), what === 'material' ? 'material' : 'thing', String(key)); return kept.list(); });
  handle('studio-unkeep', (id: string) => { kept.drop(String(id)); return kept.list(); });
  handle('studio-again', (id: string, version: string, words: string, three: boolean) => studio.again(id, version, String(words), three === true));
  handle('studio-others', async (id: string, why: string) => {
    const d = studio.get(id), wrong = String(why ?? '').trim().slice(0, 1000);
    await studio.none(id, wrong);
    likes.turnedDown(d, wrong);
  });
  handle('studio-redo', (id: string) => studio.redo(id));
  handle('studio-stop', (id: string) => studio.stop(id));
  handle('studio-drop', (id: string) => { const why = needed(id); if (why) throw Error(why); drop(id); });
  handle('studio-note', (id: string, note: Omit<Note, 'id'>) => studio.note(id, note));
  handle('studio-unnote', (id: string, note: string) => studio.unnote(id, note));
  handle('studio-read', (id: string, version: string) => studio.html(id, version));
  handle('studio-edit', (id: string, version: string, html: string, stamp?: number) => studio.edit(id, version, html, stamp));
  handle('studio-undo', (id: string, version: string) => studio.undo(id, version));
}

function registerStudioMedia(handle: Handle, n: Needs): void {
  const { studio, took, win, live, wanted, store, known } = n;
  handle('studio-save', async (id: string, version: string, how: { phone: boolean; dark: boolean; view?: string }) => {
    const d = studio.get(id), { name, shape } = d;
    const view = shape === 'scene' ? readView(how.view) : null;
    const w = win(), to = w && await dialog.showSaveDialog(w, { title: 'Save as a picture', defaultPath: `${fileName(name)}.png`, filters: [{ name: 'Picture', extensions: ['png'] }] });
    if (!to || to.canceled || !to.filePath) return null;
    const saved = `${basename(to.filePath)}, in ${basename(dirname(to.filePath)) || dirname(to.filePath)}`;
    if (shape === 'sprite') { writeFileSync(to.filePath, sheetPng(await studio.html(id, version))); return saved; }
    writeFileSync(to.filePath, (await photograph(id, version, shape, [sizesOf(d).find((s) => how.phone && s.phone) ?? sizesOf(d)[0]!], how.dark === true, view ? viewText(view) : ''))[0]!.toPNG());
    // a picture to share is never built: saving it is the choice
    if (likeKind(shape) === 'picture') took(d, version);
    return saved;
  });
  handle('studio-copy', (project: string) => {
    const from = known(project), appLive = live(), at = wanted();
    if (!appLive || !at || (at !== from && store().sessions.find((s) => s.id === at)?.project !== from)) throw Error('Open your app first.');
    return studio.copy(from, (keep) => appLive.still(keep));
  });
  handle('studio-photo', async (id: string) => {
    studio.get(id);
    const w = win(), picked = w && await dialog.showOpenDialog(w, { title: 'Choose a picture', properties: ['openFile'], filters: [{ name: 'Picture', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] }] });
    const file = picked && !picked.canceled ? picked.filePaths[0] : undefined;
    if (!file) return null;
    if ((await stat(file)).size > 12 << 20) throw Error('This picture is too big. Take one under 12 MB.');
    return studio.keep(id, await readFile(file), extname(file).slice(1).toLowerCase().replace('jpeg', 'jpg'));
  });
  handle('studio-film', (id: string, version: string, how: { phone: boolean; dark: boolean }) => {
    const sizes = sizesOf(studio.get(id));
    studio.version(id, version);
    return film(id, version, sizes.find((s) => how.phone && s.phone) ?? sizes[0]!, how.dark === true, (done) => win()?.webContents.send('film', done));
  });
  handle('studio-film-keep', async (id: string, bytes: Uint8Array, kind: 'mp4' | 'webm' | 'wav', version?: string) => {
    const ext = (['mp4', 'wav'] as const).find((x) => x === kind) ?? 'webm', sound = ext === 'wav';
    const w = win(), to = w && await dialog.showSaveDialog(w, { title: sound ? 'Save as a sound' : 'Save as a film', defaultPath: `${fileName(studio.get(id).name)}.${ext}`, filters: [{ name: sound ? 'Sound' : 'Film', extensions: [ext] }] });
    if (!to || to.canceled || !to.filePath) return false;
    await writeFile(to.filePath, bytes);
    const d = studio.get(id);
    if (version && (d.shape === 'video' || d.shape === 'music')) took(d, String(version));
    return true;
  });
  handle('studio-frames', async (id: string, version: string, from: number, to: number, perSecond: number) => {
    const { frame } = readReel(await studio.html(id, version)), many = Number(perSecond) === 60 ? 60 : 30;
    if (!frame) throw Error('This is only music.');
    const at = Math.max(0, Math.floor(Number(from)) || 0);
    return reelFrames(id, version, FRAMES[frame], at, Math.min(Math.floor(Number(to)) || 0, at + 120, LONGEST * many), many);
  });
  handle('studio-bring', (id: string, bytes: Uint8Array, name: string) => {
    studio.get(id);
    if (bytes.byteLength > 300 << 20) throw Error('This file is too big. Take one under 300 MB.');
    return studio.keep(id, Buffer.from(bytes), extname(String(name)).slice(1).toLowerCase().replace('jpeg', 'jpg'));
  });
}

/** Studio IPC handlers and drawing-to-session file export helper. */
export function handleStudio(handle: Handle, n: Needs): { filesOf: (id: string, version: string, made?: ReelFile[]) => Promise<(session: string) => string[]> } {
  registerStudioCore(handle, n);
  registerStudioMedia(handle, n);
  /** A drawing as files the agent of a session can read. */
  const filesOf = (id: string, version: string, made: ReelFile[] = []) => makeFilesOf(n, id, version, made);
  handle('studio-build', async (id: string, version: string, made?: ReelFile[]) => {
    await n.studio.enough(id, version);
    const d = n.studio.get(id), files = await filesOf(id, version, Array.isArray(made) ? made : []);
    n.took(d, version);
    if (d.shape === 'video' || d.shape === 'music') {
      const words = `/work Put the ${d.shape} I made in the studio and picked in my project, where it belongs. Use the files as they are.`;
      return n.start(d.project, words, null, `Use: ${d.name}`, (session) => withDrawing(words, files(session)));
    }
    if (isPicture(d.shape)) {
      const busy = workNow(n.store().sessions, d.project), given = (to: string) => withDrawing(USE_PICTURE, files(to));
      if (!busy) return n.start(d.project, `/work ${USE_PICTURE}`, null, `Use: ${d.name}`, (to) => `/work ${given(to)}`);
      await n.say(busy.id, given(busy.id));
      return busy.id;
    }
    // its name can come from a page, so it stands in the file and not in the person's words
    const words = d.shape === 'sprite' ? `/work Put the sprite I made in the studio and picked in my game, with its movements. It is the design to follow, ${NO_OTHERS}`
      : `/work Build the ${d.shape === 'scene' ? '3D scene I made' : d.shape === 'own' ? 'drawing I made' : 'screen I drew'} in the studio and picked. It is the design to follow, ${NO_OTHERS}`;
    return n.start(d.project, words, null, `Build: ${d.name}`, (session) => withDrawing(words, files(session)));
  });
  handle('studio-taste', async (id: string, version: string) => {
    const d = n.studio.get(id), files = await filesOf(id, version);
    n.took(d, version);
    const words = '/work Make the look of the drawing I picked my style. Take its colours, letters, sizes and corners into my style sheet and docs/STYLE.md, with a taste line. Show me first which screens it changes.';
    return n.start(d.project, words, null, `My style: ${d.name}`, (session) => withDrawing(words, files(session)));
  });
  return { filesOf };
}
