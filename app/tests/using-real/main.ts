import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, clipboard } from 'electron';
import { inTurn } from '../../src/engine/changes';
import { LiveApp } from '../../src/main/live';
import { handleSeen } from '../../src/main/seen';
import { handleUsing } from '../../src/main/using';
import type { SessionInfo } from '../../src/shared/types';
import { shop } from './server';

// Runs in Electron itself. Writes down what got out of the copy, and what gets out of an ordinary window by the same buttons.
const dir = process.env.CAIRVIO_TRY!, project = join(dir, 'project'), rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Each button, what arrives when it works, and what shows in the copy that it was tried there and stopped. */
const HELD = /held back\)/, WAYS: Record<string, [RegExp, RegExp]> = {
  Buy: [/\/api\/buy/, HELD], Plain: [/\/api\/x/, HELD], Store: [/\/archive/, HELD], All: [/\/removeall/, HELD], Keep: [/\/save\?/, HELD], Json: [/drop\.json/, HELD], File: [/save\.js/, HELD], Head: [/^HEAD/, HELD], Post: [/^POST \/api\/post/, HELD],
  Beacon: [/beacon/, HELD], Image: [/\/api\/image/, HELD], Frame: [/\/api\/frame/, HELD], Events: [/\/api\/events/, HELD], Window: [/\/api\/window/, HELD], Line: [/ws-page/, HELD], Worker: [/ws-worker/, HELD],
  Shared: [/ws-shared/, /SharedWorker is not/], Service: [/ws-service/, /reading 'register'/], Transport: [/UDP/, /WebTransport is not/], Deep: [/UDP/, /deep: WebTransport is not/], Nested: [/UDP/, /nested: WebTransport is not/],
  Form: [/\/api\/form/, HELD], Jump: [/\/api\/jump/, HELD], Bin: [/confirm=1/, HELD], Go: [/\/do\?/, HELD],
};
app.on('window-all-closed', () => undefined);
void app.whenReady().then(async () => {
  const out: Record<string, unknown> = {};
  try {
    const { url, came } = await shop(), win = new BrowserWindow({ width: 1400, height: 900, show: true });
    await win.loadURL('about:blank');
    const live = new LiveApp(win, () => undefined);
    live.put({ x: 0, y: 0, width: 900, height: 700 } as never);
    await live.open(url, project, join(dir, 'notes'));
    const web = live.web!, info = { id: 's1', project, agent: 'claude', beside: { folder: project } } as unknown as SessionInfo;
    await rest(1200);
    const press = async (words: string) => {
      const [x, y] = await web.executeJavaScript(`(() => { const r = [...document.querySelectorAll('button, a, #turn')].find((e) => e.textContent === ${JSON.stringify(words)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`) as [number, number], z = web.getZoomFactor(), at = { x: Math.round(x * z), y: Math.round(y * z), button: 'left' as const, clickCount: 1 };
      web.sendInputEvent({ type: 'mouseMove', ...at }); web.sendInputEvent({ type: 'mouseDown', ...at }); web.sendInputEvent({ type: 'mouseUp', ...at });
      await rest(500);
    };
    // the real way to the picture that is made with the person's next message, in a hidden window with their sign-in
    let handed: string | undefined, beside: LiveApp | null = live;
    const seen = handleSeen({
      shop: { url: () => (handed ? null : url), holds: async () => true, since: () => undefined, olderThan: () => false, stop: () => undefined, said: () => '' } as never, demo: true, keep: join(dir, 'seen'), notes: join(dir, 'notes'),
      live: () => beside, handed: () => handed, settled: async () => undefined, waking: () => undefined, isGame: async () => false, mayChange: (p) => p,
    });
    /** Waits until something is so, as long as a slow computer needs, and then a moment for what comes after it. */
    const until = async (so: () => boolean, ms = 60_000) => { for (const from = Date.now(); !so() && Date.now() - from < ms;) await rest(100); await rest(1500); };
    /** The person says something. `sign`: what arrives once the picture is being made, or once it was decided that there is none. */
    const says = async (sign: string) => {
      // the looks at the project's files go one by one, and each use before this left one behind
      await inTurn(project, async () => undefined);
      const from = came.length;
      seen.see.before(info, handed ? { url: handed } : {}); await until(() => came.slice(from).includes(sign));
      return came.slice(from);
    };
    const using = handleUsing((() => undefined) as never, { info: () => info, live: () => live, sure: () => true, seated: () => false, address: async () => url, said: () => '', folder: async () => project, isGame: async () => false, looked: (_id, way) => seen.looked(info, undefined, way), busy: () => false, keep: join(dir, 'keep'), door: join(dir, 'door') });
    const tools = (using.extra(info).mcpServers as unknown as { cairvio: { instance: { _registeredTools: Record<string, { handler: (a: object, b: object) => Promise<{ content: { text?: string }[] }> }> } } }).cairvio.instance._registeredTools;
    const use = async (a: object) => { const from = came.length, r = await tools.use!.handler(a, {}); await rest(700); return { text: r.content[0]!.text ?? '', came: came.slice(from) }; };
    await clipboard.writeText('mine');
    // the person buys once and turns something, so the copy has to do both again
    await press('Buy'); await press('0');
    out.replay = await use({ steps: [] });
    out.again = await use({ steps: [{ do: 'press', on: 'Again' }], go_on: true });
    out.think = await use({ steps: [{ do: 'press', on: 'Think' }], go_on: true });
    const ways: Record<string, unknown> = out.ways = {};
    for (const [on, [, sign]] of Object.entries(WAYS)) {
      const from = came.length;
      let { text } = await use({ steps: [{ do: 'press', on }, { do: 'wait', ms: 700 }], go_on: true });
      for (let i = 0; i < 10 && !sign.test(text) && came.length === from; i++) ({ text } = await use({ steps: [{ do: 'wait', ms: 1000 }], go_on: true }));
      ways[on] = { stopped: sign.test(text), text, came: came.slice(from) };
    }
    const last = came.length;
    await use({ steps: [{ do: 'press', on: 'Clip' }, { do: 'wait', ms: 5000 }], go_on: true });
    out.late = came.slice(last);
    out.clipboard = await clipboard.readText();
    const middle = came.length;
    out.plan = await use({ steps: [], page: '/plan' });
    out.asked = await use({ steps: [], page: '/items/3/delete?confirm=1' });
    out.asked2 = await use({ steps: [], page: '/do?x=3' });
    // each address the agent names, and then the person says something
    const next: Record<string, string[]> = out.next = {};
    for (const page of ['/items/3/delete?confirm=1', '/do?x=3', '/plan']) { await use({ steps: [], page }); next[page] = await says('GET /api/rooms'); await use({ steps: [], page, go_on: true }); next[`${page} going on`] = await says('GET /api/rooms'); await use({ steps: [], page, screen: 'phone' }); next[`${page} on a phone`] = await says('GET /api/rooms'); }
    beside = null;
    for (const page of ['items/3/delete?confirm=1', 'do?x=3']) { handed = url + page; next[`${page} handed over`] = await says('GET /api/rooms'); }
    handed = undefined; beside = live;
    out.middle = came.slice(middle);
    using.closeAll();
    // what an agent could then send itself, also once the copy is gone
    out.bypass = [`curl -X POST ${url}api/post`, `curl "${url}api/buy?item=3"`, `curl ${url}`].map((c) => using.bypass('s1', c) !== null);
    // the same buttons in the person's own window, or a way that was never one would count as closed
    const open: Record<string, string[]> = out.open = {};
    for (const [on, [way]] of Object.entries(WAYS)) { const from = came.length; await press(on); await until(() => came.slice(from).some((c) => way.test(c)), 15_000); open[on] = came.slice(from).filter((c) => way.test(c)); if (['Window', 'Form', 'Jump', 'Bin', 'Go'].includes(on)) { await web.loadURL(url); await rest(500); } }
    await web.loadURL(`${url}items/3/delete?confirm=1`); await rest(500);
    // Without a picture of the person's screen in time, the copy begins at the start of the app and says so. That is no answer to this, so it is asked again.
    const theirs = out.theirs = [] as Awaited<ReturnType<typeof use>>[];
    do theirs.push(await use({ steps: [] })); while (theirs.length < 5 && theirs.at(-1)!.text.includes('It began at the start of the page'));
    out.theirsNext = await says('GET /');
    using.closeAll();
  } catch (e) { out.fault = String(e instanceof Error ? e.stack : e); }
  writeFileSync(join(dir, 'out.json'), JSON.stringify(out, null, 1));
  app.exit(0);
});
