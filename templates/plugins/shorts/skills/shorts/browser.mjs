// A Chrome without a window, whose clock is moved by hand: each picture is exactly one step after the last, however busy the computer is.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { endsWithUs, goesWithUs, win } from './leave.mjs';

/** Runs in the page before the app does. Until __hold() all goes as usual; from then on time only passes in __step(ms). */
export const CLOCK = `(() => {
  if (window.__step) return;
  const real = { raf: requestAnimationFrame.bind(window), set: setTimeout.bind(window), clear: clearTimeout.bind(window), now: performance.now.bind(performance), Date };
  const start = Date.now() - real.now(), timers = new Map(), ours = new WeakSet();
  let held = false, now = 0, last = 1e9, frames = new Map(), pump = false;
  const time = () => held ? now : real.now(), day = () => Math.floor(start + time());
  const safe = (fn, ...a) => { try { fn(...a); } catch (e) { reportError(e); } };
  performance.now = time;
  window.Date = new Proxy(real.Date, {
    construct: (D, a, n) => Reflect.construct(D, a.length ? a : [day()], n),
    apply: () => new real.Date(day()).toString(),
    get: (D, k) => k === 'now' ? day : Reflect.get(D, k),
  });
  const fire = (id) => { const t = timers.get(id); if (!t) return; if (t.every === null) timers.delete(id); else { t.due += t.every; if (!held) arm(id, t); } safe(t.fn, ...t.args); };
  const arm = (id, t) => { t.real = real.set(() => { if (!held) fire(id); }, Math.max(0, t.due - real.now())); };
  const later = (repeats) => (fn, ms, ...args) => {
    const id = ++last, wait = Math.max(0, Number(ms) || 0), t = { fn: typeof fn === 'function' ? fn : () => (0, eval)(String(fn)), args, due: time() + wait, every: repeats ? Math.max(4, wait) : null };
    timers.set(id, t); if (!held) arm(id, t); return id;
  };
  const stop = (id) => { const t = timers.get(id); if (t) { real.clear(t.real); timers.delete(id); } else real.clear(id); };
  window.setTimeout = later(false); window.setInterval = later(true); window.clearTimeout = window.clearInterval = stop;
  const draw = (at) => { const q = frames; frames = new Map(); for (const fn of q.values()) safe(fn, at); };
  window.requestAnimationFrame = (fn) => { const id = ++last; frames.set(id, fn); if (!held && !pump) { pump = true; real.raf((at) => { pump = false; if (!held) draw(at); }); } return id; };
  window.cancelAnimationFrame = (id) => { frames.delete(id); };
  // an animation of the app itself: stopped here, and moved along with the clock
  const move = (ms) => { for (const a of document.getAnimations()) {
    if (a.timeline !== document.timeline || (!ours.has(a) && a.playState !== 'running')) continue;
    try {
      if (!ours.has(a)) { ours.add(a); a.pause(); }
      const to = (Number(a.currentTime) || 0) + ms * a.playbackRate, end = a.effect?.getComputedTiming().endTime ?? 0;
      if (to >= end || to < 0) { ours.delete(a); a.finish(); } else a.currentTime = to;
    } catch { ours.delete(a); }
  } };
  window.__hold = () => { if (held) return; now = real.now(); held = true; for (const t of timers.values()) real.clear(t.real); move(0); };
  window.__held = () => held;
  window.__step = (ms) => {
    if (!held) return;
    now += ms;
    for (const [id] of [...timers].filter(([, t]) => t.due <= now).sort((a, b) => a[1].due - b[1].due)) for (let n = 0; n < 50 && (timers.get(id)?.due ?? Infinity) <= now; n++) fire(id);
    draw(now); move(ms);
  };
})();`;

const LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.localhost)$/;
/** Only an app that runs on this computer is filmed: what is pressed in it is really pressed. */
export function localUrl(text) {
  let url;
  try { url = new URL(text); } catch { throw Error(`"${text}" is no address. Start the app and give its address, like http://localhost:5173.`); }
  if (!/^https?:$/.test(url.protocol) || !LOCAL.test(url.hostname)) throw Error(`Only an app on this computer can be filmed, and ${url.host || text} is somewhere else. Start a copy of it with example data.`);
  return url;
}

const HOST = /^(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
/** Nothing outside this computer can be reached, except the hosts that were named. */
export function hostRules(outside = []) {
  for (const h of outside) if (typeof h !== 'string' || !HOST.test(h)) throw Error(`"${h}" in outside is no host name, like tiles.example.com.`);
  return ['MAP * ~NOTFOUND', ...['localhost', '*.localhost', '127.0.0.1', '[::1]', ...outside].map(h => `EXCLUDE ${h}`)].join(' , ');
}

export function findBrowser(env = process.env, there = existsSync) {
  const at = (root, ...p) => (root ? [join(root, ...p)] : []);
  const known = [
    ...(env.CHROME_PATH ? [env.CHROME_PATH] : []),
    ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].flatMap(r => at(r, 'Google/Chrome/Application/chrome.exe')), ...at(env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ...(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).flatMap(d => ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].map(n => join(d, n))),
  ];
  const found = known.find(f => there(f));
  if (!found) throw Error('Chrome or Edge was not found. Install one, or put its path in CHROME_PATH.');
  return found;
}

/** `notice` gets a line for everything the owner should know: an error in the app, or a host that was out of reach. */
export async function openPage({ width, height, scale, phone = true, night = false, outside = [], notice = () => {} }) {
  const rules = hostRules(outside), exe = findBrowser(), profile = mkdtempSync(join(tmpdir(), 'cairvio-shorts-'));
  const forget = goesWithUs(profile), tidy = () => { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); forget(); };
  const child = endsWithUs(spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--hide-scrollbars', '--force-color-profile=srgb', '--no-proxy-server', `--host-resolver-rules=${rules}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: !win }));
  const ended = new Promise(ok => child.once('close', ok)), waiting = new Map();
  let ws, n = 0;
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      if (ws?.readyState === 1) ws.send(JSON.stringify({ id: ++n, method: 'Browser.close' })); else child.kill();
      const late = setTimeout(() => child.kill(), 5000); await ended; clearTimeout(late);
    }
    try { tidy(); } catch { /* Windows still holds a file; it is in the folder for temporary files */ }
  };
  try {
    const address = await new Promise((ok, fail) => {
      let said = '';
      const late = setTimeout(() => fail(Error('The browser did not start within 30 seconds.')), 30_000);
      child.stderr.on('data', d => { said = (said + d).slice(-4000); const m = /DevTools listening on (ws:\S+)/.exec(said); if (m) { clearTimeout(late); ok(m[1]); } });
      child.once('error', e => { clearTimeout(late); fail(e); });
      child.once('exit', () => { clearTimeout(late); fail(Error('The browser closed while it started.')); });
    });
    ws = new WebSocket(address);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = () => fail(Error('The browser could not be reached.')); });
    ws.onclose = () => { for (const w of waiting.values()) w.fail(Error('The browser closed.')); waiting.clear(); };
    const told = new Set(), once = line => { if (!told.has(line)) { told.add(line); notice(line); } }, asked = new Map(), on = {
      'Runtime.exceptionThrown': p => once(`The app gave an error: ${(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).split('\n')[0].slice(0, 200)}`),
      'Page.javascriptDialogOpening': p => { const leaves = p.type === 'beforeunload'; if (!leaves) once(`The app asked "${String(p.message).slice(0, 100)}" in a box of the browser, which can't be filmed. It was answered with no.`); void send('Page.handleJavaScriptDialog', { accept: leaves }).catch(() => {}); },
      // the app may also ask from a worker, which answers under a name of its own
      'Target.attachedToTarget': async ({ sessionId: own }) => { await call('Network.enable', {}, own).catch(() => {}); await call('Runtime.runIfWaitingForDebugger', {}, own).catch(() => {}); },
      'Network.requestWillBeSent': (p, who) => asked.set(`${who} ${p.requestId}`, p.request.url),
      'Network.loadingFinished': (p, who) => asked.delete(`${who} ${p.requestId}`),
      'Network.loadingFailed': (p, who) => { const key = `${who} ${p.requestId}`, url = asked.get(key); asked.delete(key); if (url && /NAME_NOT_RESOLVED/.test(p.errorText)) once(`The app wanted something from ${new URL(url).host}, which is closed off. If the video needs it, put that host in outside.`); },
    };
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.method) return on[m.method]?.(m.params, m.sessionId);
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id); clearTimeout(w.late);
      if (m.error) w.fail(Error(m.error.message)); else w.ok(m.result);
    };
    const call = (method, params = {}, sessionId) => new Promise((ok, fail) => {
      const id = ++n, late = setTimeout(() => { if (waiting.delete(id)) fail(Error(`The browser gave no answer to ${method} within a minute.`)); }, 60_000);
      waiting.set(id, { ok, fail, late }); ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => call(method, params, sessionId);
    await Promise.all(['Page', 'Runtime', 'Network', 'DOM'].map(d => send(`${d}.enable`)));
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    await send('Page.setBypassCSP', { enabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: phone, screenWidth: width, screenHeight: height });
    if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: night ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
    const run = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0]);
      return r.result.value;
    };
    const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    return {
      send, run, close, phone,
      async go(url) {
        const r = await send('Page.navigate', { url });
        if (r.errorText) throw Error(`Nothing answers at ${url}. Is the app running?`);
        for (const end = Date.now() + 60_000; ; await pause(40)) {
          if (await run("document.readyState === 'complete' && location.href !== 'about:blank'").catch(() => false)) break;
          if (Date.now() > end) throw Error(`${url} did not finish loading within a minute.`);
        }
        await run('document.fonts.ready.then(() => 1)');
      },
      /** `part`: only that part of the screen, as x, y, width, height and scale. */
      shot: async (format = 'jpeg', part = null) => {
        const [left, top] = part ? await run('[scrollX, scrollY]') : [];
        const { data } = await send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: 95 } : {}), ...(part ? { clip: { ...part, x: part.x + left, y: part.y + top } } : {}) });
        return Buffer.from(data, 'base64');
      },
      /** `what`: press, move or let go. On a phone it is a finger, which does nothing while it isn't down. */
      hand: (what, x, y, down) => phone ? (what === 'move' && !down ? null : touch({ press: 'touchStart', move: 'touchMove', letGo: 'touchEnd' }[what], x, y))
        : send('Input.dispatchMouseEvent', { type: { press: 'mousePressed', move: 'mouseMoved', letGo: 'mouseReleased' }[what], x, y, button: down || what !== 'move' ? 'left' : 'none', buttons: down ? 1 : 0, clickCount: what === 'move' ? 0 : 1 }),
    };
  } catch (e) { await close(); throw e; }
}
