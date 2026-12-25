// Prints the words that the open window shows, and fails when it shows none. For try-mac.sh: the port the app listens on, then what
// to do there, one by one: "press:words on a button", "type:words in the box", and "see:words that come to stand there".
const [port, ...steps] = process.argv.slice(2);
const stop = (why) => { console.error(why); process.exit(1); };
const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const socket = new WebSocket(pages.find((p) => p.url.includes('renderer/index.html')).webSocketDebuggerUrl);
setTimeout(() => stop('The window gave no answer.'), 120_000);
let id = 0;
const waits = new Map();
socket.onmessage = ({ data }) => { const said = JSON.parse(data); waits.get(said.id)?.(said.result); waits.delete(said.id); };
const send = (method, params) => new Promise((done) => { waits.set(++id, done); socket.send(JSON.stringify({ id, method, params })); });
const ask = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
const words = async () => String(await ask('document.body.innerText') ?? '').trim();
/** Tries it for 20 seconds: a page can still be on its way. */
const until = async (look) => { for (let i = 0; i < 40; i++) { if (await look()) return true; await new Promise((done) => setTimeout(done, 500)); } return false; };
await new Promise((open) => { socket.onopen = open; });
for (const step of steps) {
  const [, what, said] = /^(press|type|see):(.+)$/s.exec(step) ?? stop(`"${step}" is no step.`);
  // the one with the fewest words is the button itself, and not a card around it
  const press = `(() => { const b = [...document.querySelectorAll('button, [role=option], [role=menuitem]')].filter((x) => !x.disabled && (x.innerText + ' ' + (x.ariaLabel ?? '')).includes(${JSON.stringify(said)})).sort((a, b) => a.innerText.length - b.innerText.length)[0]; b?.click(); return Boolean(b); })()`;
  const box = '(() => { const b = document.querySelector("textarea, [contenteditable=true]"); b?.focus(); return Boolean(b); })()';
  const did = what === 'press' ? await until(() => ask(press)) : what === 'see' ? await until(async () => (await words()).includes(said)) : await until(() => ask(box)) && Boolean(await send('Input.insertText', { text: said }));
  if (!did) { console.log((await words()).slice(0, 3000)); stop(`This didn't work: ${step}`); }
  console.log(`✓ ${step}`);
}
const shows = await words();
console.log(shows.slice(0, 1500));
if (!shows) stop('The window shows nothing.');
process.exit(0);
