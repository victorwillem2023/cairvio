import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { Band } from '../shared/sounds';

/** The script of the Music plugin does the work, so an agent and the window mean the same file. */
const BESIDE = `const { parentPort, workerData: { script, get } } = require('node:worker_threads');
import(script).then(async ({ getInstruments, instrumentsThere, instrumentList }) => { if (get) await getInstruments((far) => parentPort.postMessage({ far })); parentPort.postMessage({ there: instrumentsThere(), all: await instrumentList() }); })
  .catch((e) => parentPort.postMessage({ why: e.message }));`;

/** The recorded instruments on this computer. */
export function bandOf(script: string) {
  let is: Band = { there: false, all: [] }, getting: Promise<Band> | null = null;
  const ask = (get: boolean) => new Promise<Band>((done, fail) => {
    const w = new Worker(BESIDE, { eval: true, workerData: { script: pathToFileURL(script).href, get } });
    w.on('message', (m: { far?: number; there?: boolean; all?: Band['all']; why?: string }) => {
      if (m.far !== undefined) { is = { ...is, there: false, far: m.far }; return; }
      if (m.why) fail(Error(m.why)); else done(is = { there: m.there === true, all: m.all ?? [] });
      void w.terminate();
    });
    w.once('error', fail);
    w.once('exit', () => fail(Error('The recorded instruments couldn’t be fetched.')));
  });
  return {
    now: () => is,
    look: async (): Promise<Band> => (is.there || getting ? is : ask(false)),
    /** Asked twice, it is still fetched once. */
    get: () => (getting ??= ask(true).catch((e: unknown) => { is = { there: false, all: is.all }; throw e; }).finally(() => { getting = null; })),
  };
}
export type BandHere = ReturnType<typeof bandOf>;
