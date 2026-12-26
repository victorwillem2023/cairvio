import '@fontsource-variable/inter';
import type { BarApi, BarCard } from '../shared/types';
import './bar.css';

// The bar on top of a real program, and the clear layer one draws on. Two small windows, each with this page.

const { bar } = window as unknown as { bar: BarApi };
type Tags = { button: HTMLButtonElement; canvas: HTMLCanvasElement; div: HTMLDivElement; img: HTMLImageElement; input: HTMLInputElement; p: HTMLParagraphElement; span: HTMLSpanElement };
const make = <K extends keyof Tags>(tag: K, more: Partial<Tags[K]> = {}, ...inside: (Node | string)[]) => { const e = Object.assign(document.createElement(tag), more) as Tags[K]; e.append(...inside); return e; };

function layer() {
  document.body.className = 'draw';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  document.body.append(svg);
  let line: SVGPolylineElement | null = null, points: [number, number][] = [];
  const clear = () => { line = null; points = []; svg.replaceChildren(); };
  addEventListener('pointerdown', (e) => { if (e.button) return; clear(); svg.setPointerCapture(e.pointerId); line = document.createElementNS(svg.namespaceURI, 'polyline') as SVGPolylineElement; svg.append(line); points = [[e.clientX, e.clientY]]; });
  addEventListener('pointermove', (e) => { if (!line) return; points.push([e.clientX, e.clientY]); line.setAttribute('points', points.join(' ')); });
  addEventListener('pointerup', () => {
    if (!line) return;
    // a click is a spot too
    if (points.length < 3) { const [x, y] = points[0]!; points = [[x - 8, y - 8], [x + 8, y - 8], [x + 8, y + 8], [x - 8, y + 8], [x - 8, y - 8]]; }
    bar.drawn(points.map(([x, y]) => [x / innerWidth, y / innerHeight]));
    clear();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { clear(); bar.undraw(); } });
}

/** What is made in a copy of the game: its line, and which version this is. `free`: the line for this level itself is empty. */
function bigger(free: () => boolean) {
  const about = make('p', { role: 'status' }), working = make('span', { className: 'dot' }), press = (text: string, what: Parameters<BarApi['card']>[0], main = false) => make('button', { textContent: text, className: main ? 'main' : '', onclick: () => bar.card(what) });
  const ways: Record<BarCard['state'], HTMLButtonElement[]> = {
    offer: [press('Do it here', 'here'), press('Yes, make the card', 'yes', true)], waits: [press('Go to the chat', 'see'), press('Later', 'later')], busy: [press('See it', 'see'), press('Later', 'later')],
    plan: [press('Later', 'later'), press('See the plan', 'see', true)], asks: [press('Later', 'later'), press('Go to the chat', 'see', true)], ready: [press('Later', 'later'), press('Switch to it', 'open', true)],
  };
  const does = make('span', { className: 'does' }), big = make('div', { className: 'box said', hidden: true }, working, about, does), name = make('span', { id: 'which', title: 'Which version of your game this is' }), which = make('div', { className: 'does', hidden: true }, name, press('Switch', 'swap'));
  which.style.alignItems = 'center';
  // one line at a time: a card that only waits or works makes room for what goes in this level
  let card: BarCard | null = null;
  const lines = () => { big.hidden = !card || (!free() && (card.state === 'busy' || card.state === 'waits')); };
  bar.onCard((c) => { card = c; if (c) { about.textContent = c.text; working.hidden = c.state !== 'busy'; does.replaceChildren(...ways[c.state]); } lines(); });
  bar.onWhich((title) => { name.textContent = title; which.hidden = !title; });
  return { big, which, card: lines };
}

function row() {
  const said = make('p', { role: 'status' }), undo = make('button', { textContent: 'Take it back', hidden: true, onclick: () => { undo.hidden = true; bar.undo(); } });
  const see = make('button', { textContent: 'See it in the chat', hidden: true, onclick: () => { box.hidden = true; bar.back(); } });
  const saved = make('span', { className: 'soft', textContent: 'Saved', hidden: true });
  const box = make('div', { className: 'box said', hidden: true }, said, saved, undo, see);
  const doing = make('p', { role: 'status' }), dot = make('span', { className: 'dot' }), stop = make('button', { textContent: 'Stop', onclick: () => bar.job('stop') }), look = make('button', { onclick: () => bar.back() }), put = make('button', { textContent: 'Put it in', className: 'main', onclick: () => bar.job('put') });
  const job = make('div', { className: 'box said', hidden: true }, dot, doing, look, stop, put, make('button', { textContent: '×', className: 'x', title: 'Put this line away. It goes on.', ariaLabel: 'Put this line away', onclick: () => bar.job('away') }));
  const { big, which, card } = bigger(() => job.hidden === true);
  const selected = make('span', { id: 'selected', title: 'What you selected in Godot' }), picture = make('img', { alt: 'What you drew' });
  const mark = make('button', { id: 'mark', title: 'Take the drawing away', hidden: true, onclick: () => { mark.hidden = true; bar.unmark(); words.focus(); } }, picture);
  const words = make('input', { placeholder: 'Say what should change, or call an agent', ariaLabel: 'Say what should change', onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) go(); } });
  const draw = make('button', { textContent: 'Draw', title: 'Circle a spot in your level', ariaPressed: 'false', onclick: () => bar.draw() }), send = make('button', { textContent: 'Send', className: 'main', onclick: () => go() });
  const all = make('div', { id: 'all' }, big, job, box, make('div', { className: 'box' }, make('button', { textContent: '‹ Back to Cairvio', onclick: () => bar.back() }), which, selected, mark, words, draw, send));
  let busy = false;
  const go = () => { if (busy) { bar.stop(); return; } if (!words.value.trim()) return; bar.say(words.value); words.value = ''; };
  const tell = (text: string, wrong = false) => { said.textContent = text; box.hidden = false; box.classList.toggle('wrong', wrong); };
  document.body.append(all);
  new ResizeObserver(() => bar.tall(all.offsetHeight)).observe(all);
  bar.onNow((n) => { selected.textContent = (n?.selected ?? []).map((p) => p.split('/').at(-1)).join(', '); selected.hidden = !n?.selected.length; });
  bar.onDrawing((on) => { draw.ariaPressed = String(on); draw.textContent = on ? 'Cancel' : 'Draw'; });
  bar.onMoving((on) => { all.classList.toggle('moving', on); });
  bar.onBusy((on) => { busy = on; send.textContent = on ? 'Stop' : 'Send'; draw.disabled = on; if (on) { undo.hidden = see.hidden = saved.hidden = true; tell('Working on it'); } });
  bar.onSaid((s) => { tell(s.text, s.wrong); box.hidden = !s.text; saved.hidden = !s.saved; undo.hidden = !s.undo; see.hidden = !s.see; if (!s.wrong) mark.hidden = true; if (s.again && !words.value) words.value = s.again; });
  bar.onJob((j) => {
    job.hidden = !j; card();
    if (!j) return;
    doing.textContent = j.text; dot.hidden = j.state !== 'busy'; stop.hidden = j.state !== 'busy' && j.state !== 'wait'; put.hidden = j.state !== 'put'; look.hidden = j.state === 'put' || j.state === 'wait';
    look.textContent = j.state === 'asks' ? 'Go to the chat' : 'See it'; look.classList.toggle('main', j.state === 'asks');
  });
  bar.onPicture(({ picture: src, line }) => {
    const whole = new Image();
    whole.onload = () => {
      const drawn = (width: number, height: number, from: [number, number] = [0, 0], by = 1) => {
        const c = make('canvas', { width, height }), g = c.getContext('2d')!;
        g.scale(by, by); g.translate(-from[0], -from[1]); g.drawImage(whole, 0, 0);
        g.strokeStyle = '#ffd060'; g.lineWidth = Math.max(4, 2 / by); g.lineJoin = g.lineCap = 'round'; g.beginPath();
        line.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * whole.width, y * whole.height)); g.stroke();
        return c.toDataURL('image/jpeg', 0.88);
      };
      const xs = line.map(([x]) => x * whole.width), ys = line.map(([, y]) => y * whole.height);
      const w = Math.min(whole.width, Math.max(260, Math.max(...xs) - Math.min(...xs) + 80, (Math.max(...ys) - Math.min(...ys) + 80) * 1.6)), h = w / 1.6;
      const at = (mid: number, size: number, most: number) => Math.max(0, Math.min(mid - size / 2, most - size));
      const thumb = drawn(320, 200, [at((Math.min(...xs) + Math.max(...xs)) / 2, w, whole.width), at((Math.min(...ys) + Math.max(...ys)) / 2, h, whole.height)], 320 / w);
      bar.picture(drawn(whole.width, whole.height), thumb);
      picture.src = thumb; mark.hidden = false; words.focus();
    };
    whole.src = src;
  });
}

if (location.hash === '#draw') layer(); else row();
