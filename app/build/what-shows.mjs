// Prints the words that the open window shows, and fails when it shows none. For try-mac.sh: the port the app listens on, then
// if wanted the words on a button to press first and the words that have to stand there after that.
const [port, press = '', wanted = ''] = process.argv.slice(2);
const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const socket = new WebSocket(pages.find((p) => p.url.includes('renderer/index.html')).webSocketDebuggerUrl);
setTimeout(() => { console.error('The window gave no answer.'); process.exit(1); }, 20_000);
let id = 0;
const ask = (expression) => new Promise((done) => {
  const mine = ++id;
  socket.addEventListener('message', ({ data }) => { const said = JSON.parse(data); if (said.id === mine) done(said.result?.result?.value); });
  socket.send(JSON.stringify({ id: mine, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
});
await new Promise((open) => { socket.onopen = open; });
if (press && !await ask(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.includes(${JSON.stringify(press)})); b?.click(); return Boolean(b); })()`)) { console.error(`No button says "${press}".`); process.exit(1); }
await new Promise((done) => setTimeout(done, press ? 2000 : 0));
const words = String(await ask('document.body.innerText') ?? '').trim();
console.log(words.slice(0, 1500));
if (!words || !words.includes(wanted)) { console.error(`The window doesn't show "${wanted}".`); process.exit(1); }
process.exit(0);
