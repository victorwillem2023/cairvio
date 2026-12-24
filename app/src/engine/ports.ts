import { createServer } from 'node:net';

/** Every browser refuses to open these, and so does Node (the "bad ports" of the Fetch standard, from 1024 up). Windows can hand them out. */
const REFUSED = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
export const opens = (port: number) => !REFUSED.has(port);

/** A port that nothing listens on now, and that a browser opens. */
export async function freePort(host?: string, give = given): Promise<number> {
  for (;;) { const port = await give(host); if (opens(port)) return port; }
}
const given = (host?: string) => new Promise<number>((done, fail) => {
  const s = createServer().once('error', fail);
  s.listen(0, host, () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});
