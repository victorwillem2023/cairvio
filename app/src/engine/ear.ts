import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { Listened } from '../shared/sounds';

/** The script of the Music plugin asks Gemini, so an agent and the window mean the same ear and the same key. */
const BESIDE = `const { parentPort, workerData: { script, run, args } } = require('node:worker_threads');
import(script).then((all) => all[run](...args)).then((is) => parentPort.postMessage({ is })).catch((e) => parentPort.postMessage({ why: e.message }));`;

export function earOf(script: string) {
  const ask = <T>(run: 'canListen' | 'keepKey' | 'listenTo', ...args: string[]) => new Promise<T>((done, fail) => {
    const w = new Worker(BESIDE, { eval: true, workerData: { script: pathToFileURL(script).href, run, args } });
    w.once('message', (m: { is: T; why?: string }) => { if (m.why) fail(Error(m.why)); else done(m.is); void w.terminate(); });
    w.once('error', fail);
    w.once('exit', () => fail(Error('Gemini couldn’t listen.')));
  });
  return {
    can: () => ask<boolean>('canListen'),
    key: async (key: string) => { await ask('keepKey', key); return ask<boolean>('canListen'); },
    listen: (file: string, wish: string) => ask<Listened>('listenTo', file, wish),
  };
}
