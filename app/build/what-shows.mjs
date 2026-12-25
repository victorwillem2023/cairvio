// Prints the words that the open window shows, and fails when it shows none. For try-mac.sh, with the port the app listens on.
const pages = await (await fetch(`http://127.0.0.1:${process.argv[2]}/json/list`)).json();
const socket = new WebSocket(pages.find((p) => p.url.includes('renderer/index.html')).webSocketDebuggerUrl);
setTimeout(() => { console.error('The window gave no answer.'); process.exit(1); }, 15_000);
socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'document.body.innerText', returnByValue: true } }));
socket.onmessage = ({ data }) => {
  const words = String(JSON.parse(data).result?.result?.value ?? '').trim();
  console.log(words.slice(0, 1500));
  process.exit(words ? 0 : 1);
};
