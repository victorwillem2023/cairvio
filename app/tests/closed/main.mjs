// Opens a closed page the way the window of Cairvio does, in a real Electron, and gives back what the code in it reached. Run by closed.test.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { app, BrowserWindow, protocol } from 'electron';

const { pages, out } = JSON.parse(readFileSync(process.env.CLOSED_PAGES, 'utf8'));
protocol.registerSchemesAsPrivileged([{ scheme: 'cairvio-drawing', privileges: { standard: true, secure: true, corsEnabled: true, supportFetchAPI: true } }]);
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  protocol.handle('cairvio-drawing', (r) => {
    const p = pages[new URL(r.url).pathname.slice(1)];
    return p ? new Response(p.page, { headers: { 'content-type': 'text/html; charset=utf-8', ...(p.rules ? { 'content-security-policy': p.rules } : {}) } }) : new Response('', { status: 404 });
  });
  const said = {};
  for (const name of Object.keys(pages)) {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    win.webContents.on('will-frame-navigate', (e) => { if (!e.isMainFrame && !e.url.startsWith('cairvio-drawing://')) e.preventDefault(); });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const heard = new Promise((ok) => { win.webContents.on('console-message', (e) => { if (e.message.startsWith('REACHED ')) ok(JSON.parse(e.message.slice(8))); }); setTimeout(() => ok('it said nothing'), 9000); });
    await win.loadURL(`data:text/html,<title>Cairvio</title><iframe sandbox="allow-scripts" src="cairvio-drawing://piece/${name}"></iframe>`);
    said[name] = await heard;
    await new Promise((r) => setTimeout(r, 600));
    win.destroy();
  }
  writeFileSync(out, JSON.stringify(said));
  app.exit(0);
});
