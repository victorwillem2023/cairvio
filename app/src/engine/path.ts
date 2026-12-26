import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { PathFacts, ToSend } from '../shared/path';
import type { Start } from '../shared/types';
import { gameOf } from '../shared/starting';
import { readCast } from './cast';
import { compassOf } from './compass';
import { godotIn } from './engine';
import { isForGame, isGame } from './menus';
import { soundsIn } from './sounds';
import { readTale } from './tale';
import { wayOf } from './workshop';

/** What only the program knows. `pages`: the pages that plugins bring to this project. */
export interface Around { start?: Start | undefined; cairvio: boolean; pages: string[]; ideas: number; built: number; drawn: number; played?: number }

const orNothing = <T>(read: () => T): T | null => { try { return read(); } catch { return null; } };

/** Where programs and tools put what somebody else can open without this project. */
const OUT = ['dist/windows', 'dist', 'game/dist/windows', 'release', 'out/make'], SENDS = /\.(?:exe|msi|dmg|appimage|apk|zip)$/i;
/** The newest file that can go to somebody else. Null: nothing was made for that yet. */
export function toSend(project: string): ToSend | null {
  const all = OUT.flatMap((folder) => (orNothing(() => readdirSync(join(project, folder), { withFileTypes: true })) ?? []).flatMap((e): ToSend[] => {
    // Godot puts a second program beside a game, that only shows its messages
    if (!e.isFile() || !SENDS.test(e.name) || /\.console\.exe$/i.test(e.name)) return [];
    const file = join(project, folder, e.name), is = orNothing(() => statSync(file));
    return is?.size ? [{ name: e.name, path: relative(project, file).replaceAll('\\', '/'), at: is.mtimeMs, size: is.size }] : [];
  }));
  return all.sort((a, b) => b.at - a.at)[0] ?? null;
}

/** How far a project is, from its own files. What can't be read counts as nothing there: the page of that part says what is wrong. */
export async function pathFacts(project: string, { start, cairvio, pages, ideas, built, drawn, played = 0 }: Around): Promise<PathFacts> {
  const on = (page: string) => pages.includes(page), lines = compassOf(project);
  const tale = on('story') ? orNothing(() => readTale(project)) : null, people = on('characters') ? orNothing(() => readCast(project))?.people ?? [] : [];
  const [game, heard] = await Promise.all([(start ? isGame(project) : isForGame(project)).catch(() => false), on('sounds') ? soundsIn(project).catch(() => null) : null]);
  const opens = existsSync(project) && wayOf(project) !== null, scenes = tale?.scenes ?? [], place = scenes.find((s) => s.place)?.place || scenes[0]?.title;
  const bare = people.find((m) => !m.look), send = toSend(project);
  return {
    game: game || (!!start && gameOf(start)), ours: !!start, cairvio, ideas, built, drawn, opens, ...(played ? { played } : {}),
    // every new project opens from its first minute, with nothing in it yet
    runs: (opens || godotIn(project) !== null) && (!start || built > 0 || !!start.quick?.end),
    lines: lines ? [lines.for, lines.good, lines.not].filter(Boolean).length : 0,
    scenes: scenes.length, ...(place ? { place } : {}), people: people.length, sheets: people.filter((m) => m.look).length, ...(bare ? { bare: bare.name } : {}),
    sounds: heard?.sounds.filter((s) => s.file).length ?? 0, silent: heard?.silent.length ?? 0, style: !!start?.taste, ...(send ? { send } : {}),
  };
}
