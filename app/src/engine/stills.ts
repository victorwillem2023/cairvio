import { createHash } from 'node:crypto';
import { readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';

const PICTURE = '.jpg';

/**
 * One still picture of each 3D scene, for the lists: a live one in each place takes a program of its own and much memory. It is made
 * when it is first asked for, one at a time, and kept beside the drawing until the scene changes.
 */
export class Stills {
  private last: Promise<unknown> = Promise.resolve();

  /** `file`: where a version is. `whole`: everything a scene is made of is on this computer, so its picture won't show boxes instead. */
  constructor(private readonly file: (id: string, version: string) => string, private readonly draw: (id: string, version: string, dark: boolean) => Promise<Buffer>, private readonly whole: (scene: string) => boolean) {}

  async of(id: string, version: string, dark: boolean): Promise<Buffer> {
    const scene = this.file(id, version), read = () => readFile(scene, 'utf8'), text = await read();
    // named after what is in the scene: a change by hand has no number that stays its own
    const every = `${basename(scene, extname(scene))}.${dark ? 'night' : 'day'}.`;
    const to = join(dirname(scene), `${every}${createHash('sha256').update(text).digest('hex').slice(0, 16)}${PICTURE}`);
    const kept = () => readFile(to).catch(() => null);
    return await kept() ?? this.next(async () => {
      const known = await kept();
      if (known) return known;
      const keep = this.whole(text), made = await this.draw(id, version, dark);
      // changed or thrown away meanwhile: this may be a picture of something else
      if (keep && await read().catch(() => null) === text) put(to, every, made);
      return made;
    });
  }

  private next(run: () => Promise<Buffer>): Promise<Buffer> {
    const mine = this.last.then(run);
    this.last = mine.catch(() => undefined);
    return mine;
  }
}

/** Takes the place of the picture from before a change. Without room for it, it is made again next time. */
function put(to: string, every: string, made: Buffer) {
  try {
    const folder = dirname(to);
    for (const f of readdirSync(folder)) if (f.startsWith(every) && f.endsWith(PICTURE)) rmSync(join(folder, f), { force: true });
    writeFileSync(`${to}.next`, made);
    renameSync(`${to}.next`, to);
  } catch { /* the list shows the one that was just made */ }
}
