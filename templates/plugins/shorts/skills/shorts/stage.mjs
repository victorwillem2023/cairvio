// What a scene can do: use the app like a person, with a hand and words drawn over it, and film every step.
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { localUrl } from './browser.mjs';

export const ease = t => (t = Math.max(0, Math.min(1, t))) < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
/** Parts of the tall picture (540 x 960) where TikTok, Reels and Shorts lay their own buttons and words. */
export const SAFE = { left: 28, right: 512, low: 480, rightLow: 480, top: 65, bottom: 775 };
/** What is wrong with where words stand, or null. `box` is in parts of 540 x 960. */
export function outOf(box) {
  if (box.top < SAFE.top) return 'too high';
  if (box.bottom > SAFE.bottom) return 'too low';
  if (box.left < SAFE.left) return 'too wide';
  return box.right > (box.bottom > SAFE.low ? SAFE.rightLow : SAFE.right) ? 'under the buttons on the right' : null;
}
/** How long words have to stand to be read once, in seconds. */
export const readTime = words => Math.max(.8, .4 + .25 * words.trim().split(/\s+/).length);

const KEYS = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, Home: 36, End: 35, PageUp: 33, PageDown: 34, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Shift: 16, Control: 17, Alt: 18, ' ': 32 };
/** What a browser is told about a key, by its name or what it types. */
export function keyOf(name) {
  if (Object.hasOwn(KEYS, name)) return { key: name, code: name === ' ' ? 'Space' : KEYS[name] >= 16 && KEYS[name] <= 18 ? `${name}Left` : name, windowsVirtualKeyCode: KEYS[name], ...(name === 'Enter' ? { text: '\r' } : name === ' ' ? { text: ' ' } : {}) };
  if (/^[a-z]$/i.test(name)) return { key: name, code: `Key${name.toUpperCase()}`, windowsVirtualKeyCode: name.toUpperCase().charCodeAt(0), text: name };
  if (/^\d$/.test(name)) return { key: name, code: `Digit${name}`, windowsVirtualKeyCode: name.charCodeAt(0), text: name };
  throw Error(`There is no key "${name}". Use a letter, a digit, or one of ${Object.keys(KEYS).filter(k => k !== ' ').join(', ')}. For other signs there is type().`);
}
/** Whether a page went away while it was asked something, because the app loads another one. */
const left = e => /context|navigated/i.test(e.message);

const COLOUR = /^#[0-9a-f]{3,8}$/i;
const LOOK = { paper: '#ffffff', ink: '#17181a', accent: '#1f5eff', onAccent: '#ffffff' };
export function lookOf(look = {}) {
  const l = { ...LOOK, ...look };
  for (const k of Object.keys(LOOK)) if (!COLOUR.test(l[k])) throw Error(`look.${k} has to be a colour like #1f5eff.`);
  return l;
}

/** The words, hand and still picture lie in a layer of their own, which the styles of the app don't reach. */
const LAYER = (look, unit) => `(() => {
  if (document.getElementById('cairvio-shorts')) return;
  const host = document.createElement('div'); host.id = 'cairvio-shorts'; host.popover = 'manual';
  host.style.cssText = 'all:initial;display:block;position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:none;overflow:hidden;pointer-events:none;z-index:2147483647;--u:${unit}px';
  const root = host.attachShadow({ mode: 'open' }), sheet = new CSSStyleSheet();
  sheet.replaceSync(\`*{box-sizing:border-box;font-family:\${window.__letters ?? getComputedStyle(document.body).fontFamily}}
    #still{position:absolute;inset:0;width:100%;height:100%;display:none}
    #words{position:absolute;left:calc(var(--u)*34);right:calc(var(--u)*34);top:calc(var(--u)*92);text-align:center}
    #words.middle{top:calc(var(--u)*400)} #words.low{top:auto;bottom:calc(var(--u)*200);left:calc(var(--u)*64);right:calc(var(--u)*64)}
    #words span{display:inline-block;padding:calc(var(--u)*12) calc(var(--u)*22) calc(var(--u)*14);border-radius:calc(var(--u)*12);background:${look.paper};color:${look.ink};font-weight:700;font-size:calc(var(--u)*36);line-height:1.15;letter-spacing:-.015em;text-wrap:balance;box-shadow:0 calc(var(--u)*8) calc(var(--u)*26) rgba(0,0,0,.32)}
    #words.accent span{background:${look.accent};color:${look.onAccent}}
    #hand{position:absolute;width:calc(var(--u)*46);height:calc(var(--u)*46);margin:calc(var(--u)*-23);border-radius:50%;background:rgba(20,20,20,.3);border:calc(var(--u)*3) solid #fff;box-shadow:0 calc(var(--u)*3) calc(var(--u)*12) rgba(0,0,0,.4);opacity:0}
    #card{position:absolute;inset:0;display:none;text-align:center;color:${look.ink};background:${look.paper}}
    #card div{position:absolute;left:calc(var(--u)*64);right:calc(var(--u)*64);top:calc(var(--u)*300)}
    #card b{display:block;font-size:calc(var(--u)*62);line-height:1.02;letter-spacing:-.035em;font-weight:800;text-wrap:balance} #card i{display:block;font-style:normal;font-weight:600;font-size:calc(var(--u)*27);line-height:1.25;margin-top:calc(var(--u)*20);text-wrap:balance}
    #card u{display:inline-block;text-decoration:none;background:${look.accent};color:${look.onAccent};font-weight:700;font-size:calc(var(--u)*27);line-height:1.2;padding:calc(var(--u)*15) calc(var(--u)*26);border-radius:calc(var(--u)*12);margin-top:calc(var(--u)*54);text-wrap:balance}\`);
  root.adoptedStyleSheets = [sheet];
  root.innerHTML = '<img id="still" alt=""><div id="card"><div><b></b><i></i><u></u></div></div><div id="hand"></div><div id="words"></div>';
  document.documentElement.append(host);
  window.__layer = { at: id => root.getElementById(id), top() { if (host.matches(':popover-open')) host.hidePopover(); host.showPopover(); } };
})()`;

/**
 * The stage of one scene. `keep(picture)` takes each picture; `note(line)` what the owner should know.
 * `fps`: pictures a second. `words: false` films without words, for titles made elsewhere.
 */
export async function stageOf(page, { url, width, fps, look, words = true, keep, note, font }) {
  const base = localUrl(url), unit = width / 540, height = width * 16 / 9, tick = 1000 / fps, colours = lookOf(look), said = [];
  let held = false, count = 0, hand = null, down = false, letters = '';
  if (font) {
    let bytes;
    try { bytes = readFileSync(font); } catch { throw Error(`The font ${font} can't be read.`); }
    if (!/^\.(?:ttf|otf|woff2?)$/i.test(extname(font))) throw Error('A font is a .ttf, .otf, .woff or .woff2 file.');
    letters = `(async () => { const f = new FontFace('CairvioShorts', 'url(data:font/${extname(font).slice(1).toLowerCase()};base64,${bytes.toString('base64')})', { weight: '100 900' }); await f.load(); document.fonts.add(f); window.__letters = 'CairvioShorts'; })()`;
  }
  const now = () => count / fps;
  let shown = null, handNow = null;
  const dress = async () => { if (letters) await page.run(letters); await page.run(LAYER(colours, unit)); };
  const paint = {
    words: w => `const w = at('words'); w.className = '${w.where}${w.accent ? ' accent' : ''}'; w.style.visibility = '${words ? 'visible' : 'hidden'}'; const e = document.createElement('span'); e.textContent = ${JSON.stringify(w.text)}; w.replaceChildren(e)`,
    hand: ([x, y, seen, size]) => `at('hand').style.cssText = 'left:${x}px;top:${y}px;opacity:${seen};scale:${size}'`,
  };
  /** The app loaded another page by itself, after a click on a link: wait for it, and put the words and the hand back. */
  const follow = async () => {
    for (const end = Date.now() + 60_000; ; await pause(20)) {
      try {
        const [ready, origin, href] = await page.run("[document.readyState === 'complete', location.origin, location.href]");
        if (ready && origin !== base.origin) throw Error(`The app went to ${href.slice(0, 100)}, which is outside of it.`);
        if (ready) {
          await dress();
          await page.run(`(() => { const at = __layer.at; { ${shown ? paint.words(shown) : ''} } { ${handNow ? paint.hand(handNow) : ''} } return 1; })()`);
          if (held) await page.run('__hold()');
          await page.run('__layer.top()');
          return;
        }
      } catch (e) { if (!left(e)) throw e; }
      if (Date.now() > end) throw Error('The next page did not finish loading within a minute.');
    }
  };
  /** Runs something in the page that shows now, also when that is another one than a moment ago. */
  const layer = async js => {
    for (let n = 0; ; n++) {
      try { const r = await page.run(`(() => { if (!window.__layer) return null; const at = __layer.at; ${js}; return [1]; })()`); if (r) return; } catch (e) { if (!left(e) || n > 20) throw e; }
      if (n > 20) throw Error('The app keeps going to another page.');
      await follow();
    }
  };
  const place = async target => {
    if (Array.isArray(target)) return target;
    const box = await page.run(`(() => { const e = document.querySelector(${JSON.stringify(target)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; })()`);
    if (!box) throw Error(`There is no ${target} on the screen.`);
    const [x, y, wide] = box;
    if (!wide || x < 0 || y < 0 || x > width || y > height) throw Error(`${target} is there, but not in the picture. Scroll to it first.`);
    return [x, y];
  };
  const drawHand = (x, y, seen = 1, size = 1) => { handNow = seen ? [x, y, seen, size] : null; return layer(paint.hand([x, y, seen, size])); };
  const s = {
    width, height, ease, run: page.run,
    /** Goes to a page of the app and waits until it is there. Before the first film() time just runs. */
    async open(path = '/') {
      const to = new URL(path, base);
      if (to.origin !== base.origin) throw Error(`${path} is not in this app.`);
      if (said.length) await s.quiet();
      hand = handNow = null;
      await page.go(to.href);
      held = await page.run('__held()'); // an address that only differs behind its # keeps the page, and its clock
      await dress();
      await drawHand(0, 0, 0);
    },
    /** Waits for something in the app, without filming it. */
    async until(test, seconds = 30) {
      for (const end = Date.now() + seconds * 1000; ; await pause(15)) {
        try { if (await page.run(`Boolean(${test})`)) return; } catch (e) { if (!left(e)) throw e; }
        if (Date.now() > end) throw Error(`This did not happen within ${seconds} seconds: ${test}`);
        if (held) await layer('__step(16)');
      }
    },
    /** Styles for the film only, such as hiding a developer's bar. Never to show what the app doesn't do. */
    css: text => page.run(`(() => { const e = document.createElement('style'); e.textContent = ${JSON.stringify(text)}; document.head.append(e); return 1; })()`),
    /** Films so many seconds. `each(t, i)` runs before every picture, t from 0 to 1. */
    async film(seconds, each) {
      if (!held) { await layer('__hold()'); held = true; }
      await layer('__layer.top()');
      const n = Math.max(1, Math.round(seconds * fps));
      for (let i = 0; i < n; i++) {
        await each?.((i + 1) / n, i);
        const since = said.length && said.at(-1).to === null ? now() - said.at(-1).from : 1;
        if (since < .2) await layer(`const w = at('words').firstChild; if (w) { w.style.scale = ${(.88 + .12 * ease(.5 + since / .3)).toFixed(3)}; w.style.opacity = ${Math.min(1, .4 + since * 5).toFixed(2)}; }`);
        await layer(`__step(${tick})`);
        let picture = await page.shot();
        // another page came in while the picture was taken: that one isn't dressed yet
        while (!await page.run('Boolean(window.__layer)').catch(e => { if (left(e)) return false; throw e; })) { await follow(); await layer(`__step(${tick})`); picture = await page.shot(); }
        await keep(picture); count++;
      }
    },
    /** Words over the picture until the next ones. `accent` for the answer to the ones before, `place`: top, middle or low. */
    async say(text, { accent = false, place: where = 'top' } = {}) {
      if (!['top', 'middle', 'low'].includes(where)) throw Error('place is top, middle or low.');
      await s.quiet();
      shown = { text: String(text), where, accent };
      await layer(paint.words(shown));
      const box = await page.run("(() => { const r = __layer.at('words').firstChild.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()");
      const wrong = outOf(Object.fromEntries(Object.entries(box).map(([k, v]) => [k, v / unit])));
      if (wrong) throw Error(`The words "${text}" stand ${wrong}. Say it shorter, or put them somewhere else.`);
      said.push({ text: String(text), from: now(), to: null });
    },
    async quiet() {
      const last = said.at(-1);
      shown = null;
      if (last?.to === null) {
        last.to = now();
        if (last.to - last.from < readTime(last.text) - .05) note(`"${last.text}" stands ${(last.to - last.from).toFixed(1)} s, and takes about ${readTime(last.text).toFixed(1)} s to read.`);
        await layer("at('words').replaceChildren()").catch(() => {});
      }
    },
    /** Moves the hand to a CSS selector or [x, y], as a mouse does. */
    async point(target, seconds = .5) {
      const [x, y] = await place(target), from = hand ?? [width * .86, height * .8], fresh = !hand;
      await s.film(seconds, async (t, i) => {
        const k = ease(t); hand = [from[0] + (x - from[0]) * k, from[1] + (y - from[1]) * k];
        await drawHand(...hand, fresh ? Math.min(1, (i + 1) / (fps * .12)) : 1, down ? .8 : 1);
        await page.mouse('mouseMoved', ...hand, down);
      });
    },
    async click(target, seconds) {
      await s.point(target, seconds);
      // the thing may have moved while the hand was on its way
      const at = await place(target);
      await drawHand(...at, 1, .8); hand = at;
      await page.mouse('mousePressed', ...at, true); await s.film(.08); await page.mouse('mouseReleased', ...at, false);
      await s.film(.12, () => drawHand(...at));
    },
    /** Holds the mouse down from one place to another, to turn or to pull something. */
    async drag(from, to, seconds = 1) {
      await s.point(from); const end = await place(to);
      await page.mouse('mousePressed', ...hand, true); down = true;
      try { await s.point(end, seconds); } finally { down = false; await page.mouse('mouseReleased', ...hand, false); }
    },
    async wheel(by, seconds = .6) {
      const [x, y] = hand ?? [width / 2, height / 2]; let was = 0;
      await s.film(seconds, async t => { const k = ease(t); await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: by * (k - was) }); was = k; });
    },
    /** Types where the cursor is. Click the box first. */
    async type(text, each = .06) { for (const c of String(text)) { await page.send('Input.insertText', { text: c }); await s.film(each); } },
    /** A key like Enter, Escape or w. `seconds` keeps it down. */
    async key(name, seconds = .1) {
      const { text, ...about } = keyOf(name);
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...about, ...(text ? { text } : {}) });
      try { await s.film(seconds); } finally { await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...about }); }
    },
    hideHand: async () => { hand = null; await drawHand(0, 0, 0); },
    /** Goes softly from what shows now to what shows after `change`, which isn't filmed itself. The page has to stay the same one. */
    async dissolve(change, seconds = .3) {
      await layer("at('words').style.opacity = 0; at('hand').style.visibility = 'hidden'");
      const still = (await page.shot()).toString('base64');
      await page.run(`(async () => { const i = __layer.at('still'); i.src = 'data:image/jpeg;base64,${still}'; await i.decode(); i.style.display = 'block'; i.style.opacity = 1; __layer.at('words').style.opacity = ''; __layer.at('hand').style.visibility = ''; return 1; })()`);
      await change();
      await s.film(seconds, t => layer(`at('still').style.opacity = ${1 - ease(t)}`));
      await layer("at('still').style.display = 'none'");
    },
    /** The last screen: the name, one line, and what to do now. */
    async card({ title, line = '', ask = '' }, seconds = 2.5) {
      await s.quiet(); await s.hideHand();
      await layer(`const c = at('card'), put = (q, t) => { const e = c.querySelector(q); e.textContent = t; e.style.display = t ? '' : 'none'; }; put('b', ${JSON.stringify(title)}); put('i', ${JSON.stringify(line)}); put('u', ${JSON.stringify(ask)}); c.style.display = 'block'; c.style.opacity = 0`);
      const low = await page.run("Math.max(...[...__layer.at('card').querySelectorAll('b,i,u')].map(e => e.getBoundingClientRect().bottom))");
      if (low / unit > SAFE.bottom) throw Error('There are too many words on the last card.');
      const parts = [title, line, ask].filter(Boolean), text = parts.join(' / '), needs = readTime(parts.join(' '));
      said.push({ text, from: now(), to: now() + seconds });
      if (seconds < needs) note(`The last card stands ${seconds} s, and takes about ${needs.toFixed(1)} s to read.`);
      await s.film(seconds, t => layer(`at('card').style.opacity = ${Math.min(1, t * seconds / .25).toFixed(3)}; at('card').firstChild.style.translate = '0 ' + ${(12 * unit * (1 - ease(.5 + t / 2))).toFixed(2)} + 'px'`));
    },
  };
  return { s, async end() { await s.quiet(); return { said, long: now() }; } };
}
