// Goes along in the program that opens.mjs starts: says when the first page really stands there, or what went wrong before that.
const { writeFileSync } = require('node:fs');
const { app } = require('electron');

let over = false;
const end = (found) => {
  if (over) return;
  over = true;
  // a line to the one that started this would make it a live copy, whose window stays empty (main/door.ts)
  writeFileSync(process.env.CAIRVIO_OPENED, JSON.stringify(found));
  app.exit(found.ok ? 0 : 1);
};
const wrong = (why) => end({ ok: false, why });
// without this Electron puts a dialog over everything, and nobody is there to close it
process.on('uncaughtException', (e) => wrong(`The program stopped with a mistake:\n${e?.stack ?? e}`));
process.on('unhandledRejection', (e) => console.error('A promise failed:', e?.stack ?? e));

/** The page is there when the person could do something in it, and no part of it says that it broke. */
const LOOK = `(() => {
  const shown = [...document.querySelectorAll('#root button, #root a, #root textarea, #root input')].filter((e) => e.checkVisibility());
  const words = (document.getElementById('root')?.innerText ?? '').split('\\n').map((l) => l.trim()).filter(Boolean);
  return { ready: shown.length > 2 && words.length > 2, broken: document.querySelector('.broken')?.innerText ?? '', shows: words.slice(0, 3).join(', ').slice(0, 80) };
})()`;

app.on('browser-window-created', (_e, win) => {
  const page = win.webContents;
  if (win.getParentWindow()) return;
  const heard = [];
  page.on('console-message', (e) => { if (e.level === 'error') heard.push(e.message.slice(0, 600)); });
  page.on('preload-error', (_x, _path, e) => wrong(`What stands between the page and the program has a mistake:\n${e.stack ?? e}`));
  page.on('render-process-gone', (_x, d) => wrong(`Its page crashed (${d.reason}).`));
  page.on('did-fail-load', (_x, code, what, url, main) => { if (main) wrong(`Its page can’t be loaded: ${what || code}, ${url}`); });
  page.once('did-finish-load', async () => {
    let steady = 0;
    for (const till = Date.now() + 45_000; Date.now() < till && !over;) {
      const now = await page.executeJavaScript(LOOK).catch(() => null);
      if (now?.broken) { wrong(`Its first page says: ${now.broken}\n${heard.join('\n')}`); return; }
      // a page can stand there for a moment and then go, once its first news comes in
      steady = now?.ready ? steady + 1 : 0;
      if (steady >= 6) { end({ ok: true, shows: now.shows }); return; }
      await new Promise((r) => setTimeout(r, 250));
    }
    wrong(`Its window opens and stays empty.\n${heard.join('\n')}`);
  });
});
