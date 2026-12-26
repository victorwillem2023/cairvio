import { isMind, mindName, type How, type Mind, type Part } from '../shared/storm';
import type { Concepts } from './concept';
import type { Minds } from './minds';
import { LOOK_TAKES } from './practice-look';

/** What the three could come up with for the practice project, an app that finds bike loops. Each sketch is a few shapes in colours of its own. */
type Sketch = 'rain' | 'ears' | 'bench' | 'town' | 'door' | 'night';
const TAKES: Record<Mind, [name: string, what: string, sketch: Sketch][]> = {
  dreamer: [
    ['The loop that dodges rain', 'It looks where the showers are and bends your route around them while you ride.', 'rain'],
    ['Your town as a game board', 'Every street you never rode is grey, and one ride colours it in for good.', 'town'],
    ['The bike picks', 'You press go, and only find out where you went when you are home.', 'door'],
  ],
  user: [
    ['Grandma’s loop', 'Flat, a bench every kilometre, and home before the coffee gets cold.', 'bench'],
    ['Ride with your ears', 'No screen: a bell on your left means left, and birds mean the quiet road.', 'ears'],
    ['Only the quiet hour', 'It also picks the hour with the fewest cars.', 'night'],
  ],
  doubter: [
    ['A way out halfway', 'Rain or a flat tyre spoils a loop, so there is always a short way home.', 'door'],
    ['Never the same loop twice', 'The third time is boring, so it swaps one part you don’t know yet.', 'town'],
    ['Home before dark', 'Nobody knows how slow they are, so it learns that from your last rides.', 'night'],
  ],
};
const NOTES: Record<Mind, string[]> = {
  dreamer: ['What if it hums while you ride?', 'Now it has a secret. Good.'],
  user: ['I’d use this on a Sunday.', 'Can my father do this too?'],
  doubter: ['And when it is wrong about it?', 'Who keeps this up to date?'],
};
const AGAIN: Record<How, string[]> = { wild: ['at night', 'in the snow', 'with the whole street'], wilder: ['blindfolded', 'on the moon', 'for your cat'], more: ['with two', 'on a school day', 'by the sea'], mix: ['together', 'both ways', 'in one ride'], change: ['changed', 'changed again', 'once more'], answer: ['as you said', 'with your note', 'your way'] };

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">${body}</svg>`;
const wheel = (x: number, c: string) => `<circle cx="${x}" cy="160" r="17" fill="none" stroke="${c}" stroke-width="4"/>`;
const bike = (x: number, c: string) => `${wheel(x, c)}${wheel(x + 52, c)}<path d="M${x} 160L${x + 18} 132H${x + 42}L${x + 52} 160M${x + 18} 132L${x + 28} 160L${x + 42} 132M${x + 12} 126H${x + 24}M${x + 40} 122L${x + 50} 120" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
const SKETCHES: Record<Sketch, string> = {
  rain: svg(`<rect width="320" height="200" fill="#8fc7d8"/><path d="M0 150Q90 110 180 146T320 130V200H0Z" fill="#4f8f6a"/><path d="M150 200Q170 150 250 150T320 170V200Z" fill="#e8dcb0"/><g fill="#44566b"><circle cx="72" cy="56" r="28"/><circle cx="108" cy="48" r="34"/><circle cx="142" cy="62" r="24"/></g><path d="M62 92l-8 24M88 96l-8 24M114 96l-8 24M140 92l-8 24" stroke="#2f6fa8" stroke-width="5" stroke-linecap="round"/><circle cx="262" cy="46" r="24" fill="#ffd257"/>${bike(210, '#8a2f2f')}`),
  ears: svg(`<rect width="320" height="200" fill="#f2c14e"/><circle cx="160" cy="112" r="58" fill="#7a3e2b"/><circle cx="160" cy="120" r="44" fill="#f3d3b3"/><path d="M96 116a64 64 0 0 1 128 0" fill="none" stroke="#22333b" stroke-width="12"/><rect x="84" y="104" width="24" height="42" rx="11" fill="#d1495b"/><rect x="212" y="104" width="24" height="42" rx="11" fill="#d1495b"/><path d="M60 100q-20 24 0 50M42 88q-30 36 0 74M260 100q20 24 0 50M278 88q30 36 0 74" fill="none" stroke="#22333b" stroke-width="5" stroke-linecap="round"/><path d="M144 116q6-7 12 0M166 116q6-7 12 0M148 140q12 10 26 0" fill="none" stroke="#22333b" stroke-width="4" stroke-linecap="round"/>`),
  bench: svg(`<rect width="320" height="200" fill="#f7dcc4"/><circle cx="60" cy="58" r="26" fill="#f08a5d"/><path d="M0 140Q80 120 160 138T320 128V200H0Z" fill="#6a994e"/><circle cx="250" cy="82" r="42" fill="#386641"/><rect x="244" y="112" width="12" height="42" fill="#7f5539"/><path d="M110 132H206V142H110ZM110 112H206V120H110ZM118 142V168M198 142V168" fill="#9c6644" stroke="#9c6644" stroke-width="6"/><path d="M136 106q0-10 10-10h14v14h-24z" fill="#fff"/><path d="M144 90q4-6 0-12M154 90q4-6 0-12" stroke="#fff" stroke-width="3" fill="none"/>${bike(24, '#bc4749')}`),
  town: svg(`<rect width="320" height="200" fill="#efe9dc"/><g fill="#cfc8b8"><rect x="14" y="14" width="66" height="48"/><rect x="100" y="14" width="86" height="48"/><rect x="206" y="14" width="100" height="48"/><rect x="14" y="138" width="66" height="48"/><rect x="206" y="82" width="42" height="104"/></g><rect x="100" y="82" width="86" height="104" fill="#7bc47f"/><rect x="14" y="82" width="66" height="38" fill="#f4a259"/><rect x="268" y="82" width="38" height="104" fill="#5b8e7d"/><path d="M90 200V72H196V0" fill="none" stroke="#bc4b51" stroke-width="10" stroke-linejoin="round"/><circle cx="196" cy="40" r="11" fill="#bc4b51" stroke="#fff" stroke-width="4"/>`),
  door: svg(`<rect width="320" height="200" fill="#5f4bb6"/><path d="M0 200L120 96H200L320 200Z" fill="#86a5d9"/><rect x="118" y="28" width="84" height="116" rx="42" fill="#ffe066"/><rect x="118" y="70" width="84" height="74" fill="#ffe066"/><path d="M160 144V86" stroke="#f08a4b" stroke-width="6"/><circle cx="160" cy="72" r="14" fill="#f08a4b"/><path d="M52 40l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2zM262 52l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" fill="#fff"/>${bike(126, '#23154a')}`),
  night: svg(`<rect width="320" height="200" fill="#1c2541"/><circle cx="250" cy="48" r="24" fill="#f6e7b4"/><circle cx="240" cy="42" r="22" fill="#1c2541"/><g fill="#3a506b"><rect x="10" y="78" width="54" height="90"/><rect x="74" y="98" width="44" height="70"/><rect x="236" y="88" width="70" height="80"/></g><g fill="#ffd166"><rect x="22" y="92" width="12" height="12"/><rect x="42" y="116" width="12" height="12"/><rect x="86" y="112" width="12" height="12"/><rect x="252" y="104" width="12" height="12"/><rect x="280" y="128" width="12" height="12"/></g><path d="M0 168H320V200H0Z" fill="#0b132b"/><path d="M196 140L320 116V178Z" fill="#ffd166" opacity=".35"/>${bike(136, '#5bc0be')}`),
};

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, stop) => { const t = setTimeout(done, ms); signal.addEventListener('abort', () => { clearTimeout(t); stop(Error('Stopped')); }); });

/** The sketches come in shape by shape, one after the other, as they do from a real Claude. */
async function sketched(parts: Part[], lasts: number, onPart: (parts: Part[]) => void, signal: AbortSignal) {
  const all = parts.map((p) => (p.art ?? '').split(/(?<=>)/)), steps = all.reduce((n, a) => n + a.length, 0);
  for (const [i, shapes] of all.entries()) for (let n = 1; n <= shapes.length; n++) {
    await wait(lasts / steps, signal);
    onPart([...parts.slice(0, i), { ...parts[i]!, art: shapes.slice(0, n).join('') }]);
  }
}

/** For the practice window and the tests. The ideas are examples: nobody reads what was thrown in. */
export const practiceMinds = (pace = 2200): Minds => async ({ mind: who, guests, how, count, there, topic, asks }, onPart, signal) => {
  // an agent of the person has no ideas in practice, so it says so
  const mind: Mind = isMind(who) ? who : 'dreamer', own = isMind(who) ? '' : mindName(who, false, undefined, guests), mine = (p: Part, i: number): Part => (own ? { ...p, text: `Practice idea ${there.length + i + 1} of ${own}`, more: 'With your own Claude, this is a real idea of this agent.' } : p);
  const had = new Set(there.map((t) => t.text)), takes = LOOK_TAKES[mind], [ask, ...answers] = takes.asks;
  if (topic === 'look') {
    const left = takes.ideas.filter(([name]) => !had.has(name)), parts = (left.length ? left : takes.ideas.map(([name, ...more]): typeof takes.ideas[number] => [`${name}, ${AGAIN[how][there.length % 3]}`, ...more])).slice(0, count).map(([text, more, art]): Part => ({ text, more, art })).map(mine);
    await wait(pace * 0.4, signal);
    await sketched(parts, pace * 0.6, onPart, signal);
    return { parts, on: 'ME', says: '', ...(asks ? { question: { text: ask, asks: { answers } } } : {}) };
  }
  const all = TAKES[mind], free = all.filter(([name]) => !had.has(name));
  const twists = all.flatMap(([name, what, sketch]) => AGAIN[how].map((a): (typeof all)[number] => [`${name}, ${a}`, what, sketch])).filter(([name]) => !had.has(name));
  const parts = [...(how === 'wild' ? free : []), ...twists, ...all].slice(0, count).map(([text, more, sketch]): Part => ({ text, more, art: SKETCHES[sketch] })).map(mine);
  await wait(pace * 0.4, signal);
  onPart(parts.map(({ text, more }) => ({ text, more })));
  await sketched(parts, pace * 0.6, onPart, signal);
  const other = there.filter((t) => t.by === 'claude' && !TAKES[mind].some(([name]) => t.text.startsWith(name))).at(-1);
  return { parts, on: other?.text ?? 'ME', says: own ? `A practice note of ${own}.` : NOTES[mind][there.length % 2]! };
};

/** One page for every board. It says itself that it is an example. */
export const practiceConcepts = (pace = 2500): Concepts => async ({ kept }, onPart, signal) => {
  await wait(pace / 2, signal);
  onPart({ name: 'Colour the town', say: '', lines: 40 });
  await wait(pace / 2, signal);
  return { name: 'Colour the town', say: `An example for practice: you ride through grey streets and they get their colour. A real Claude makes this out of ${kept.length === 1 ? 'the idea you kept' : `the ${kept.length} ideas you kept`}.`, html: PAGE };
};
const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Colour the town</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#efe9dc;font:600 18px system-ui,sans-serif;color:#33302a}canvas{display:block;width:100vw;height:100vh}p{position:fixed;left:20px;bottom:16px;margin:0;padding:8px 14px;border-radius:8px;background:#fffdf6}</style></head><body><canvas id="c"></canvas><p id="p">Ride with the arrow keys, or point where to go.</p><script>
const c=document.getElementById('c'),g=c.getContext('2d'),N=12,M=7,seen=new Set(),keys={};let x=1.5,y=1.5,to=null;const hues=['#7bc47f','#f4a259','#5b8e7d','#bc4b51','#5f8fd6'];
addEventListener('keydown',e=>{keys[e.key]=1;to=null});addEventListener('keyup',e=>{keys[e.key]=0});addEventListener('pointerdown',e=>{to=[e.clientX/innerWidth*N,e.clientY/innerHeight*M]});addEventListener('pointermove',e=>{if(e.buttons)to=[e.clientX/innerWidth*N,e.clientY/innerHeight*M]});
function step(){c.width=innerWidth;c.height=innerHeight;const w=c.width/N,h=c.height/M;let dx=(keys.ArrowRight||0)-(keys.ArrowLeft||0),dy=(keys.ArrowDown||0)-(keys.ArrowUp||0);if(to){dx=to[0]-x;dy=to[1]-y;const d=Math.hypot(dx,dy);if(d<.1)to=null;dx/=d||1;dy/=d||1}x=Math.max(.3,Math.min(N-.3,x+dx*.05));y=Math.max(.3,Math.min(M-.3,y+dy*.05));seen.add(Math.floor(x)+' '+Math.floor(y));
for(let i=0;i<N;i++)for(let j=0;j<M;j++){g.fillStyle=seen.has(i+' '+j)?hues[(i*3+j)%5]:'#cfc8b8';g.fillRect(i*w+8,j*h+8,w-16,h-16)}g.fillStyle='#33302a';g.beginPath();g.arc(x*w,y*h,13,0,7);g.fill();g.fillStyle='#fffdf6';g.beginPath();g.arc(x*w,y*h,6,0,7);g.fill();
document.getElementById('p').textContent=seen.size<2?'Ride with the arrow keys, or point where to go.':seen.size+' of '+N*M+' streets have their colour';requestAnimationFrame(step)}step();
</script></body></html>`;
