import { FRAMES, isFilm, POINTS, readReel, type Clip, type PictureClip, type Reel, type ReelDo, type ReelTold, type TitleClip, type Track } from '../shared/reel';
import { mix, peaks, trackSound } from '../shared/sound';

/**
 * The page a video or a piece of music plays in: the only script that runs there. It makes the sound, shows the picture that belongs to
 * a moment, and tells the window where it is. `?still` shows one moment (`at`), or several beside each other (`sheet`).
 */
const RATE = 44100;
const tell = (m: ReelTold, move: Transferable[] = []) => { if (window.parent !== window) window.parent.postMessage(m, '*', move); };
const asked = new URLSearchParams(location.search);
const PLACE = { top: '12%', middle: '50%', bottom: '88%' } as const, SIZE = { small: 4.6, medium: 8, big: 13 } as const;
const between = (x: number) => Math.min(1, Math.max(0, x));
const soft = (x: number) => x * x * (3 - 2 * x);

function drawing(text: string): SVGSVGElement | null {
  const read = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = read.documentElement;
  if (read.querySelector('parsererror') || !(svg instanceof SVGSVGElement) || [...svg.querySelectorAll('*')].some((x) => x.namespaceURI !== svg.namespaceURI)) return null;
  return document.importNode(svg, true);
}

/** The picture of a reel: the same moment always looks the same, so it can be shown, and saved picture by picture. */
function screen(into: HTMLElement, broken: (file: string) => void = () => {}) {
  const made = new Map<number, { key: string; box: HTMLElement; to: (seconds: number, hold?: boolean) => void; ready: () => Promise<void> }>();
  const media = new Map<string, Promise<string>>();
  const film = (file: string) => { let m = media.get(file); if (!m) { m = fetch(new URL(`/${file}`, location.href)).then(async (r) => { if (!r.ok) throw Error(file); return URL.createObjectURL(await r.blob()); }); media.set(file, m); } return m; };
  const build = (c: PictureClip | TitleClip, r: Reel) => {
    const box = document.createElement('div');
    box.className = 'text' in c ? 'title' : 'shot';
    if ('text' in c) {
      const p = document.createElement('p');
      p.textContent = c.text;
      p.style.cssText = `top:${PLACE[c.place]};font-size:${SIZE[c.size]}cqmin;color:${c.colour};${r.letters ? `font-family:"${r.letters}",Inter,"Segoe UI",system-ui,sans-serif` : ''}`;
      box.append(p);
      return { box, to: () => {}, ready: async () => {} };
    }
    if (c.file) {
      if (!isFilm(c.file)) { const img = document.createElement('img'); img.src = new URL(`/${c.file}`, location.href).href; box.append(img); return { box, to: () => {}, ready: () => img.decode().catch(() => {}) }; }
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      const there = film(c.file).then((src) => new Promise<void>((done, stop) => { v.onloadeddata = () => done(); v.onerror = stop; v.src = src; })).then(() => { v.onerror = () => broken(c.file!); return true; }, () => { broken(c.file!); return false; });
      let want = 0;
      box.append(v);
      return {
        box, ready: () => there.then((well) => new Promise<void>((done) => { if (!well || v.error || !v.duration || (!v.seeking && Math.abs(v.currentTime - Math.min(want, v.duration)) < 0.01)) { done(); return; } v.addEventListener('seeked', () => done(), { once: true }); v.addEventListener('error', () => done(), { once: true }); v.currentTime = Math.min(want, v.duration); })),
        to: (s: number, hold = false) => {
          want = s;
          // while it plays the film runs by itself, and is only put right when it is off
          if (playing && !hold) { if (v.paused && v.readyState > 1 && s < v.duration) void v.play().catch(() => {}); if (Math.abs(v.currentTime - s) > 0.25) v.currentTime = s; } else { v.pause(); if (Math.abs(v.currentTime - s) > 0.01) v.currentTime = s; }
        },
      };
    }
    // in a room of its own, so its style can't reach anything else
    const root = box.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>:host{display:block}svg{display:block;width:100%;height:100%}</style>';
    // read as a picture and not as a page: in a page a tag like <link> could reach the web
    const svg = drawing(r.shots[c.shot!] ?? '');
    if (svg) root.append(svg); else { const p = document.createElement('p'); p.className = 'wrong'; p.textContent = `The shot "${c.shot}" isn’t whole XML, so it can’t be shown.`; box.append(p); root.append(document.createElement('slot')); }
    svg?.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg?.pauseAnimations?.();
    let moves: Animation[] | null = null;
    return { box, ready: async () => {}, to: (s: number) => { moves ??= root.getAnimations(); for (const m of moves) { m.pause(); m.currentTime = s * 1000; } svg?.setCurrentTime?.(s); } };
  };
  const get = (c: PictureClip | TitleClip, r: Reel) => {
    const key = JSON.stringify([c, r.letters, 'shot' in c && c.shot ? r.shots[c.shot] : '']), old = made.get(c.id);
    if (old?.key === key) return old;
    old?.box.remove();
    const m = { key, ...build(c, r) };
    m.box.style.visibility = 'hidden';
    made.set(c.id, m);
    into.append(m.box);
    return m;
  };
  let playing = false;
  return {
    async show(r: Reel, t: number, plays: boolean) {
      playing = plays;
      const on = new Set<number>(), waits: Promise<void>[] = [];
      let layer = 0;
      const put = (c: PictureClip | TitleClip, alpha: number, at: number, hold = false) => {
        const m = get(c, r), x = between((at - c.from) / (c.to - c.from));
        on.add(c.id);
        m.box.style.visibility = 'visible'; m.box.style.opacity = String(alpha); m.box.style.zIndex = String(layer++);
        if (!('text' in c)) { const by = 1.14; m.box.style.transform = { still: '', closer: `scale(${1 + (by - 1) * x})`, away: `scale(${by - (by - 1) * x})`, left: `scale(${by}) translateX(${(0.5 - x) * 11}%)`, right: `scale(${by}) translateX(${(x - 0.5) * 11}%)` }[c.move]; } else m.box.style.transform = `translateY(${(1 - alpha) * 1.6 * (at < (c.from + c.to) / 2 ? 1 : 0)}%)`;
        m.to(c.skip + at - c.from, hold);
        // while it plays nothing waits: a film that is a little off would be put right again and again
        if (!plays) waits.push(m.ready());
      };
      const end = Math.min(t, r.long - 0.001), alphaOf = (c: Clip) => soft(Math.min(c.fadeIn ? between((end - c.from) / c.fadeIn) : 1, c.fadeOut ? between((c.to - end) / c.fadeOut) : 1));
      // the track that stands highest lies on top; titles are above all pictures
      const pictures = r.tracks.filter((k): k is Track & { kind: 'picture' } => k.kind === 'picture' && k.on).reverse(), titles = r.tracks.filter((k): k is Track & { kind: 'title' } => k.kind === 'title' && k.on);
      for (const k of pictures) for (const c of k.clips) if (end >= c.from && end < c.to) {
        // what was there before stays under it while it comes in
        const before = c.fadeIn && end - c.from < c.fadeIn ? k.clips.findLast((x) => x.id !== c.id && Math.abs(x.to - c.from) < 0.06) : undefined;
        if (before) put(before, 1, before.to - 0.001, true);
        put(c, alphaOf(c), end);
      }
      for (const k of titles) for (const c of k.clips) if (end >= c.from && end < c.to) put(c, alphaOf(c), end);
      for (const [id, m] of made) if (!on.has(id)) { m.box.style.visibility = 'hidden'; m.box.querySelector('video')?.pause(); }
      await Promise.all(waits);
    },
    /** Whether every film in it can be shown. */
    async whole(r: Reel) { for (const k of r.tracks) if (k.kind === 'picture') for (const c of k.clips) if (c.file && isFilm(c.file)) { const m = get(c, r); m.to(c.skip); await m.ready(); } },
    /** Makes the clips that come soon, so nothing waits when they are there. */
    soon(r: Reel, t: number) { for (const k of r.tracks) if (k.kind === 'picture') for (const c of k.clips) if (c.from > t && c.from < t + 2) get(c, r).to(c.skip, true); },
    tidy(r: Reel) { const ids = new Set(r.tracks.flatMap((k) => k.clips.map((c) => c.id))); for (const [id, m] of made) if (!ids.has(id)) { m.box.remove(); made.delete(id); } },
  };
}

/** The sound of each track, made again only when that track changed. */
function band() {
  const made = new Map<number, { key: string; sound: Float32Array }>(), files = new Map<string, Float32Array>(), missing = new Set<string>();
  const bring = async (file: string) => {
    if (files.has(file) || missing.has(file)) return;
    try {
      const r = await fetch(new URL(`/${file}`, location.href));
      if (!r.ok) throw Error(file);
      const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await r.arrayBuffer()), out = new Float32Array(b.length);
      for (let n = 0; n < b.numberOfChannels; n++) { const from = b.getChannelData(n); for (let i = 0; i < out.length; i++) out[i]! += from[i]! / b.numberOfChannels; }
      files.set(file, out);
    } catch { if (isFilm(file)) files.set(file, new Float32Array(0)); else missing.add(file); /* a film may well have no sound */ }
  };
  return {
    missing,
    async make(r: Reel) {
      for (const t of r.tracks) for (const c of t.clips) if ('file' in c && c.file && (t.kind !== 'picture' || isFilm(c.file))) await bring(c.file);
      for (const t of r.tracks) {
        const { on: _on, loud: _loud, side: _side, name: _name, ...own } = t, key = JSON.stringify([own, r.long, r.tempo]);
        if (made.get(t.id)?.key === key) continue;
        made.set(t.id, { key, sound: trackSound(t, r, RATE, files) });
        await new Promise((go) => setTimeout(go));
      }
      for (const id of made.keys()) if (!r.tracks.some((t) => t.id === id)) made.delete(id);
    },
    waves: (r: Reel) => Object.fromEntries(r.tracks.filter((t) => t.kind !== 'title').map((t) => [t.id, peaks(made.get(t.id)!.sound, POINTS)])),
    mixed: (r: Reel, only: number[] | null) => mix(r.tracks.filter((t) => (only ? only.includes(t.id) : t.on)).map((t) => ({ sound: made.get(t.id)!.sound, loud: t.loud, side: t.side })), Math.ceil(r.long * RATE)),
  };
}

const COLOUR = { picture: '#4d7dbd', title: '#8f76c9', music: '#c9973f', sound: '#3f9c9d' } as const;
/** Music has nothing to look at, so its picture is the tracks themselves. */
function drawTracks(r: Reel, waves: Record<number, number[]>): string {
  const heard = r.tracks.filter((t) => t.kind === 'music' || t.kind === 'sound'), high = 720 / Math.max(3, heard.length), esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<svg viewBox="0 0 1280 720" style="display:block;width:100vw;height:100vh;background:#0e0e10">${heard.map((t, i) => {
    const y = i * high + high / 2, w = waves[t.id] ?? [], top = Math.max(0.05, ...w);
    return `<text x="36" y="${y + 9}" fill="#ececee" font-size="28" font-family="Inter,Segoe UI,sans-serif">${esc(t.name.slice(0, 14))}</text><path stroke="${COLOUR[t.kind]}" stroke-width="3" d="${w.flatMap((v, x) => (x % 2 ? [] : [`M${260 + (x / w.length) * 990} ${y - (v / top) * high * 0.4 - 1}v${(v / top) * high * 0.8 + 2}`])).join('')}"/>`;
  }).join('')}</svg>`;
}

async function start() {
  let reel = readReel(document.getElementById('reel')!.textContent!);
  const stage = document.createElement('main'), sounds = band();
  /** As big as fits, in the shape of the film. The style works it out, because a page can start before it knows its own size. */
  const fit = (el: HTMLElement, across = 1, down = 1) => { const f = FRAMES[reel.frame ?? 'wide'], gap = across * down > 1 ? 8 : 0; el.style.aspectRatio = `${f.width} / ${f.height}`; el.style.width = `min(100vw / ${across} - ${gap}px, (100vh / ${down} - ${gap}px) * ${f.width / f.height})`; };
  const say = (state: string) => { document.documentElement.dataset.state = state; };

  if (asked.has('shots')) {
    // every shot under the other, a little after its start: the small pictures of the timeline
    const names = Object.keys(reel.shots);
    document.body.style.placeContent = 'start';
    for (const [i, name] of names.entries()) {
      const el = document.createElement('main');
      el.style.width = '100vw'; el.style.height = `${100 / names.length}vh`;
      document.body.append(el);
      await screen(el).show({ ...reel, tracks: [{ id: 1, name: '', on: true, loud: 1, side: 0, room: 0, kind: 'picture', clips: [{ id: i + 2, name, from: 0, to: reel.long, skip: 2, fadeIn: 0, fadeOut: 0, loud: 1, shot: name, file: null, move: 'still' }] }] }, 0, false);
    }
    say('ready');
    return;
  }
  if (asked.has('still')) {
    const many = Number(asked.get('sheet')) || 0;
    if (!reel.frame) { await sounds.make(reel); document.body.innerHTML = drawTracks(reel, sounds.waves(reel)); say('ready'); return; }
    const count = Math.min(16, many) || 1, across = Math.ceil(Math.sqrt(count)), all: HTMLElement[] = [];
    document.body.classList.toggle('sheet', count > 1);
    // the first shot is often only coming in at the start, so one picture is taken a bit further on
    const one = Number(asked.get('at') ?? NaN);
    for (let i = 0; i < count; i++) {
      const el = i ? document.createElement('main') : stage, t = count > 1 ? ((i + 0.5) / count) * reel.long : Number.isFinite(one) ? one : reel.long * 0.22;
      fit(el, across, Math.ceil(count / across));
      document.body.append(el);
      all.push(el);
      await screen(el).show(reel, t, false);
      if (count > 1) { const b = document.createElement('b'); b.textContent = `${t.toFixed(1)} s`; el.append(b); }
    }
    say('ready');
    return;
  }

  document.body.append(stage);
  fit(stage);
  const bad = new Set<string>(), picture = screen(stage, (file) => { if (!bad.has(file)) { bad.add(file); tell({ cairvio: 'broken', file }); } });
  if (asked.has('film')) {
    // for saving: the program asks for each moment, and takes its picture when it is there
    Object.assign(window, { reelAt: async (t: number) => { await picture.show(reel, t, false); return bad.size === 0; } });
    await picture.whole(reel);
    if (bad.size) { say('film'); return; }
    await picture.show(reel, 0, false);
    say('ready');
    return;
  }

  const out = new AudioContext({ sampleRate: RATE });
  let at = 0, until: number | null = null, node: AudioBufferSourceNode | null = null, began = 0, only: number[] | null = null, buffer: AudioBuffer | null = null, wants = false, told = 0, frame = 0;
  const now = () => (node ? Math.max(0, out.currentTime - began) : at);
  const time = () => tell({ cairvio: 'time', at: now(), playing: !!node });
  const halt = () => { cancelAnimationFrame(frame); if (!node) return; at = Math.min(reel.long, now()); node.onended = null; node.stop(); node = null; };
  const fresh = () => { const { left, right } = sounds.mixed(reel, only); buffer = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate: RATE }); buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0); buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1); };
  const draw = () => { if (reel.frame) void picture.show(reel, now(), !!node); };
  const play = (from: number) => {
    if (!buffer) { at = from; wants = true; return; }
    halt();
    at = from;
    void out.resume();
    node = new AudioBufferSourceNode(out, { buffer });
    node.connect(out.destination);
    began = out.currentTime - from;
    node.start(0, from);
    tick();
  };
  const tick = () => {
    if (!node) return;
    const t = now();
    if (t >= (until ?? reel.long) - 0.01) { const end = until ?? reel.long; halt(); at = until === null ? end : at; until = null; draw(); time(); return; }
    draw();
    if (reel.frame) picture.soon(reel, t);
    if (performance.now() - told > 40) { told = performance.now(); time(); }
    frame = requestAnimationFrame(tick);
  };
  /** One change after the other: each waits until the sound of the one before is there. */
  let busy: Promise<void> = Promise.resolve();
  const said = new Set<string>();
  /** The sound of the reel as it is now, also when it changed while this waited. */
  const whole = async (tracks: number[] | null) => { for (let was; was !== busy;) { was = busy; await was; } return sounds.mixed(reel, tracks); };
  const change = () => { busy = busy.then(async () => {
    const r = reel;
    await sounds.make(r);
    if (r !== reel) return;
    fresh();
    tell({ cairvio: 'waves', waves: sounds.waves(r), missing: [...sounds.missing].filter((f) => !said.has(f)) });
    for (const f of sounds.missing) said.add(f);
    if (node) play(Math.min(now(), reel.long)); else if (wants) { wants = false; play(at); }
  }).catch((e) => tell({ cairvio: 'trouble', why: e instanceof Error ? e.message : 'The sound could not be made.' })); };
  addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent) return;
    const m = e.data as ReelDo;
    if (m.do === 'reel') { reel = m.reel; at = Math.min(at, reel.long); picture.tidy(reel); fit(stage); draw(); change(); }
    else if (m.do === 'play') { until = m.to ?? null; const from = m.from ?? now(); play(from >= reel.long - 0.05 ? 0 : from); time(); }
    else if (m.do === 'pause') { wants = false; until = null; halt(); draw(); time(); }
    else if (m.do === 'seek') { const was = !!node; until = null; halt(); at = Math.min(reel.long, Math.max(0, m.at)); if (was) play(at); else draw(); time(); }
    else if (m.do === 'only') { only = m.tracks; if (buffer) { fresh(); if (node) play(now()); } }
    else if (m.do === 'sound') whole(m.tracks).then(({ left, right }) => tell({ cairvio: 'sound', nth: m.nth, left, right, rate: RATE }, [left.buffer as ArrayBuffer, right.buffer as ArrayBuffer]), () => tell({ cairvio: 'trouble', why: 'The sound could not be made.' }));
  });
  tell({ cairvio: 'reel', reel });
  draw();
  change();
}
start().catch((e: unknown) => {
  const p = document.createElement('p');
  p.className = 'wrong';
  p.textContent = 'This can’t be shown here.';
  document.body.replaceChildren(p);
  document.documentElement.dataset.state = 'broken';
  tell({ cairvio: 'trouble', why: e instanceof Error ? e.message : p.textContent });
});
