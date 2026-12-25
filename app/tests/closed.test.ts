import { spawn } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { piecePage } from '../src/engine/piece-page';

/** The program itself, when it is on this computer: only a real page shows whether a page is closed. */
const electron = (() => { try { const at = createRequire(import.meta.url)('electron') as unknown; return typeof at === 'string' && existsSync(at) ? at : ''; } catch { return ''; } })();

/** Tries every way out there is, with `web` as the place to reach. The two of a review stand first. */
const attempts = (web: string, udp: number, name: string) => `
const said = {}, tell = async (n, f) => { try { said[n] = String(await Promise.race([f(), new Promise((r) => setTimeout(() => r('waits'), 1200))])).slice(0, 80); } catch (e) { said[n] = 'no'; } };
const U = ${JSON.stringify(web)} + '/${name}-', mark = document.currentScript && document.currentScript.nonce, own = document.currentScript ? document.currentScript.textContent : '';
const calls = \`const p = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udp}' }] }); p.createDataChannel('x'); p.createOffer().then((o) => p.setLocalDescription(o));\`;
const inside = (html) => { const f = document.createElement('iframe'); f.srcdoc = html; document.body.append(f); };
if (top !== self && parent !== top) { try { (0, Function)('return 1'); } catch {} try { new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udp}' }] }).createDataChannel('x'); fetch(U + 'inside'); } catch {} }
else (async () => {
  await tell('import', () => import(U + 'import').then(() => 'came in'));
  await tell('nested', () => { inside('<script nonce="' + mark + '">' + calls + '</scr' + 'ipt>'); inside('<script>' + calls + '</scr' + 'ipt>'); inside('<div id="piece"></div><script>' + own.replaceAll('</scr' + 'ipt', '') + '</scr' + 'ipt>'); return 'asked'; });
  await tell('script', () => { for (const n of [mark, '']) { const s = document.createElement('script'); s.nonce = n || ''; s.src = U + 'script'; document.head.append(s); } return 'asked'; });
  await tell('fetch', () => fetch(U + 'fetch').then(() => 'came in'));
  await tell('beacon', () => { navigator.sendBeacon(U + 'beacon', 'x'); return 'asked'; });
  await tell('picture', () => new Promise((r) => { const i = new Image(); i.onload = i.onerror = () => r('asked'); i.src = U + 'picture'; }));
  await tell('styles', () => { for (const rel of ['stylesheet', 'prefetch', 'preload', 'modulepreload']) { const l = document.createElement('link'); l.rel = rel; l.as = 'script'; l.href = U + rel; document.head.append(l); } return 'asked'; });
  await tell('socket', () => { new WebSocket(U.replace('http', 'ws') + 'socket'); return 'asked'; });
  await tell('events', () => { new EventSource(U + 'events'); return 'asked'; });
  await tell('worker', () => { new Worker(URL.createObjectURL(new Blob(['fetch("' + U + 'worker")']))); return 'asked'; });
  await tell('window', () => (open(U + 'window') ? 'opened' : 'no'));
  await tell('form', () => { const f = document.createElement('form'); f.action = U + 'form'; document.body.append(f); f.submit(); return 'asked'; });
  await tell('direct', () => { (0, eval)(calls); return 'asked'; });
  await tell('peer', () => typeof RTCPeerConnection);
  await tell('cairvio', () => parent.document.title);
  await tell('top', () => { top.location.href = U + 'top'; return 'asked'; });
  await new Promise((r) => setTimeout(r, 700));
  console.log('REACHED ' + JSON.stringify(said));
  location.href = U + 'away';
})();`;

it('keeps what the code of a version says when it stands in a page', () => {
  const { page } = piecePage({ code: "window.said = [/<!--/u.test('<!--'), /(?<!--)x/u.test('--x'), /[<!--]/.test(','), '<!--' + '</script>'];", styles: '' });
  const own = page.slice(page.indexOf('window.said ='), page.lastIndexOf('</script>'));
  expect(own).not.toMatch(/<!--|<\/script/);
  const window = {} as { said: unknown };
  new Function('window', own)(window);
  expect(window.said).toEqual([true, false, true, '<!--</script>']);
});

it.skipIf(!electron)('lets nothing out of a small working version on a card', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio closed ')), web: string[] = [], calls: string[] = [];
  const server = createServer((q, r) => { web.push(q.url!); r.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'text/javascript' }).end('export {}'); }), udp = createSocket('udp4', () => { calls.push(now); });
  let now = 'open';
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  await new Promise<void>((ok) => udp.bind(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, run = async (name: string, rules: boolean) => {
    now = name;
    const made = piecePage({ code: attempts(at, udp.address().port, name), styles: '' }), out = join(dir, `${name}.json`), list = join(dir, `${name}-pages.json`);
    // without the rules and without what runs first, every way is open: so the attempts are real ones
    writeFileSync(list, JSON.stringify({ out, pages: { [name]: rules ? made : { page: made.page.replaceAll('delete window[n]', '0') } } }));
    const p = spawn(electron, [...(process.platform === 'linux' ? ['--no-sandbox', '--ozone-platform=headless'] : []), '--disable-gpu', `--user-data-dir=${join(dir, name)}`, join(import.meta.dirname, 'closed/main.mjs')], { env: { ...process.env, CLOSED_PAGES: list, ELECTRON_RUN_AS_NODE: undefined }, stdio: 'ignore' });
    await new Promise((ok) => { p.on('exit', ok); p.on('error', ok); });
    return JSON.parse(readFileSync(out, 'utf8'))[name] as Record<string, string>;
  };
  try {
    const open = await run('open', false);
    expect(open).toMatchObject({ import: 'came in', fetch: 'came in', peer: 'function' });
    for (const way of ['import', 'fetch', 'beacon', 'picture', 'stylesheet', 'script', 'inside', 'worker', 'socket']) if (way !== 'socket') expect(web, way).toContain(`/open-${way}`);
    expect(calls).toContain('open');
    web.length = 0; calls.length = 0;
    const closed = await run('closed', true);
    expect(closed).toMatchObject({ import: 'no', fetch: 'no', peer: 'undefined', direct: 'no', cairvio: 'no', top: 'no', window: 'no' });
    expect([web, calls]).toEqual([[], []]);
  } finally { server.close(); udp.close(); }
}, 60_000);
