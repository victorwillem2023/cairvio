import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { gameOf } from '../shared/starting';
import type { Advised, Start } from '../shared/types';
import { git, mainOf } from './changes';
import { HOOK, HOOK_WORDS } from './inside';
import { withBrief } from './pointed';
import { filesAt, isApp } from './shape';

/**
 * Whether the app the person makes would gain from a debug menu, and from telling Cairvio what goes on inside it. Read from the code
 * on main; no agent looks. Only for an app with a screen that can open here, once there is something in it to look into.
 */
const SCREEN = /\.(?:[jt]sx|vue|svelte)$/;
const SCREENS = /^(?:react-dom|preact|vue|svelte|solid-js|lit|@angular\/core|astro|next|nuxt)$/;
const ENGINES = /^(?:phaser|pixi\.js|babylonjs|@babylonjs\/core|excalibur|kaplay|kaboom|playcanvas|melonjs|matter-js|planck|@dimforge\/rapier.*|@react-three\/rapier)$/;
/** What Godot, Unity and Unreal keep of a game. Deeper, or under one of these names, it is an example that came with something else. */
const ENGINE_PROJECT = /^(?:(?:apps|games)\/)?(?!(?:examples?|demos?|samples?|fixtures?|templates?|vendor|tests?|node_modules)\/)(?:[^/]+\/)?(?:project\.godot|ProjectSettings\/ProjectVersion\.txt|[^/]+\.uproject)$/i;
const STORES = /^(?:zustand|redux|@reduxjs\/toolkit|mobx|jotai|pinia|vuex|xstate|valtio|nanostores)$/;
/** Its window isn't a page that can open here. */
const ELSEWHERE = /^(?:react-native|expo|electron|@tauri-apps\/api)$/;
/** Tools that are a debug menu already. */
const TOOLS = /^(?:leva|lil-gui|dat\.gui|tweakpane|eruda|vconsole)$/;
/** A part called after one. A file named only "debug" is most often about logging. */
const MENU = /(?:debug|dev|cheat|inspector)[-_]?(?:panel|menu|overlay|drawer|hud|toolbar)|dev[-_]?tools?(?:panel|menu|bar)/i;
const DRAWS = /\.getContext\(\s*['"`](?:2d|webgl2?|webgpu)/;
const PLAYS = /\b(?:player|enem(?:y|ies)|score|gameOver|levels?|spawn\w*|hitbox)\b/i;
/** What only a game has: a score and levels also stand in an app that rates routes. */
const GAME = /(?:enem(?:y|ies)|game_?over|\bhitbox\w*|\brespawn\w*|\bplayer(?:\.(?:x|y|vel\w*|v[xy]|hp|health|lives)|[XY]|Pos|Speed))\b|\bspawn(?:Wave|Coin|Boss|Mob|Monster)/i;
const HOLDS = /\b(?:useState|useReducer|createSlice|createStore|defineStore|signal|reactive|ref|atom|writable)\s*[(<]|\$state\b/g;

interface Package { scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
const parse = (text: string): Package => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v ? v as Package : {}; } catch { return {}; } };

export interface Looked { game: boolean; states: number; screens: number; files: number; lines: number; menu: boolean; hook: boolean; opens: boolean; where: string[] }

/** What the code says about it. */
export function look(files: Map<string, string>): Looked {
  const packages = [...files].filter(([f]) => /(?:^|\/)package\.json$/.test(f)).map(([, t]) => parse(t));
  const uses = (which: RegExp) => packages.some((p) => Object.keys({ ...p.dependencies, ...p.devDependencies }).some((n) => which.test(n)));
  const code = [...files].filter(([f]) => isApp(f));
  const page = [...files.keys()].some((f) => /(?:^|\/)index\.html$/.test(f));
  const held = code.map(([f, t]) => [f, t.match(HOLDS)?.length ?? 0] as const).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const plays = code.filter(([f, t]) => PLAYS.test(f) || PLAYS.test(t)).length;
  return {
    game: uses(ENGINES) || (plays >= 2 && code.some(([f, t]) => GAME.test(f) || GAME.test(t)) && (uses(/^three$/) || code.some(([, t]) => DRAWS.test(t)))),
    states: held.reduce((n, [, k]) => n + k, 0) + (uses(STORES) ? 10 : 0),
    screens: code.filter(([f]) => SCREEN.test(f)).length, files: code.length, lines: code.reduce((n, [, t]) => n + t.split('\n').length, 0),
    menu: uses(TOOLS) || code.some(([f, t]) => MENU.test(f.split('/').at(-1)!) || /<\w*(?:Debug|Dev|Cheat)(?:Panel|Menu|Overlay|Drawer|Hud)\b/.test(t)),
    hook: code.some(([, t]) => t.includes(HOOK)),
    opens: (page || uses(SCREENS)) && !uses(ELSEWHERE) && (page || packages.some((p) => p.scripts?.dev || p.scripts?.start)),
    where: held.slice(0, 8).map(([f]) => f),
  };
}

/** A game and an app that keeps a lot in mind gain from it early; another app once it got big. */
const enough = (l: Looked) => (l.game || l.states >= 25 ? l.files >= 5 && l.lines >= 300 : l.files >= 25 && l.lines >= 2500);

/** At most one: the debug menu first, and with one there already only the line to Cairvio. The weight never grows, so "not now" holds. */
export function menusFor(l: Looked): Advised[] {
  if (!l.opens || l.hook || !enough(l)) return [];
  const what = l.game ? 'game' : 'app';
  const facts = [l.game ? 'It is a game' : `${l.screens || l.files} ${l.screens ? 'pieces of screen' : 'files'}`, ...(l.states ? [`${l.states} ${l.states === 1 ? 'thing' : 'things'} it keeps in mind`] : [])];
  const spots = l.where.length ? { spots: l.where } : {};
  return [l.menu ? {
    id: 'agent-menu', do: 'agent-menu', kind: 'menu', weight: 1, title: `Let your agent look inside your ${what}`, facts: [...facts, 'It has a debug menu already'],
    why: `You say what feels wrong while you use it, and your agent gets the picture and what your ${what} was doing at that moment. The switches of your debug menu then also stand beside it here.`, ...spots,
  } : {
    id: 'debug-menu', do: 'debug-menu', kind: 'menu', weight: 1, title: `Give your ${what} a debug menu`, facts: [...facts, 'No way yet to jump to a moment'],
    why: `${l.game ? 'Jump to any level, slow time down' : 'Jump to any screen, switch the internet off, make a list empty'}, and see what goes on inside. Your agent sees it too, so you only say what feels wrong. The people who use your ${what} never see it.`, ...spots,
  }];
}

export async function menusOf(project: string): Promise<Advised[]> {
  const want = (f: string) => isApp(f) || /(?:^|\/)(?:package\.json|index\.html)$/.test(f);
  return menusFor(look(await filesAt(project, `${await mainOf(project)}^{tree}`, want)));
}

/**
 * Whether what runs from this folder is a game, as its files are now: one that was started today has no commit yet. A small one can live
 * in one file, or in its page.
 */
export async function isGame(folder: string): Promise<boolean> {
  const here = (await git(folder, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])).split('\0');
  if (here.some((f) => ENGINE_PROJECT.test(f))) return true;
  const all = here
    .filter((f) => f && !/(?:^|\/)node_modules\//.test(f) && (isApp(f) || /(?:^|\/)package\.json$|\.html$/.test(f))).slice(0, 600);
  const files = new Map((await Promise.all([...new Set(all)].map(async (f): Promise<[string, string][]> => {
    const at = join(folder, f), size = (await stat(at).catch(() => null))?.size ?? Infinity;
    return size > 400_000 ? [] : [[f, await readFile(at, 'utf8').catch(() => '')]];
  }))).flat());
  if (look(files).game) return true;
  const own = [...files].filter(([f]) => !f.endsWith('.json')).map(([, t]) => t);
  return own.length <= 6 && own.some((t) => DRAWS.test(t) && PLAYS.test(t));
}

const WHAT = /^- \*\*What is it\?\*\* (.+)$/m;
/** The same, for a project that can still be only words: its own page says what it is. */
export async function isForGame(folder: string): Promise<boolean> {
  const page = await readFile(join(folder, 'docs', 'PRODUCT.md'), 'utf8').catch(() => '');
  const what = WHAT.exec(page)?.[1]?.trim();
  if (what) return /^(?:Not sure yet; for now: )?A game$/.test(what) || isGame(folder).catch(() => false);
  return /^>.*\b(?:games?|spel(?:letje)?)\b/im.test(page) || isGame(folder).catch(() => false);
}
/** Whether a project is a game, trusting its start record over PRODUCT.md's quote fallback. */
export async function projectIsGame(folder: string, start?: Start): Promise<boolean> {
  return start ? gameOf(start) || isGame(folder).catch(() => false) : isForGame(folder);
}

const AWAY = `It is for building only. Keep it out of the release build, so load it only behind the development flag of our build tool, and add a test that builds the release and fails when ${HOOK} is in it. Never put a password, a key or something personal of a user in it.`;
/** What the button says to the agent. Which files hold the state stands in the file with the measured numbers. */
export const MENU_STARTS: Record<'debug-menu' | 'agent-menu', string> = {
  'debug-menu': withBrief(`/work Build a debug menu into my app. Look first at what this app really has, and show me a plan with what you would put in it, in plain words.`, `I want to see what goes on inside, and get to any moment without playing or clicking all the way there.
- What it shows: only the state that explains what I see on the screen, a few things, and the last requests and errors.
- Switches: what can go wrong here, for example no internet, slow, an empty list, an error from the server. In a game also slower time, one step at a time, and what makes testing easier.
- Jumps: straight to the moments that are hard to reach, for example a level, the end, a full list, a first visit.
- A button that copies all of it as a short report.
- It opens with a key and with a small button in a corner, in the style of the app, and works on a phone.

${HOOK_WORDS}

${AWAY}`),
  'agent-menu': withBrief(`/work Connect the debug menu of my app with Cairvio, so you see what I see when I say that something feels wrong. Keep the menu as it is, use the same state and the same switches, and show me a plan first.`, `${HOOK_WORDS}

${AWAY}`),
};
export const MENU_TITLES: Partial<Record<Advised['do'], string>> = { 'debug-menu': 'Add a debug menu', 'agent-menu': 'Let my agent look inside my app' };
