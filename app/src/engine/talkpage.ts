import { icon, phonePage } from './phone-look';

/** Runs beside the page on the phone: the sound of its microphone in pieces of a tenth of a second, 16,000 a second, whatever the phone itself takes. */
export const MIC = `
class Pieces extends AudioWorkletProcessor {
  constructor() { super(); this.out = new Int16Array(1600); this.n = 0; this.step = sampleRate / 16000; this.sum = 0; this.of = 0; this.due = this.step; }
  process([input]) {
    for (const x of input[0] ?? new Float32Array(128)) {
      this.sum += x; this.of++; this.due--;
      if (this.due > 0) continue;
      this.due += this.step;
      this.out[this.n++] = Math.max(-1, Math.min(1, this.sum / this.of)) * 32767; this.sum = 0; this.of = 0;
      if (this.n === 1600) { this.port.postMessage(this.out); this.out = new Int16Array(1600); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('pieces', Pieces);
`;

const RUN = `
const $ = (id) => document.getElementById(id), ME = Math.random().toString(36).slice(2, 12), QUICK = 350;
const post = (what, more, body) => fetch(what + '?me=' + ME + (more || ''), { method: 'POST', body });
let room = null, stream = null, talks = false, stays = false, pressed = 0, asked = -1, before = [], line = Promise.resolve(), queue = [], trouble = '', now = { v: 0, to: 'board' }, opening = null;

// ---- the microphone

/** The phone asks once whether this page may use it. Sound only leaves the phone while the button is on. */
async function open() {
  if (!navigator.mediaDevices) throw Error('This browser gives no page a microphone. Open this page in Safari or Chrome.');
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { throw Error(e.name === 'NotAllowedError' ? 'Your phone keeps the microphone away from this page. Allow it in the settings of your browser, and load this page again.' : 'Your phone has no microphone for this page.'); }
  room = new (window.AudioContext || window.webkitAudioContext)();
  await room.resume();
  await room.audioWorklet.addModule('mic.js');
  const pieces = new AudioWorkletNode(room, 'pieces', { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
  pieces.port.onmessage = ({ data }) => {
    let sum = 0; for (const x of data) sum += (x / 32768) ** 2;
    $('talk').style.setProperty('--loud', talks ? Math.min(1, Math.sqrt(sum / data.length) * 8).toFixed(2) : 0);
    if (talks) { queue.push(data); flush(); } else before = [...before, data].slice(-3);
  };
  room.createMediaStreamSource(stream).connect(pieces); pieces.connect(room.destination);
  // a call or another app can take it away
  stream.getTracks()[0].onended = close;
}
function close() { if (talks) end(true); if (stream) stream.getTracks().forEach((t) => t.stop()); if (room) room.close().catch(() => {}); stream = room = opening = null; before = []; paint(); }

/** One after another, and what waits goes along in one piece, so slow Wi-Fi catches up by itself. */
const next = (f) => (line = line.then(f).catch(() => { say('Cairvio can’t be reached. Is your phone still on the same Wi-Fi?'); }));
function flush() {
  next(async () => {
    const all = queue.splice(0, 20); if (!all.length) return;
    const whole = new Int16Array(all.length * 1600); all.forEach((p, i) => whole.set(p, i * 1600));
    await post('sound', '', whole.buffer);
  });
}
const say = (t) => { trouble = t; paint(); };
async function awake() { try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch {} }

// ---- the button

function begin() {
  if (talks) return;
  talks = true; trouble = ''; now = { ...now, words: '', says: null, trouble: '' };
  if (navigator.vibrate) navigator.vibrate(15);
  // the first sound is often there just before the finger
  queue = before; before = [];
  next(async () => { const a = await post('on'); if (!a.ok) { talks = false; queue = []; say(await a.text()); } });
  flush(); paint();
}
function end(drop) {
  if (!talks) return;
  stays = false; paint();
  // the last sound of a word comes just after it
  setTimeout(() => { talks = false; flush(); next(() => post('off', drop ? '&drop' : '')); paint(); }, drop ? 0 : 220);
}
async function down() {
  if (!stream) {
    try { await (opening = opening || open()); void awake(); trouble = ''; } catch (e) { opening = null; say(e.message); }
    paint(); return;
  }
  if (room.state !== 'running') void room.resume();
  if (talks) { end(); return; }
  pressed = Date.now(); begin();
}
const up = () => { if (!pressed) return; const quick = Date.now() - pressed < QUICK; pressed = 0; if (quick) { stays = true; paint(); } else end(); };
const talk = $('talk');
talk.addEventListener('pointerdown', (e) => { e.preventDefault(); try { talk.setPointerCapture(e.pointerId); } catch {} if (stream) void down(); });
talk.addEventListener('pointerup', up); talk.addEventListener('pointercancel', up);
// a phone only asks for the microphone after a whole press. A keyboard has no finger to hold it with, so there it is on and off
talk.addEventListener('click', (e) => { if (!stream) void down(); else if (e.detail === 0) { if (talks) end(); else { begin(); stays = true; paint(); } } });
talk.addEventListener('contextmenu', (e) => e.preventDefault());
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => { now = { ...now, to: b.dataset.mode }; paint(); post('to', '&to=' + now.to).catch(() => say('Cairvio can’t be reached.')); };

// ---- what Cairvio says

function paint() {
  const { words, busy, says } = now, no = trouble || now.trouble, prompt = now.to === 'prompt';
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === now.to);
  talk.classList.toggle('on', talks); talk.classList.toggle('off', !stream);
  talk.setAttribute('aria-pressed', talks);
  $('do').textContent = !stream ? 'Turn on the microphone' : talks ? (stays ? 'Still listening' : 'Listening') : 'Hold to talk';
  $('how').textContent = !stream ? 'Your phone asks if this page may use it. It only sends sound while you talk.' : talks ? (stays ? 'Pause, and Cairvio does it. Tap to stop.' : 'Let go when you’re done.') : 'Or tap once to keep it listening.';
  // while it listens, what the last sentence did stays there until new words come
  const live = words || (busy ? 'One moment' : ''), done = !live && says;
  $('heard').textContent = live || (done && says.heard ? '“' + says.heard + '”' : talks ? 'I’m listening' : '');
  $('says').textContent = no || (done ? says.tone === 'busy' ? 'On it' : says.says || '' : '');
  $('says').className = no || (done && says.tone === 'no') ? 'amber' : '';
  $('hint').hidden = Boolean($('heard').textContent || $('says').textContent);
  $('hint').textContent = prompt ? 'What you say is added to your prompt. It waits there until you send it.' : 'Try “Circle the map”, “Go to the Studio” or “Undo that”.';
  const press = $('press'); press.textContent = '';
  if (done) for (const p of says.press) { const b = document.createElement('button'); b.textContent = p.label; b.className = p.main ? 'main' : ''; b.onclick = () => { post('press', '&id=' + encodeURIComponent(p.id)).catch(() => say('Cairvio can’t be reached.')); }; press.append(b); }
}
let asks = false;
async function look() {
  if (asks) return;
  asks = true;
  let missed = 0;
  while (!document.hidden) {
    try {
      const a = await post('now', '&v=' + now.v);
      if (a.status === 403) { link('Scan a new code', false); say('Cairvio closed this. Scan a new code on your computer.'); break; }
      const got = await a.json(); link('Connected to ' + PC, true); if (missed) { missed = 0; trouble = ''; }
      if (got.v !== now.v) { now = got; paint(); }
      // Talk was pressed on the computer
      if (got.asks && got.asks.n !== asked) { const first = asked < 0; asked = got.asks.n; if (first) continue; if (!got.asks.on) end(); else if (!stream) say('Turn on the microphone here first.'); else if (!talks) { begin(); stays = true; paint(); } }
    } catch { missed++; link('Not connected', false); if (missed === 2) say('Cairvio can’t be reached. Is your phone on the same Wi-Fi, and is Cairvio open?'); await new Promise((d) => setTimeout(d, Math.min(8000, 800 * missed))); }
  }
  asks = false;
}
const link = (t, ok) => { $('link').textContent = t; $('link').className = ok ? '' : 'off'; };
document.addEventListener('visibilitychange', () => { if (document.hidden) close(); else { void look(); if (stream) void awake(); } });
addEventListener('pagehide', () => navigator.sendBeacon('bye?me=' + ME));
paint(); void look();
`;

const STYLE = `
body{user-select:none;-webkit-user-select:none;overscroll-behavior:none}main{align-items:center;gap:18px}
.modes{display:flex;width:100%;padding:4px;border:1px solid var(--line);border-radius:13px;background:var(--card)}.modes button{flex:1;min-height:44px;border:0;border-radius:10px;background:none;color:var(--soft);font:600 15px Inter,system-ui,sans-serif}.modes [aria-pressed=true]{background:#2c2c32;color:var(--text)}
.card{display:flex;flex-direction:column;justify-content:center;gap:8px;flex:1;width:100%;min-height:150px;text-align:center}.card p{margin:0}#heard{color:var(--text);font-size:21px;font-weight:550;line-height:1.35;letter-spacing:-.01em;overflow-wrap:anywhere}#says{color:var(--soft);font-size:17px}#says.amber{color:var(--amber)}#hint{color:var(--soft)}
.press{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:8px}.press:empty{display:none}.press button{min-height:46px;padding:0 20px;border:1px solid var(--edge);border-radius:12px;background:var(--card);color:var(--text);font:600 16px Inter,system-ui,sans-serif}.press .main{border-color:#ececee;background:#ececee;color:#111113}
.ring{position:relative;flex:none;width:min(52vw,204px);aspect-ratio:1;margin:12px}#talk{--loud:0;position:absolute;inset:0;display:grid;place-items:center;border:0;border-radius:50%;padding:3px;background:var(--rim);color:var(--text);touch-action:none;-webkit-touch-callout:none;transition:transform .14s}#talk::before{content:'';position:absolute;inset:0;z-index:-1;border-radius:50%;background:var(--teal);opacity:.22;transform:scale(calc(1 + var(--loud)*.42));transition:transform .1s linear}#talk span{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#18181b;transition:background .14s}#talk .i{width:62px;height:62px;stroke-width:1.4}
#talk.on{transform:scale(1.05)}#talk.on span{background:#17302d;color:var(--teal)}#talk.off{background:var(--edge)}#talk.off .i{color:var(--soft)}
.under{min-height:58px;text-align:center}#do{margin:0 0 2px;color:var(--text);font-size:18px;font-weight:600}#how{margin:0;font-size:14px}
@media (max-height:620px){.ring{width:148px;margin:6px}.card{min-height:110px}main{gap:10px}}
`;

/** Talking to Cairvio with the phone as the microphone. */
export const talkPage = (nonce: string, computer: string) => phonePage({
  title: 'Talk to Cairvio', beside: `Connected to ${computer}`, nonce, style: STYLE,
  body: `<main><div class="modes" role="group" aria-label="Where your words go"><button data-mode="board">The board</button><button data-mode="prompt">Your prompt</button></div>
<div class="card" id="card" role="status"><p id="hint"></p><p id="heard"></p><p id="says"></p><div class="press" id="press"></div></div>
<div class="ring"><button id="talk" class="off" aria-labelledby="do"><span>${icon('mic')}</span></button></div><div class="under"><p id="do"></p><p id="how"></p></div></main>`,
  script: `const PC = ${JSON.stringify(computer).replace(/</g, '\\u003c')};\n${RUN}`,
});
