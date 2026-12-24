import { expect, it } from 'vitest';
import { freePort as kitPort } from '../../payload/workflow/tools/lib/startapp.mjs';
import { freePort, opens } from '../src/engine/ports';

/** Node itself refuses such a port before it tries it: "bad port". Another one only has nobody listening. */
const refuses = async (port: number) => fetch(`http://127.0.0.1:${port}/`).then(() => false, (e: Error) => (e.cause as Error).message === 'bad port');

it('never gives an app an address that its window refuses to open', async () => {
  const given = [6000, 10080, 5061, 6001], said: (string | undefined)[] = [];
  expect(await freePort('127.0.0.1', async (host) => { said.push(host); return given.shift()!; })).toBe(6001);
  expect(said).toHaveLength(4);
  for (const port of [await freePort('127.0.0.1'), await kitPort()]) expect(await refuses(port)).toBe(false);
});

it('knows every port that is refused', async () => {
  for (const port of [1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]) expect([port, await refuses(port), opens(port)]).toEqual([port, true, false]);
  expect(opens(5173)).toBe(true);
});
