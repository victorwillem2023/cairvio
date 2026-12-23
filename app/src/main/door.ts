import { net, type BrowserWindow } from 'electron';
import { pack, unpack } from '../shared/pack';
import { DRAWING } from './easel';

export type Knock = { id: number; name: string; args: unknown[] } | { id: number; drawing: string };

/**
 * The door of a live copy of Cairvio (beside/run.mjs): its page stands in another Cairvio, so what the page asks comes in from the
 * program that started this one, not from a window here. It is there only in practice, so nothing real can be reached through it, and
 * it is no port: only the program that started this one can knock.
 */
export class Door {
  private readonly runs = new Map<string, (...args: never[]) => unknown>();
  constructor() { process.on('message', (m) => { if (typeof m === 'string') void this.answer(unpack(m) as Knock); }); }

  on(name: string, run: (...args: never[]) => unknown) { this.runs.set(name, run); }

  /** From here on, news for this window goes to the page that stands elsewhere. */
  join(win: BrowserWindow) {
    win.webContents.send = (name: string, value: unknown) => this.tell({ name, value });
    this.tell({ ready: true });
  }

  private tell(what: unknown) { process.send?.(pack(what)); }

  private async answer(k: Knock) {
    try {
      if ('drawing' in k) {
        const r = await net.fetch(`${DRAWING}://${k.drawing}`);
        this.tell({ id: k.id, value: { status: r.status, headers: Object.fromEntries(r.headers), body: new Uint8Array(await r.arrayBuffer()) } });
        return;
      }
      const run = this.runs.get(k.name);
      // a terminal of the person's own is no practice
      if (!run || k.name === 'terminal') throw Error('The live copy can’t do this.');
      this.tell({ id: k.id, value: await run(...(k.args as never[])) });
    } catch (e) { this.tell({ id: k.id, error: e instanceof Error ? e.message : String(e) }); }
  }
}
