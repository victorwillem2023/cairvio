import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { bandOf } from '../engine/band';
import { earOf } from '../engine/ear';
import { bytesOf, fileOf, keepSounds, notesOf, putSound, renderer, rulesFrom, soundsIn, toJudged, toOffers, type SoundMaker } from '../engine/sounds';
import type { Offer, Song } from '../shared/sounds';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** The sounds of a game: files in the project that the person hears and picks here. `folder`: the Music plugin as Cairvio brings it. */
export function handleSounds(handle: Handle, { folder, maker, known, mayChange }: {
  folder: string; maker: (rules: () => string) => SoundMaker; known: (project: string) => string; mayChange: (project: string) => string;
}) {
  const script = join(folder, 'tune.mjs'), render = renderer(script);
  const band = bandOf(join(folder, 'instruments.mjs'));
  const ear = earOf(join(folder, 'listen.mjs'));
  const makes = maker(() => rulesFrom(readFileSync(join(dirname(script), 'SKILL.md'), 'utf8'), band.now().there));
  /** The same question twice at once is one question: it costs some of the person's plan. */
  const asked = new Map<string, Promise<Offer[]>>();

  /** One change at a time in a project: the next one looks at what this one made. */
  const last = new Map<string, Promise<unknown>>();
  const inTurn = <T>(project: string, run: () => Promise<T>): Promise<T> => { const now = (last.get(project) ?? Promise.resolve()).then(run, run); last.set(project, now); return now; };

  const wished = (wish: unknown) => String(wish ?? '').trim().slice(0, 1000);
  /** Measuring makes the sound once more, so it is only done once for the same notes. */
  const measured = new Map<string, Promise<string[]>>();
  const measure = (song: Song) => { const key = JSON.stringify(song), had = measured.get(key); if (had) return had; if (measured.size > 40) measured.clear(); const now = render(song).then((m) => m.says ?? []); measured.set(key, now); now.catch(() => measured.delete(key)); return now; };
  handle('sounds-ears', () => ear.all());
  handle('sounds-ear', (id: string) => ear.choose(String(id)));
  handle('sounds-ear-key', (id: string, key: string) => ear.key(String(id), String(key ?? '')));
  handle('sounds-listen', (project: string, name: string, wish: string, id: string) => ear.listen(fileOf(known(project), String(name)), wished(wish), String(id)));
  handle('sounds-measured', async (project: string, name: string) => { const song = notesOf(known(project), String(name)); return song ? measure(song) : []; });
  handle('sounds-judge', async (project: string, name: string, wish: string) => {
    const song = notesOf(known(project), String(name));
    if (!song) throw Error('There are no notes beside this sound to read.');
    return toJudged(await makes.judge(project, song, wished(wish), await measure(song).catch(() => [])));
  });
  handle('sounds-band', () => band.look());
  handle('sounds-band-get', () => band.get());
  handle('sounds', (project: string) => soundsIn(known(project)));
  handle('sounds-hear', (project: string, name: string) => bytesOf(known(project), String(name)));
  handle('sounds-three', (project: string, words: string, loop: boolean) => {
    const what = String(words ?? '').trim().slice(0, 1000), key = JSON.stringify([known(project), what, loop]);
    if (!what) throw Error('Say in a few words what you hear.');
    const now = asked.get(key) ?? (async () => { await band.look(); return toOffers(await makes.three(project, what, loop === true), loop === true, render); })().finally(() => asked.delete(key));
    asked.set(key, now);
    return now;
  });
  handle('sounds-keep', (project: string, name: string, song: Song) => inTurn(mayChange(project), async () => { await putSound(project, String(name), song, render); return soundsIn(project); }));
  handle('sounds-loud', (project: string, name: string, loud: number) => inTurn(mayChange(project), async () => { await putSound(project, String(name), Number(loud), render); return soundsIn(project); }));
  const leave = (project: string) => inTurn(mayChange(project), () => keepSounds(project, render));
  handle('sounds-leave', leave);
  return { leave };
}
