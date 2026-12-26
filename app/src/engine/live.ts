import { readFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { join } from 'node:path';
import { folderOf } from './changes';
import { runNode } from './computer';
import { shouldIsolateData } from './worktree-env';
export { shouldIsolateData };

/** An address on this computer only. Anything else is not the app that was just built. */
export function localAddress(text: string): string | null {
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}

/** The address in Cairvio's "Open:" line, where the agent hands its work over to try. */
export function openLine(text: string): string | null {
  const said = /^[>*_\s-]*open:?[*_\s]*:?\s*[<[(`]*(https?:\/\/(?:\[[\da-f:]+\])?[^\s<>)\]`*]*)/im.exec(text)?.[1];
  return said ? localAddress(said.replace(/[.,;]+$/, '')) : null;
}

/** What `cairvio session --serve` prints once the app answers. */
export function servedAt(output: string): string | null {
  const said = /The dev server runs(?: already)?: (\S+)/.exec(output)?.[1];
  return said ? localAddress(said) : null;
}

/** Each session's folder has a port of its own in its .env. */
export async function addressOf(project: string, topic: string): Promise<string | null> {
  const folder = await folderOf(project, topic).catch(() => null);
  const env = folder ? await readFile(join(folder, '.env'), 'utf8').catch(() => '') : '';
  const port = /^PORT=(\d+)\s*$/m.exec(env)?.[1];
  return port ? `http://127.0.0.1:${port}/` : null;
}

export async function answers(url: string): Promise<boolean> {
  // any answer will do, so it asks for the start: the address itself can be one that does something by being asked for
  try { await fetch(new URL('/', url), { redirect: 'manual', signal: AbortSignal.timeout(2500) }); return true; } catch { return false; }
}

/** Whether anything still takes calls there. It asks for no page, so it can be asked often. */
export const listens = (url: string) => new Promise<boolean>((done) => {
  const { hostname, port, protocol } = new URL(url);
  const line = connect({ host: hostname.replace(/[[\]]/g, ''), port: Number(port) || (protocol === 'https:' ? 443 : 80), timeout: 2500 });
  for (const on of ['connect', 'error', 'timeout'] as const) line.once(on, () => { line.destroy(); done(on === 'connect'); });
});

/** Starts the session's app the way Cairvio does, so `--finish` stops it again. Its last words when it didn't work. */
export function serve(project: string, topic: string, program: string): Promise<{ url: string } | { why: string }> {
  const args = [program, 'session', '--serve', topic, '--no-ui-loop', ...(shouldIsolateData(project) ? ['--copy-data'] : [])];
  return new Promise((done) => {
    runNode(args, { cwd: project, timeout: 120_000, maxBuffer: 8 << 20 }, (_e, stdout, stderr) => {
      const url = servedAt(stdout ?? '');
      done(url ? { url } : { why: `${stderr}\n${stdout}`.trim().split('\n').slice(-12).join('\n') || 'It gave no reason.' });
    });
  });
}
