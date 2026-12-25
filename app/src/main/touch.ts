/** How a part comes in. */
export type Move = 'rise' | 'fade' | 'slide' | 'pop' | 'draw';
/** What can be added. A part that is in the drawing already is made again; else it gets a plain look in the colours of the page. */
export type Piece = 'title' | 'text' | 'button' | 'choices' | 'slider' | 'numbers' | 'card' | 'photo';
/** What the person clicked in a drawing. `text`: its words, when it holds nothing else. `move`: how it comes in, and after how many seconds, and in how many. `lines`: it holds lines a pen can draw. */
export interface Touched { at: number[]; name: string; text: string | null; outer: boolean; move: { how: Move; wait: number; long: number } | null; lines: boolean }
export type Told =
  | { cairvio: 'ready'; dark: boolean; corners: boolean; spaces: boolean }
  /** The colours of the whole page as they are on the screen now, by day or by night. */
  | { cairvio: 'colours'; list: { name: string; value: string }[] }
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
  | { do: 'come'; at: number[]; how: Move | null; wait: number; long: number }
  /** `src`: the picture for a photo. */
  | { do: 'add'; what: Piece; at: number[] | null; src?: string }
  /** Changes one colour, all corners or all spaces of the whole page. */
  | { do: 'paint'; name: string; value: string }
  | { do: 'all'; what: 'corners' | 'spaces'; by: number }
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
  const MOVES = '@keyframes come-rise{from{opacity:0;transform:translateY(28px)}}@keyframes come-fade{from{opacity:0}}@keyframes come-slide{from{opacity:0;transform:translateX(-46px)}}@keyframes come-pop{0%{opacity:0;transform:scale(.7)}65%{opacity:1;transform:scale(1.06)}}@keyframes come-draw{from{stroke-dashoffset:1}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
  /** The lines in a picture that have a colour of their own, without a filled inside. */
  const linesIn = (el: Element) => (el instanceof SVGElement ? [el, ...el.querySelectorAll('*')].filter((x) => x instanceof SVGGeometryElement && getComputedStyle(x).stroke !== 'none') as SVGGeometryElement[] : []);
  const seconds = (time: string) => parseFloat(time) / (/ms$/.test(time) ? 1000 : 1);
  const moveOf = (el: Element) => {
    const css = ([el, ...linesIn(el)].find((x) => /come-/.test((x as HTMLElement).style?.animationName ?? '')) as HTMLElement | undefined)?.style;
    const how = /come-(\w+)/.exec(css?.animationName ?? '')?.[1] as Move | undefined;
    return how && css ? { how, wait: seconds(css.animationDelay) || 0, long: seconds(css.animationDuration) || 0.6 } : null;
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
    if (say) tell({ cairvio: 'pick', part: on && { at: way(on), name: name(on), text: on.children.length ? null : (on.textContent ?? '').trim() || null, outer: Boolean(on.parentElement && on.parentElement !== document.body), move: moveOf(on), lines: linesIn(on).length > 0 } });
  };
  const keep = () => {
    const copy = root.cloneNode(true) as HTMLElement;
    copy.querySelector('cairvio-marks')?.remove();
    copy.querySelector('style[data-own-letters]')?.remove();
    copy.querySelector('script[data-touch]')?.remove();
    if (own === null) copy.removeAttribute('data-theme'); else copy.setAttribute('data-theme', own);
    tell({ cairvio: 'html', html: `<!doctype html>\n${copy.outerHTML}` });
  };

  const values = getComputedStyle(root);
  /** An app can also follow the computer: then the side comes from here, not from the computer Cairvio runs on. */
  const both = /light/.test(values.colorScheme) && /dark/.test(values.colorScheme);
  const asked = new Map<CSSMediaRule, string>();
  const followed = () => {
    const dark = root.getAttribute('data-theme') === 'dark';
    const walk = (rules: CSSRuleList) => {
      for (const r of rules) {
        if (r instanceof CSSMediaRule) {
          const said = asked.get(r) ?? r.media.mediaText;
          if (/prefers-color-scheme/.test(said)) { asked.set(r, said); r.media.mediaText = said.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/g, (_, side: string) => ((side === 'dark') === dark ? '(min-width: 0px)' : '(min-width: 99999px)')); }
        }
        if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules);
      }
    };
    for (const s of document.styleSheets) walk(s.cssRules);
    if (both) { const s = new CSSStyleSheet(); s.replaceSync(`:root{color-scheme:${dark ? 'dark' : 'light'}!important}`); document.adoptedStyleSheets = [sheet, s]; }
  };
  const named = new Set<string>();
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) if (rule instanceof CSSStyleRule && /:root|^html/.test(rule.selectorText)) for (const p of rule.style) if (p.startsWith('--')) named.add(p);
  const colours = () => {
    const all = [...named].map((n) => ({ name: n, value: values.getPropertyValue(n).trim() })).filter((c) => /^(#|rgb|hsl|oklch|color\()/i.test(c.value) && CSS.supports('color', c.value));
    return all.filter((c, i) => all.findIndex((x) => x.value === c.value) === i).slice(0, 14);
  };
  const tellColours = () => tell({ cairvio: 'colours', list: colours() });
  const sized = (kind: RegExp) => [...named].filter((n) => kind.test(n) && /^[\d.]+(?:px|rem)$/.test(values.getPropertyValue(n).trim()));
  const kinds = { corners: sized(/radius|corner|round/i), spaces: sized(/space|gap|pad/i) };

  const colour = (...names: RegExp[]) => { for (const n of names) { const c = colours().find((x) => n.test(x.name)); if (c) return `var(${c.name})`; } return null; };
  const piece = (what: Piece, src?: string): HTMLElement => {
    const like = (css: string, words?: string) => {
      const old = [...document.body.querySelectorAll<HTMLElement>(css)].find((e) => e.getBoundingClientRect().width > 0 && (words === undefined || !e.children.length));
      if (!old) return null;
      const twin = old.cloneNode(true) as HTMLElement;
      twin.removeAttribute('id');
      twin.removeAttribute('data-part');
      if (words !== undefined) twin.textContent = words;
      return twin;
    };
    const make = (tag: string, css: string, words = '') => { const e = document.createElement(tag); e.style.cssText = css; e.textContent = words; return e; };
    const go = colour(/go|main|primary|accent|brand/i) ?? '#1f7a4d', edge = colour(/line|edge|border|rule/i) ?? 'rgb(128 128 128 / 35%)';
    const button = 'min-height:44px;padding:0 18px;border-radius:10px;font:inherit;font-weight:600;';
    const plain = `${button}border:1px solid ${edge};background:none;color:inherit;`;
    switch (what) {
      case 'title': return like('h2, h3, h1', 'A new title') ?? make('h2', 'margin:16px 0 8px;font-size:22px', 'A new title');
      case 'text': return like('p', 'Say here what it is about.') ?? make('p', 'margin:8px 0', 'Say here what it is about.');
      case 'button': return like('button, a[role=button], .button, .btn', 'New button') ?? make('button', `${button}border:0;background:${go};color:#fff`, 'New button');
      case 'choices': {
        const row = make('div', 'display:flex;flex-wrap:wrap;gap:8px;margin:10px 0');
        row.setAttribute('data-part', 'Choices');
        ['First', 'Second', 'Third'].forEach((t, i) => row.append(make('button', i ? plain : `${plain}border-color:${go};box-shadow:inset 0 0 0 1px ${go}`, t)));
        return row;
      }
      case 'slider': {
        const label = make('label', 'display:grid;gap:6px;margin:10px 0', 'How much');
        label.setAttribute('data-part', 'Slider');
        const bar = make('input', `width:100%;accent-color:${go}`);
        bar.setAttribute('type', 'range');
        label.append(bar);
        return label;
      }
      case 'numbers': {
        const row = make('div', 'display:flex;flex-wrap:wrap;gap:24px;margin:10px 0');
        row.setAttribute('data-part', 'Numbers');
        for (const [n, t] of [['12.4 km', 'Distance'], ['1 h 08', 'Time']]) { const one = make('div', 'display:grid'); one.append(make('strong', 'font-size:20px', n), make('small', 'opacity:.7', t)); row.append(one); }
        return row;
      }
      case 'card': {
        const old = like('[class*=card], article, li');
        if (old) return old;
        const box = make('div', `display:grid;gap:6px;margin:10px 0;padding:16px;border:1px solid ${edge};border-radius:12px`);
        box.setAttribute('data-part', 'Card');
        box.append(make('strong', '', 'A new card'), make('span', 'opacity:.75', 'What it says'));
        return box;
      }
      default: {
        const photo = make('img', 'display:block;width:100%;max-height:360px;margin:10px 0;border-radius:12px;object-fit:cover');
        photo.setAttribute('data-part', 'Photo');
        photo.setAttribute('alt', 'Photo');
        if (src) photo.setAttribute('src', src);
        return photo;
      }
    }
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
    if (m.do === 'theme') { root.setAttribute('data-theme', m.dark ? 'dark' : 'light'); followed(); tellColours(); return; }
    if (m.do === 'notes') {
      for (const n of notes) n.pin.remove();
      notes = m.list.map((n) => { const pin = frame('place-items:center;width:28px;height:28px;border-radius:50%;background:#e5ae52;color:#1a160d;font:600 15px sans-serif;box-shadow:0 2px 8px rgb(0 0 0 / 40%)'); pin.textContent = String(n.n); return { ...n, pin }; });
      lay();
      return;
    }
    if (m.do === 'paint') {
      // in the rule of the day or of the night, whichever is on, so the other one keeps its own colour
      const night = root.getAttribute('data-theme') === 'dark';
      const sheets = [...document.querySelectorAll('style')].filter((x) => !x.hasAttribute('data-own-letters'));
      /** Goes past each rule that says this colour here. `of`: the side it is only for, when it is for one. */
      const each = (text: string, to: (of: 'dark' | 'light' | null) => boolean) => {
        const media = [...text.matchAll(/@media[^{]*prefers-color-scheme:\s*(dark|light)[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g)].map((x) => [x.index, x.index + x[0].length, x[1]!] as const);
        return text.replace(/((?::root|html)[^{}]*)\{([^{}]*)\}/g, (all, who: string, body: string, from: number) => {
          try { if (!root.matches(who)) return all; } catch { return all; }
          const said = who.replace(/:not\([^)]*\)/g, ''), side = media.find(([a, b]) => from > a && from < b)?.[2] ?? /dark|light/.exec(said)?.[0];
          return `${who}{${body.replace(/(--[\w-]+)(\s*:\s*)[^;]+/g, (one, n: string, mid: string) => (n === m.name && to((side as 'dark' | 'light' | undefined) ?? null) ? `${n}${mid}${m.value}` : one))}}`;
        });
      };
      const has = new Set<'dark' | 'light' | null>();
      for (const s of sheets) each(s.textContent!, (of) => { has.add(of); return false; });
      const mine = night ? 'dark' : 'light', other = night ? 'light' : 'dark';
      // a rule for both sides is the one of this side when only the other side has its own
      const paints = has.has(mine) ? mine : has.has(null) && (!night || has.has(other)) ? null : undefined;
      const done = paints !== undefined;
      if (done) for (const s of sheets) { const next = each(s.textContent!, (of) => of === paints); if (next !== s.textContent) s.textContent = next; }
      if (!done && root.style.getPropertyValue(m.name)) root.style.setProperty(m.name, m.value);
      else if (!done) {
        // no rule for this side yet: it gets its own. The one of the day comes first, so one of the night still wins
        const own = document.createElement('style');
        own.textContent = `${night ? ':root[data-theme="dark"]' : ':root'}{${m.name}:${m.value}}`;
        if (night) document.head.append(own); else document.head.prepend(own);
      }
      followed();
      tellColours();
      keep();
      return;
    }
    if (m.do === 'all') {
      for (const n of kinds[m.what]) {
        const said = values.getPropertyValue(n).trim(), one = said.endsWith('rem') ? 16 : 1, size = parseFloat(said) * one;
        // a small corner needs a step one can see, and one that makes a pill stays a pill
        const next = m.what === 'spaces' ? size * m.by : size > 99 ? size : m.by > 1 ? Math.max(size * m.by, size + 4) : Math.max(0, Math.min(size * m.by, size - 4));
        root.style.setProperty(n, `${Math.round((next / one) * 100) / 100}${one === 1 ? 'px' : 'rem'}`);
      }
      lay();
      keep();
      return;
    }
    if (m.do === 'add') { const made = piece(m.what, m.src); const beside = m.at && find(m.at); if (beside) beside.after(made); else (document.querySelector('main') ?? document.body).append(made); const see = () => { window.scrollBy(0, Math.max(0, made.getBoundingClientRect().bottom + 24 - innerHeight)); lay(); }; see(); made.addEventListener('load', see, { once: true }); pick(made); keep(); return; }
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
      const step = (x: Element) => (m.by < 0 ? x.previousElementSibling : x.nextElementSibling);
      let next = step(el);
      // a script stands between the parts, but it is none: it needs the parts before it to be there
      while (next && /^(?:script|style|template|cairvio-marks)$/i.test(next.tagName)) next = step(next);
      if (!next) return;
      if (m.by < 0) next.before(el); else next.after(el);
    } else if (m.do === 'come') {
      if (m.how && !document.querySelector('style[data-moves]')) { const s = document.createElement('style'); s.setAttribute('data-moves', ''); s.textContent = MOVES; document.head.append(s); }
      const lines = linesIn(el);
      for (const x of [el, ...lines]) x.style.animation = '';
      for (const x of m.how === 'draw' ? lines : m.how ? [el] : []) {
        if (m.how === 'draw') { x.setAttribute('pathLength', '1'); x.style.strokeDasharray = '1'; }
        x.style.animation = `come-${m.how} ${m.long}s cubic-bezier(.2,.7,.3,1) ${m.wait}s both`;
      }
      if (m.how !== 'draw') for (const x of lines) if (x.style.strokeDasharray === '1') { x.style.strokeDasharray = ''; x.removeAttribute('pathLength'); }
      play();
      tell({ cairvio: 'moves', any: moved.size > 0 });
    } else if (m.do === 'copy') { const twin = el.cloneNode(true) as Element; el.after(twin); pick(twin, on === el); keep(); return; }
    else { const was = on === el; el.remove(); pick(null, was); keep(); return; }
    if (on === el) pick(el); else lay();
    keep();
  });

  tell({ cairvio: 'ready', corners: kinds.corners.length > 0, spaces: kinds.spaces.length > 0, dark: [...document.styleSheets].some((s) => [...s.cssRules].some((r) => /data-theme|prefers-color-scheme/.test(r.cssText))) });
}
