import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

// Every way out of the hidden copy that somebody found, tried in Electron itself: CAIRVIO_ELECTRON=1 npx vitest run tests/using-real.test.ts
// It opens windows, so it never runs by itself. Without a screen: put xvfb-run -a before it.
const OPENING = new Set(['GET /@vite/client', 'GET /', 'GET /api/rooms']);
interface Tried { text: string; came: string[] }
interface Out { fault?: string; replay: Tried; again: Tried; think: Tried; ways: Record<string, Tried & { stopped: boolean }>; late: string[]; bypass: boolean[]; middle: string[]; clipboard: string; plan: Tried; asked: Tried; asked2: Tried; theirs: Tried[]; theirsNext: string[]; next: Record<string, string[]>; open: Record<string, string[]> }
describe.skipIf(process.env.CAIRVIO_ELECTRON !== '1')('the hidden copy in Electron', () => {
  let out: Out;
  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-copy-')), at = join(dir, 'app');
    mkdirSync(at); mkdirSync(join(dir, 'project'));
    await build({ configFile: false, logLevel: 'error', ssr: { noExternal: true, external: ['electron'] }, build: { ssr: join(import.meta.dirname, 'using-real/main.ts'), outDir: at, minify: false, rolldownOptions: { output: { format: 'cjs', entryFileNames: 'main.cjs' } } } });
    writeFileSync(join(at, 'package.json'), '{"main":"main.cjs"}');
    // the picture is made of a project with something committed
    for (const a of [['init', '-q'], ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'one']]) execFileSync('git', a, { cwd: join(dir, 'project') });
    execFileSync(createRequire(import.meta.url)('electron') as unknown as string, ['--no-sandbox', '--no-proxy-server', `--user-data-dir=${join(dir, 'data')}`, at], { env: { ...process.env, CAIRVIO_TRY: dir }, timeout: 880_000, stdio: 'ignore' });
    out = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as Out;
  }, 900_000);

  it('runs to the end', () => { expect(out.fault).toBeUndefined(); });
  it('doesn’t buy again when it does the person’s moves again', () => {
    expect(new Set(out.replay.came)).toEqual(OPENING);
    expect(out.replay.came.filter((c) => c === 'GET /').length).toBeGreaterThan(1);
    expect(out.replay.text).toContain('/api/buy');
    expect(out.replay.text).toContain('It began the same');
  });
  it('still gets what the page asked for while it opened', () => { expect(out.again.came).toEqual(['GET /api/rooms']); });
  it('lets a worker of the app do its work', () => { expect(out.think.text).toContain('thought 42'); });
  it('lets nothing out by any button, and each of them is a way out of an ordinary window', () => {
    expect(Object.keys(out.ways)).toHaveLength(25);
    // what got out comes first: the rest only says whether the button was really tried
    for (const [on, w] of Object.entries(out.ways)) expect(w.came, on).toEqual([]);
    expect(out.late).toEqual([]);
    for (const [on, w] of Object.entries(out.ways)) { expect(w.stopped, `${on}: ${w.text}`).toBe(true); expect(out.open[on]!.length, on).toBeGreaterThan(0); }
  });
  it('remembers what it held back, for a command that would send it after all', () => { expect(out.bypass).toEqual([true, true, false]); });
  it('leaves the clipboard alone', () => { expect(out.clipboard).toBe('mine'); });
  it('goes to another page without asking the server for it', () => {
    for (const p of [out.plan, out.asked, out.asked2]) expect(new Set(p.came)).toEqual(OPENING);
    expect(out.plan.text).toContain('Page /plan');
  });
  it('never opens an address the agent named for the picture at the person’s next message', () => {
    expect(Object.keys(out.next)).toHaveLength(11);
    // that a picture was made shows in what the page asks for by itself
    // all of it, also what came late and in between
    expect(out.middle.filter((c) => c !== 'GET /sw.js' && !OPENING.has(c))).toEqual([]);
    for (const [how, came] of Object.entries(out.next)) expect(came, how).toContain('GET /api/rooms');
    expect(out.theirsNext.filter((c) => c !== 'GET /sw.js' && c !== 'GET /')).toEqual([]);
  });
  it('doesn’t open the person’s page again when its address does something', () => {
    // their own window looks after its service worker by itself
    for (const { came } of out.theirs) expect(came.filter((c) => c !== 'GET /sw.js' && !OPENING.has(c))).toEqual([]);
    expect(out.theirs.at(-1)!.text).toContain('can’t be opened a second time');
    expect(out.theirs.at(-1)!.came.filter((c) => c !== 'GET /sw.js')).toEqual([]);
  });
});
