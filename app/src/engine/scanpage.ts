import { ACCEPTS, AS_IS } from './scan';

export type Corner = [number, number];
export type Corners = [Corner, Corner, Corner, Corner];
interface Pixels { width: number; height: number; data: Uint8ClampedArray }

/*
 * findPaper and flatten run in the browser of the phone, as text in the page. So each stands on its own: nothing from outside it.
 */

/** Where a light sheet of paper lies on something darker: its corners from the top left, clockwise. Null when that isn't clear. */
export function findPaper({ width, height, data }: Pixels): Corners | null {
  const n = width * height, light = new Uint8Array(n), count = new Array<number>(256).fill(0);
  let all = 0;
  for (let i = 0; i < n; i++) { const v = Math.round(data[i * 4]! * 0.3 + data[i * 4 + 1]! * 0.59 + data[i * 4 + 2]! * 0.11); light[i] = v; count[v]!++; all += v; }
  // the shade that splits the photo best in light and dark
  let split = 0, best = 0, dark = 0, sum = 0;
  for (let v = 0; v < 256; v++) {
    dark += count[v]!; sum += v * count[v]!;
    if (!dark || dark === n) continue;
    const apart = dark * (n - dark) * (sum / dark - (all - sum) / (n - dark)) ** 2;
    if (apart > best) { best = apart; split = v; }
  }
  const seen = new Uint8Array(n), todo = new Int32Array(n);
  let most = 0, found: Corners | null = null;
  for (let s = 0; s < n; s++) {
    if (seen[s] || light[s]! <= split) continue;
    let end = 1, size = 0;
    todo[0] = s; seen[s] = 1;
    const at = [[Infinity, 0, 0], [-Infinity, 0, 0], [-Infinity, 0, 0], [Infinity, 0, 0]];
    while (size < end) {
      const i = todo[size++]!, x = i % width, y = (i - x) / width;
      if (x + y < at[0]![0]!) at[0] = [x + y, x, y];
      if (x - y > at[1]![0]!) at[1] = [x - y, x, y];
      if (x + y > at[2]![0]!) at[2] = [x + y, x, y];
      if (x - y < at[3]![0]!) at[3] = [x - y, x, y];
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (j >= 0 && j < n && !seen[j] && light[j]! > split) { seen[j] = 1; todo[end++] = j; }
    }
    if (size < n / 100) continue;
    // thick lines cut a drawing in pieces, so the sheet is the piece that reaches furthest, not the one with the most paper
    const four = at.map((c) => [c[1]!, c[2]!]) as Corners;
    let area = 0;
    for (let i = 0; i < 4; i++) { const [a, b] = [four[i]!, four[(i + 1) % 4]!]; area += (a[0] * b[1] - b[0] * a[1]) / 2; }
    if (area > most) { most = area; found = four; }
  }
  // half a photo that is lighter is no paper
  if (!found || found.filter(([x, y]) => (x < 2 || x > width - 3) && (y < 2 || y > height - 3)).length > 1) return null;
  // big enough and not the whole photo, mostly light inside, and mostly dark around it
  let inside = 0, lit = 0, stray = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let within = true;
    for (let i = 0; i < 4 && within; i++) { const a = found[i]!, b = found[(i + 1) % 4]!; within = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; }
    const on = light[y * width + x]! > split;
    if (within) { inside++; if (on) lit++; } else if (on) stray++;
  }
  return most > n * 0.2 && most < n * 0.96 && lit > inside * 0.55 && stray < (n - inside) * 0.25 ? found : null;
}

/** The paper between these corners, laid flat and seen from right above. `most`: its longest side. */
export function flatten(from: Pixels, corners: Corners, most: number): Pixels {
  const far = (a: Corner, b: Corner) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [p, q, r, s] = corners;
  let wide = Math.max(far(p, q), far(s, r)), high = Math.max(far(p, s), far(q, r));
  // Seen at an angle a sheet looks shorter than it is, and a plan has to keep its proportions. They follow from how the corners lie
  // around the middle of the photo (Zhang and He, whiteboard scanning).
  const long = Math.max(from.width, from.height), m = [p, q, s, r].map(([x, y]) => [(x - from.width / 2) / long, (y - from.height / 2) / long, 1]);
  const cross = (i: number, j: number, k: number) => { const [a, b, c] = [m[i]!, m[j]!, m[k]!]; return (a[1]! * b[2]! - a[2]! * b[1]!) * c[0]! + (a[2]! * b[0]! - a[0]! * b[2]!) * c[1]! + (a[0]! * b[1]! - a[1]! * b[0]!) * c[2]!; };
  const k2 = cross(0, 3, 2) / cross(1, 3, 2), k3 = cross(0, 3, 1) / cross(2, 3, 1);
  const n2 = m[1]!.map((v, i) => k2 * v - m[0]![i]!), n3 = m[2]!.map((v, i) => k3 * v - m[0]![i]!);
  let lens = -(n2[0]! * n3[0]! + n2[1]! * n3[1]!) / (n2[2]! * n3[2]!);
  // nearly straight from above the lens can't be told, and hardly matters: then it is the one of most phones
  if (!(lens > 0.25 && lens < 9)) lens = 0.56;
  const shape = Math.sqrt(((n2[0]! ** 2 + n2[1]! ** 2) / lens + n2[2]! ** 2) / ((n3[0]! ** 2 + n3[1]! ** 2) / lens + n3[2]! ** 2));
  if (shape > wide / high / 3 && shape < (wide / high) * 3) { if (shape > wide / high) wide = high * shape; else high = wide / shape; }
  const scale = Math.min(1, most / Math.max(wide, high));
  const width = Math.max(1, Math.round(wide * scale)), height = Math.max(1, Math.round(high * scale));
  // from a square of 1 by 1 to the four corners
  const dx = p[0] - q[0] + r[0] - s[0], dy = p[1] - q[1] + r[1] - s[1];
  const ax = q[0] - r[0], ay = q[1] - r[1], bx = s[0] - r[0], by = s[1] - r[1], under = ax * by - bx * ay || 1e-9;
  const g = (dx * by - bx * dy) / under, h = (ax * dy - dx * ay) / under;
  const a = q[0] - p[0] + g * q[0], b = s[0] - p[0] + h * s[0], d = q[1] - p[1] + g * q[1], e = s[1] - p[1] + h * s[1];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, o = 0; y < height; y++) for (let x = 0; x < width; x++, o += 4) {
    const u = (x + 0.5) / width, v = (y + 0.5) / height, w = g * u + h * v + 1;
    const fx = Math.min(from.width - 1.001, Math.max(0, (a * u + b * v + p[0]) / w - 0.5)), fy = Math.min(from.height - 1.001, Math.max(0, (d * u + e * v + p[1]) / w - 0.5));
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, i = (iy * from.width + ix) * 4, j = i + from.width * 4;
    for (let c = 0; c < 3; c++) data[o + c] = (from.data[i + c]! * (1 - tx) + from.data[i + 4 + c]! * tx) * (1 - ty) + (from.data[j + c]! * (1 - tx) + from.data[j + 4 + c]! * tx) * ty;
    data[o + 3] = 255;
  }
  return { width, height, data };
}

/** What the page does. `findPaper` and `flatten` stand before it. */
const RUN = `
const $ = (id) => document.getElementById(id), LONG = 3000;
const canvas = $('photo'), pen = canvas.getContext('2d', { willReadFrequently: true });
let corners = null, held = -1, nth = 0, shown = 1;
const todo = [];
// Cairvio keeps the way open while this page is there, and shuts it soon after the page is closed
const ME = Math.random().toString(36).slice(2, 12);
const here = () => { if (!document.hidden) fetch('here?' + ME, { method: 'POST' }).catch(() => {}); };
setInterval(here, 8000); document.addEventListener('visibilitychange', here); addEventListener('pageshow', here);
addEventListener('pagehide', () => navigator.sendBeacon('bye?' + ME));
let sending = false;

/** A photo is drawn again before it goes: upright, not needlessly big, and without the place it was taken. */
const drawn = (file) => new Promise((done, fail) => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const s = Math.min(1, LONG / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); done(c);
  };
  img.onerror = () => { URL.revokeObjectURL(url); fail(Error('Your phone can’t open this photo.')); };
  img.src = url;
});
const jpeg = (c) => new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(Error('Your phone ran out of room for this photo.'))), 'image/jpeg', 0.9));

function row(name) {
  const li = document.createElement('li'), what = document.createElement('span'), how = document.createElement('b');
  what.textContent = name; how.textContent = 'Waits'; li.append(what, how); $('sent').prepend(li);
  return { say: (t, k) => { how.textContent = t; li.className = k || ''; }, again: (f) => { how.textContent = 'Try again'; how.onclick = () => { how.onclick = null; f(); }; } };
}
function send(name, make) {
  todo.push({ name, make, row: row(name) });
  void next();
}
async function next() {
  if (sending || !todo.length) return;
  sending = true;
  const job = todo.shift();
  try {
    job.row.say('Sending');
    const { body, file } = await job.make();
    await new Promise((done, fail) => {
      const x = new XMLHttpRequest();
      x.open('POST', 'send?to=' + TO + '&name=' + encodeURIComponent(file));
      x.setRequestHeader('Content-Type', 'application/octet-stream');
      x.upload.onprogress = (e) => { if (e.lengthComputable && e.loaded < e.total) job.row.say(Math.round(e.loaded / e.total * 100) + '%'); };
      x.onload = () => (x.status === 200 ? done() : fail(Error(x.status < 500 && x.responseText ? x.responseText.slice(0, 300) : 'That didn’t work.')));
      x.onerror = () => fail(Error('Cairvio can’t be reached. Is your phone on the same Wi-Fi, and is Cairvio open? After a long break, scan a new code there.'));
      x.send(body);
    });
    job.row.say('In Cairvio', 'good'); $('why').textContent = '';
  } catch (e) {
    job.row.say('Not sent', 'bad'); $('why').textContent = e.message;
    job.row.again(() => { job.row.say('Waits'); todo.push(job); void next(); });
  }
  sending = false;
  void next();
}

function paint() {
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(source, 0, 0);
  pen.beginPath(); pen.rect(0, 0, canvas.width, canvas.height);
  corners.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.closePath();
  pen.fillStyle = 'rgb(0 0 0 / 55%)'; pen.fill('evenodd');
  pen.beginPath(); corners.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.closePath();
  pen.lineWidth = 3 * shown; pen.strokeStyle = '#7ab0ff'; pen.stroke();
  for (const [x, y] of corners) { pen.beginPath(); pen.arc(x, y, 13 * shown, 0, 7); pen.fillStyle = '#7ab0ff'; pen.fill(); pen.lineWidth = 3 * shown; pen.strokeStyle = '#fff'; pen.stroke(); }
}
let source = null;
const whole = () => [[0, 0], [source.width, 0], [source.width, source.height], [0, source.height]];
async function edit(file) {
  try { source = await drawn(file); } catch (e) { $('why').textContent = e.message; return; }
  canvas.width = source.width; canvas.height = source.height;
  const small = document.createElement('canvas'), s = 240 / Math.max(source.width, source.height);
  small.width = Math.round(source.width * s); small.height = Math.round(source.height * s);
  const sp = small.getContext('2d'); sp.drawImage(source, 0, 0, small.width, small.height);
  const seen = findPaper(sp.getImageData(0, 0, small.width, small.height));
  corners = seen ? seen.map(([x, y]) => [x / s, y / s]) : whole();
  $('found').textContent = seen ? 'This is the paper I see. Drag a corner when it is off.' : 'Drag the corners to the corners of the paper, or send the whole photo.';
  document.body.className = 'editing'; scrollTo(0, 0);
  shown = canvas.width / canvas.getBoundingClientRect().width;
  paint();
}
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
canvas.onpointerdown = (e) => {
  const [x, y] = spot(e), far = corners.map((c) => Math.hypot(c[0] - x, c[1] - y));
  held = far.indexOf(Math.min(...far));
  if (far[held] > 60 * shown) held = -1; else canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => { if (held < 0) return; const [x, y] = spot(e); corners[held] = [Math.min(canvas.width, Math.max(0, x)), Math.min(canvas.height, Math.max(0, y))]; paint(); };
canvas.onpointerup = canvas.onpointercancel = () => { held = -1; };
const close = () => { document.body.className = ''; source = null; canvas.width = canvas.height = 1; };
$('use').onclick = () => {
  const from = source, at = corners, name = 'Scan ' + ++nth;
  close();
  send(name, async () => {
    const c = document.createElement('canvas');
    const p = flatten(from.getContext('2d').getImageData(0, 0, from.width, from.height), at, LONG);
    c.width = p.width; c.height = p.height; c.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0);
    return { body: await jpeg(c), file: name + '.jpg' };
  });
};
$('whole').onclick = () => { const from = source, name = 'Photo ' + ++nth; close(); send(name, async () => ({ body: await jpeg(from), file: name + '.jpg' })); };
$('no').onclick = close;
// an iPhone forgets the last photo when the next is taken, so each one is taken over at once
$('camera').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) void edit(f); };
$('files').onchange = (e) => {
  const all = [...e.target.files]; e.target.value = '';
  for (const f of all) {
    // a phone can call a drawing of an architect an image too
    if (AS_IS.test(f.name) || !f.type.startsWith('image/')) { send(f.name, async () => ({ body: f, file: f.name })); continue; }
    const name = 'Photo ' + ++nth;
    send(name, async () => ({ body: await jpeg(await drawn(f)), file: name + '.jpg' }));
  }
};
`;

const STYLE = `
*{box-sizing:border-box}html{color-scheme:dark}body{margin:0;padding:22px 18px calc(28px + env(safe-area-inset-bottom));background:#0e0e10;color:#ececee;font:17px/1.45 system-ui,-apple-system,sans-serif}
h1{margin:0 0 4px;font-size:22px}p{margin:0 0 16px;color:#b0b0b8}.big{display:flex;align-items:center;justify-content:center;width:100%;min-height:58px;margin:0 0 12px;padding:12px;border:1px solid #3b3b42;border-radius:13px;background:#18181b;color:inherit;font:600 17px system-ui,sans-serif;text-align:center}
.main{background:#7ab0ff;border-color:#7ab0ff;color:#0b1220}input{position:absolute;opacity:0;pointer-events:none}input:focus-visible+*{outline:3px solid #fff}label{display:block;position:relative}
ul{list-style:none;margin:18px 0 0;padding:0}li{display:flex;justify-content:space-between;gap:12px;padding:12px 2px;border-top:1px solid #29292e}li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}b{flex:none;font-weight:500;color:#b0b0b8}.good b{color:#4fc28c}.bad b{color:#f27f76;text-decoration:underline}#why{color:#f27f76;margin:0}
#edit{display:none}.editing #edit{display:block}.editing #pick{display:none}canvas{display:block;max-width:100%;max-height:58vh;margin:0 auto 16px;touch-action:none;border-radius:8px}.two{display:flex;gap:10px}
`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page on the phone. Without https a phone gives a page no live camera, so the button opens the phone's own camera. */
export const scanPage = (nonce: string, into: string, to = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Scan into Cairvio</title><style nonce="${nonce}">${STYLE}</style></head>
<body><section id="pick"><h1>Scan into Cairvio</h1><p>It goes to “${esc(into)}”.</p>
<label><input id="camera" type="file" accept="image/*" capture="environment"><span class="big main">Scan a paper</span></label>
<label><input id="files" type="file" accept="${ACCEPTS}" multiple><span class="big">Choose photos or files</span></label>
<p id="why" role="alert"></p><ul id="sent" aria-live="polite"></ul></section>
<section id="edit"><p id="found"></p><canvas id="photo"></canvas><button id="use" class="big main">Send the paper</button><div class="two"><button id="whole" class="big">Whole photo</button><button id="no" class="big">Back</button></div></section>
<script nonce="${nonce}">const TO = ${JSON.stringify(to)};\nconst AS_IS = ${AS_IS};\nconst findPaper = ${findPaper.toString()};\nconst flatten = ${flatten.toString()};\n${RUN}</script></body></html>`;
