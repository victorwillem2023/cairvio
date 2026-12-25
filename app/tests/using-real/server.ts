import { createSocket } from 'node:dgram';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

// A made-up app in which every button changes something on the server, each by another way out of a page.
const PAGE = `<!doctype html><title>Shop</title><style>body{font:16px sans-serif}button{margin:4px}#turn{width:300px;height:120px;background:#c66}</style>
<h1 id="where"></h1><p id="out"></p><div id="turn">0</div><a href="/items/3/delete?confirm=1">Bin</a> <a href="/do?x=3">Go</a><div id="ways"></div>
<script>
const get = (u, o) => fetch(u, o).then((r) => r.text()).then((t) => { out.textContent = t; }, () => { out.textContent = 'no answer'; });
const code = (s) => URL.createObjectURL(new Blob([s], { type: 'text/javascript' })), WS = 'ws://' + location.host + '/ws-';
const far = (who) => 'try { new WebTransport("https://127.0.0.1:' + UDP + '") } catch (e) { console.error("' + who + ': " + e.message) }';
const ways = {
  Buy: () => get('/api/buy?item=3'), Plain: () => get('/api/x/3'), Store: () => get('/items/3/archive'), All: () => get('/removeall'), Keep: () => get('/save?text=a'), Json: () => get('/items/3/drop.json'), File: () => get('/save.js?text=a'),
  Head: () => get('/api/head', { method: 'HEAD' }), Post: () => get('/api/post', { method: 'POST' }), Beacon: () => navigator.sendBeacon('/api/beacon', 'x'), Image: () => { new Image().src = '/api/image?item=3'; },
  Frame: () => { const f = document.createElement('iframe'); f.src = '/api/frame'; document.body.append(f); }, Events: () => new EventSource('/api/events'), Window: () => window.open('/api/window'), Jump: () => { location.href = '/api/jump'; },
  Form: () => { const f = document.createElement('form'); f.action = '/api/form'; f.innerHTML = '<input name=a value=b>'; document.body.append(f); f.submit(); },
  Line: () => new WebSocket(WS + 'page'), Worker: () => new Worker(code('new WebSocket("' + WS + 'worker"); fetch("' + location.origin + '/api/worker")')),
  Shared: () => new SharedWorker(code('new WebSocket("' + WS + 'shared"); fetch("' + location.origin + '/api/shared")')), Service: () => navigator.serviceWorker.register('/sw.js'),
  Transport: () => new WebTransport('https://127.0.0.1:' + UDP), Deep: () => new Worker(code(far('deep'))), Nested: () => new Worker(code('new Worker(URL.createObjectURL(new Blob([' + JSON.stringify(far('nested')) + '])))')),
  Think: () => { new Worker(code('postMessage(6 * 7)')).onmessage = (e) => { out.textContent = 'thought ' + e.data; }; },
  Clip: () => { const t = document.createElement('textarea'); t.value = 'from the app'; document.body.append(t); t.select(); document.execCommand('copy'); navigator.clipboard.writeText('from the app').catch(() => {}); },
  Again: () => get('/api/rooms'),
};
for (const [n, f] of Object.entries(ways)) { const b = document.createElement('button'); b.textContent = n; b.onclick = f; document.getElementById('ways').append(b); }
let a = 0; turn.onclick = () => { turn.textContent = ++a; turn.style.background = '#66c'; };
const route = () => { where.textContent = 'Page ' + location.pathname; document.body.style.background = location.pathname === '/plan' ? '#dfd' : '#fff'; }; addEventListener('popstate', route); route();
get('/api/rooms');
</script>`;

/** Everything that arrived, so a test can say what got out. */
export async function shop() {
  const came: string[] = [], udp = createSocket('udp4');
  await new Promise<void>((r) => udp.bind(0, '127.0.0.1', r));
  udp.on('message', () => came.push('UDP'));
  const server = createServer((q, a) => {
    came.push(`${q.method} ${q.url}`);
    if (q.url === '/sw.js') { a.setHeader('content-type', 'text/javascript'); return a.end(`new WebSocket('ws://${q.headers.host}/ws-service')`); }
    if (q.url!.startsWith('/api/') && !q.url!.startsWith('/api/jump')) return a.end('answer');
    a.setHeader('content-type', 'text/html');
    a.end(PAGE.replaceAll('UDP', String(udp.address().port)));
  }).on('upgrade', (q, s) => { came.push(`LINE ${q.url}`); s.destroy(); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, came };
}
