/** How a part comes in. */
export type Move = 'rise' | 'fade' | 'slide' | 'pop';
/** What the person clicked in a drawing. `text`: its words, when it holds nothing else. `move`: how it comes in, and after how many seconds. */
export interface Touched { at: number[]; name: string; text: string | null; outer: boolean; move: { how: Move; wait: number } | null }
export type Told =
  | { cairvio: 'ready'; colours: { name: string; value: string }[]; dark: boolean }
  | { cairvio: 'pick'; part: Touched | null }
  /** Whether anything in it moves. */
  | { cairvio: 'moves'; any: boolean }
  | { cairvio: 'html'; html: string };
export type Do =
  | { do: 'pick'; at: number[] | null }
  | { do: 'outer' }
  | { do: 'theme'; dark: boolean }
  | { do: 'notes'; list: { n: number; at: number[] }[] }
  | { do: 'text'; at: number[]; value: string }
  | { do: 'size'; at: number[]; by: number }
  | { do: 'colour'; at: number[]; value: string }
  | { do: 'move'; at: number[]; by: 1 | -1 }
  | { do: 'come'; at: number[]; how: Move | null; wait: number }
  | { do: 'play' }
  | { do: 'copy' | 'remove'; at: number[] };

/**
 * Runs in a drawing, the only script that can. It shows what the mouse is on, tells the window what was clicked, and does the
 * changes the person makes by hand. Everything it uses must stand inside this function, because it travels as text.
 */
export function touch() {
  document.currentScript?.remove();
  const root = document.documentElement;
  const own = root.getAttribute('data-theme');
  const host = document.createElement('cairvio-marks');
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  root.append(host);
  const marks = host.attachShadow({ mode: 'closed' });
  const frame = (css: string) => { const f = document.createElement('div'); f.style.cssText = `position:fixed;display:none;box-sizing:border-box;border-radius:4px;${css}`; marks.append(f); return f; };
  const over = frame('border:1.5px solid rgb(122 176 255 / 80%);background:rgb(122 176 255 / 10%)');
  const chosen = frame('border:2.5px solid #7ab0ff');
  let on: Element | null = null;
  let notes: { n: number; at: number[]; pin: HTMLElement }[] = [];

  const tell = (m: Told) => window.parent.postMessage(m, '*');
  const way = (el: Element) => { const at: number[] = []; for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) at.unshift(e.parentElement ? [...e.parentElement.children].indexOf(e) : 0); return at; };
  const find = (at: number[]) => { let e: Element | undefined = document.body; for (const i of at) e = e?.children[i]; return e && e !== document.body ? e : null; };
  const name = (el: Element) => {
    const said = el.getAttribute('data-part') || el.getAttribute('aria-label') || el.getAttribute('alt');
    if (said) return said.slice(0, 60);
    const words = (el.textContent ?? '').trim().replace(/\s+/g, ' ');
    if (words && words.length <= 40) return words;
    const inside = el.closest('[data-part]')?.getAttribute('data-part');
    return inside ? `In ${inside}` : words ? `${words.slice(0, 38)}…` : 'This part';
  };
  // a page that scrolls on a phone shows no bar for it. This sheet is not in the page, so it isn't kept with it
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('@media (max-width: 600px) { html { scrollbar-width: none } }');
  document.adoptedStyleSheets = [sheet];
  // the lines of a picture are not parts by themselves: take the part with a name in it, or around it when that is only this picture
  const whole = (el: Element) => {
    const svg = el.closest('svg');
    if (!svg) return el;
    const named = el.closest('[data-part]');
    if (!named) return svg;
    return svg.contains(named) || (named.textContent ?? '').trim() === (svg.textContent ?? '').trim() ? named : svg;
  };
  const lay = () => {
    const put = (f: HTMLElement, el: Element | null) => {
      const r = el?.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) { f.style.display = 'none'; return; }
      // a part that fills the page would have its frame just outside it, where nobody sees it
      const left = Math.max(0, r.left - 3), top = Math.max(0, r.top - 3);
      const width = Math.min(root.clientWidth, r.right + 3) - left, height = Math.min(innerHeight, r.bottom + 3) - top;
      Object.assign(f.style, width > 0 && height > 0 ? { display: 'block', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` } : { display: 'none' });
    };
    put(chosen, on);
    for (const n of notes) {
      const r = find(n.at)?.getBoundingClientRect();
      Object.assign(n.pin.style, r ? { display: 'grid', left: `${Math.max(2, r.right - 14)}px`, top: `${Math.max(2, r.top - 14)}px` } : { display: 'none' });
    }
  };
  const MOVES = '@keyframes come-rise{from{opacity:0;transform:translateY(28px)}}@keyframes come-fade{from{opacity:0}}@keyframes come-slide{from{opacity:0;transform:translateX(-46px)}}@keyframes come-pop{0%{opacity:0;transform:scale(.7)}65%{opacity:1;transform:scale(1.06)}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
  const moveOf = (el: Element) => {
    const css = (el as HTMLElement).style;
    const how = /come-(rise|fade|slide|pop)/.exec(css?.animationName ?? '')?.[1] as Move | undefined;
    return how ? { how, wait: parseFloat(css.animationDelay) || 0 } : null;
  };
  /** All that moved so far: the page itself forgets what has ended. */
  const moved = new Set<Animation>();
  const look = () => { for (const a of document.getAnimations()) moved.add(a); };
  const play = () => { look(); for (const a of moved) if (a.playState !== 'idle') { a.currentTime = 0; a.play(); } };
  document.addEventListener('animationstart', () => { look(); tell({ cairvio: 'moves', any: true }); }, true);
  document.addEventListener('animationend', () => lay(), true);
  const pick = (el: Element | null, say = true) => {
    on = el && el !== document.body && el !== root ? el : null;
    over.style.display = 'none';
    lay();
    if (say) tell({ cairvio: 'pick', part: on && { at: way(on), name: name(on), text: on.children.length ? null : (on.textContent ?? '').trim() || null, outer: Boolean(on.parentElement && on.parentElement !== document.body), move: moveOf(on) } });
  };
  const keep = () => {
    const copy = root.cloneNode(true) as HTMLElement;
    copy.querySelector('cairvio-marks')?.remove();
    if (own === null) copy.removeAttribute('data-theme'); else copy.setAttribute('data-theme', own);
    tell({ cairvio: 'html', html: `<!doctype html>\n${copy.outerHTML}` });
  };

  document.addEventListener('mousemove', (e) => {
    const el = whole(e.target as Element);
    if (el === root || el === document.body || el === on) { over.style.display = 'none'; return; }
    const r = el.getBoundingClientRect();
    Object.assign(over.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
  }, true);
  document.addEventListener('mouseleave', () => { over.style.display = 'none'; });
  document.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); pick(whole(e.target as Element)); }, true);
  document.addEventListener('submit', (e) => e.preventDefault(), true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pick(null); });
  window.addEventListener('scroll', lay, true);
  window.addEventListener('resize', lay);

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    const m = e.data as Do;
    if (m.do === 'pick') { pick(m.at && find(m.at), false); return; }
    if (m.do === 'play') { play(); return; }
    if (m.do === 'outer') { pick(on?.parentElement ?? null); return; }
    if (m.do === 'theme') { root.setAttribute('data-theme', m.dark ? 'dark' : 'light'); return; }
    if (m.do === 'notes') {
      for (const n of notes) n.pin.remove();
      notes = m.list.map((n) => { const pin = frame('place-items:center;width:28px;height:28px;border-radius:50%;background:#e5ae52;color:#1a160d;font:600 15px sans-serif;box-shadow:0 2px 8px rgb(0 0 0 / 40%)'); pin.textContent = String(n.n); return { ...n, pin }; });
      lay();
      return;
    }
    const el = find(m.at) as HTMLElement | SVGElement | null;
    if (!el) return;
    const css = getComputedStyle(el);
    if (m.do === 'text') { if (!el.children.length) el.textContent = m.value; }
    else if (m.do === 'size') {
      // by a share of what it is, so it fits the browser and the phone both
      const inside = el instanceof SVGElement && el.tagName !== 'svg';
      const how = inside ? 'scale' : 'zoom';
      if (inside) { el.style.transformBox = 'fill-box'; el.style.transformOrigin = 'center'; }
      el.style.setProperty(how, String(Math.round((parseFloat(css.getPropertyValue(how)) || 1) * m.by * 100) / 100));
    } else if (m.do === 'colour') {
      const filled = css.backgroundColor !== 'rgba(0, 0, 0, 0)' || css.backgroundImage !== 'none';
      if (el instanceof SVGElement) { el.style.color = m.value; if (css.fill !== 'none') el.style.fill = m.value; else el.style.stroke = m.value; }
      else if (filled) el.style.background = m.value;
      else el.style.color = m.value;
    } else if (m.do === 'move') {
      const next = m.by < 0 ? el.previousElementSibling : el.nextElementSibling;
      if (!next) return;
      if (m.by < 0) next.before(el); else next.after(el);
    } else if (m.do === 'come') {
      if (m.how && !document.querySelector('style[data-moves]')) { const s = document.createElement('style'); s.setAttribute('data-moves', ''); s.textContent = MOVES; document.head.append(s); }
      el.style.animation = m.how ? `come-${m.how} 600ms cubic-bezier(.2,.7,.3,1) ${m.wait}s both` : '';
      play();
      tell({ cairvio: 'moves', any: moved.size > 0 });
    } else if (m.do === 'copy') { const twin = el.cloneNode(true) as Element; el.after(twin); pick(twin, on === el); keep(); return; }
    else { const was = on === el; el.remove(); pick(null, was); keep(); return; }
    if (on === el) pick(el); else lay();
    keep();
  });

  const values = getComputedStyle(root);
  const named = new Set<string>();
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) if (rule instanceof CSSStyleRule && /:root|^html/.test(rule.selectorText)) for (const p of rule.style) if (p.startsWith('--')) named.add(p);
  const colours = [...named].map((n) => ({ name: n, value: values.getPropertyValue(n).trim() })).filter((c) => /^(#|rgb|hsl|oklch|color\()/i.test(c.value) && CSS.supports('color', c.value));
  tell({ cairvio: 'ready', colours: colours.filter((c, i) => colours.findIndex((x) => x.value === c.value) === i).slice(0, 14), dark: [...document.styleSheets].some((s) => [...s.cssRules].some((r) => r.cssText.includes('data-theme'))) });
}
