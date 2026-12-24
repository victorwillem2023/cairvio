import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, clipboard } from 'electron';
import { LiveApp } from '../../src/main/live';
import { handleSeen } from '../../src/main/seen';
import { handleUsing } from '../../src/main/using';
import type { SessionInfo } from '../../src/shared/types';
import { shop } from './server';

// Runs in Electron itself. Writes down what got out of the copy, and what gets out of an ordinary window by the same buttons.
const dir = process.env.CAIRVIO_TRY!, rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
const WAYS = ['Buy', 'Plain', 'Store', 'All', 'Keep', 'Json', 'File', 'Head', 'Post', 'Beacon', 'Image', 'Frame', 'Events', 'Window', 'Line', 'Worker', 'Shared', 'Service', 'Transport', 'Deep', 'Nested', 'Clip', 'Form', 'Jump', 'Bin', 'Go'];
app.on('window-all-closed', () => undefined);
void app.whenReady().then(async () => {
  const out: Record<string, unknown> = {};
  try {
    const { url, came } = await shop(), win = new BrowserWindow({ width: 1400, height: 900, show: true });
    await win.loadURL('about:blank');
    const live = new LiveApp(win, () => undefined);
    live.put({ x: 0, y: 0, width: 900, height: 700 } as never);
    await live.open(url, dir, join(dir, 'notes'));
    const web = live.web!, info = { id: 's1', project: dir, agent: 'claude', beside: { folder: dir } } as unknown as SessionInfo;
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
    const says = async () => { const from = came.length; seen.see.before(info, handed ? { url: handed } : {}); await rest(5000); return came.slice(from); };
    const using = handleUsing((() => undefined) as never, { info: () => info, live: () => live, sure: () => true, address: async () => url, said: () => '', folder: async () => dir, isGame: async () => false, looked: (_id, way) => seen.looked(info, undefined, way), busy: () => false, keep: join(dir, 'keep'), door: join(dir, 'door') });
    const tools = (using.extra(info).mcpServers as unknown as { cairvio: { instance: { _registeredTools: Record<string, { handler: (a: object, b: object) => Promise<{ content: { text?: string }[] }> }> } } }).cairvio.instance._registeredTools;
    const use = async (a: object) => { const from = came.length, r = await tools.use!.handler(a, {}); await rest(700); return { text: r.content[0]!.text ?? '', came: came.slice(from) }; };
    await clipboard.writeText('mine');
    // the person buys once and turns something, so the copy has to do both again
    await press('Buy'); await press('0');
    out.replay = await use({ steps: [] });
    out.again = await use({ steps: [{ do: 'press', on: 'Again' }], go_on: true });
    out.think = await use({ steps: [{ do: 'press', on: 'Think' }], go_on: true });
    const ways: Record<string, unknown> = out.ways = {};
    for (const on of WAYS) ways[on] = await use({ steps: [{ do: 'press', on }, { do: 'wait', ms: 700 }], go_on: true });
    out.clipboard = await clipboard.readText();
    out.plan = await use({ steps: [], page: '/plan' });
    out.asked = await use({ steps: [], page: '/items/3/delete?confirm=1' });
    out.asked2 = await use({ steps: [], page: '/do?x=3' });
    // each address the agent names, and then the person says something
    const next: Record<string, string[]> = out.next = {};
    for (const page of ['/items/3/delete?confirm=1', '/do?x=3', '/plan']) { await use({ steps: [], page }); next[page] = await says(); await use({ steps: [], page, go_on: true }); next[`${page} going on`] = await says(); await use({ steps: [], page, screen: 'phone' }); next[`${page} on a phone`] = await says(); }
    beside = null;
    for (const page of ['items/3/delete?confirm=1', 'do?x=3']) { handed = url + page; next[`${page} handed over`] = await says(); }
    handed = undefined; beside = live;
    using.closeAll();
    // the same buttons in the person's own window, or a way that was never one would count as closed
    const open: Record<string, string[]> = out.open = {};
    for (const on of WAYS) { const from = came.length; await press(on); await rest(500); open[on] = came.slice(from); if (['Window', 'Form', 'Jump', 'Bin', 'Go'].includes(on)) { await web.loadURL(url); await rest(500); } }
    await web.loadURL(`${url}items/3/delete?confirm=1`); await rest(500);
    out.theirs = await use({ steps: [] });
    out.theirsNext = await says();
    using.closeAll();
  } catch (e) { out.fault = String(e instanceof Error ? e.stack : e); }
  writeFileSync(join(dir, 'out.json'), JSON.stringify(out, null, 1));
  app.exit(0);
});
