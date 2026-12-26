import type { TryStep } from '../shared/types';

/** Where a step has to be done, in the page's own measures. `names`: what the page calls the thing that would really be pressed. */
export interface Spot { x: number; y: number; left: number; top: number; width: number; height: number; names: string[]; /** It only opens something: where a link goes, or empty for a tab or a menu. */ opens?: string; /** Only words: nothing there that says it can be pressed. */ words?: true }

/**
 * Runs inside the app's page, in a world of its own. Finds what a step is about by the words a person sees on it, and brings it into
 * view. Null when it isn't there, lies under something else, or when the words fit more than one thing. Everything it uses must stand inside this function, because it travels as text.
 */
export function spot({ do: does, on }: Pick<TryStep, 'do' | 'on'>): Spot | null {
  const plain = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const wanted = plain(on);
  const shown = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getClientRects().length > 0;
  const byId = (ids: string | null) => (ids ?? '').split(/\s+/).map((id) => (id ? document.getElementById(id)?.textContent : '')).join(' ');
  const names = (el: Element) => {
    const field = el as HTMLInputElement;
    const labels = [...(field.labels ?? [])].map((l) => l.textContent);
    return [el.getAttribute('aria-label'), byId(el.getAttribute('aria-labelledby')), ...labels, (el as HTMLElement).innerText, el.getAttribute('title'), el.getAttribute('placeholder'), el.getAttribute('alt'),
      ...[...el.querySelectorAll('img[alt], svg title')].map((i) => i.getAttribute('alt') ?? i.textContent), /^(submit|button|reset)$/.test(field.type) ? field.value : '', does === 'fill' ? el.getAttribute('name') : ''].map(plain).filter(Boolean);
  };
  const area = (el: Element) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
  /** Null when more than one thing fits as well: a part of a name says too little, and a guess could press the wrong one. */
  const best = (all: Element[]): Element | null | undefined => {
    const rated = all.filter(shown).flatMap((el) => {
      const said = names(el);
      const rank = said.includes(wanted) ? 0 : said.some((n) => n.startsWith(wanted)) ? 1 : said.some((n) => n.includes(wanted)) ? 2 : 3;
      return rank < 3 ? [{ el, rank, size: area(el) }] : [];
    });
    rated.sort((a, b) => a.rank - b.rank || a.size - b.size);
    const first = rated[0];
    if (!first) return undefined;
    return first.rank === 0 || rated.every((r) => r.rank > first.rank || r.el.contains(first.el) || first.el.contains(r.el)) ? first.el : null;
  };
  /** Words that can really be seen: not faded out, folded away or cut off. What only has to be scrolled to counts. */
  const inSight = (el: Element, box: DOMRect) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.matches('details:not([open])')) return false;
    let { left, top, right, bottom } = box;
    let place = getComputedStyle(el).position;
    for (let up = el; ; ) {
      const css = getComputedStyle(up);
      if (up === el || place !== 'absolute' || css.position !== 'static') {
        const r = up.getBoundingClientRect();
        if (/hidden|clip/.test(css.overflowX) && up !== document.body && up !== document.documentElement) { left = Math.max(left, r.left); right = Math.min(right, r.right); }
        if (/hidden|clip/.test(css.overflowY) && up !== document.body && up !== document.documentElement) { top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
        place = css.position;
      }
      if (right - left <= 1 || bottom - top <= 1) return false;
      if (place === 'fixed' || !up.parentElement) return true;
      up = up.parentElement;
    }
  };
  /** Where the words stand on the screen, also when they run over more than one piece of text. */
  const saying = (): { el: Element; box: DOMRect } | null => {
    const tight = (t: string) => t.replace(/\s+/g, '').toLowerCase();
    const search = tight(on);
    if (!search) return null;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const pieces: { node: Text; from: number; to: number }[] = [];
    let all = '';
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      const words = tight(n.data);
      if (!words || !n.parentElement || /^(script|style|noscript|template|option|textarea)$/i.test(n.parentElement.tagName)) continue;
      pieces.push({ node: n, from: all.length, to: all.length + words.length });
      all += words;
    }
    /** The place in the piece of its so-manyth letter that is no space. */
    const placeOf = (node: Text, nth: number) => { let i = 0; for (let left = nth; i < node.data.length; i++) if (/\S/.test(node.data[i]!) && left-- === 0) break; return i; };
    for (let at = all.indexOf(search); at >= 0; at = all.indexOf(search, at + 1)) {
      const end = at + search.length;
      const range = document.createRange();
      const seen = pieces.filter((p) => p.from < end && p.to > at).every(({ node, from, to }) => {
        range.setStart(node, placeOf(node, Math.max(at, from) - from));
        range.setEnd(node, Math.min(node.data.length, placeOf(node, Math.min(end, to) - from - 1) + 1));
        return inSight(node.parentElement!, range.getBoundingClientRect());
      });
      const first = pieces.find((p) => p.to > at)!;
      if (!seen) continue;
      const el = range.commonAncestorContainer.parentElement!;
      const whole = document.createRange();
      whole.setStart(first.node, placeOf(first.node, at - first.from));
      whole.setEnd(range.endContainer, range.endOffset);
      return { el: first.node === range.endContainer ? el : first.node.parentElement!, box: whole.getBoundingClientRect() };
    }
    const field = [...document.body.querySelectorAll<HTMLInputElement>('input:not([type=hidden]):not([type=password]), textarea')].find((f) => tight(f.value).includes(search) && inSight(f, f.getBoundingClientRect()));
    if (field) return { el: field, box: field.getBoundingClientRect() };
    const list = [...document.body.querySelectorAll('select')].find((f) => tight(f.selectedOptions[0]?.text ?? '').includes(search) && inSight(f, f.getBoundingClientRect()));
    return list ? { el: list, box: list.getBoundingClientRect() } : null;
  };
  /** Null for whatever can do something: a plain button, a box to tick, an item in a menu, or a link that hands something in. */
  const opening = (el: Element): string | null => {
    if (el instanceof HTMLAnchorElement) {
      const acts = el.hasAttribute('download') || el.getAttributeNames().some((n) => /^(?:(?:data-)?(?:turbo-|hx-|remote|method|confirm|action|on)|on|@|x-on|v-on|wire:|ng-|\(click)/.test(n)), raw = el.getAttribute('href') ?? '';
      if (acts || /^(?:#?$|javascript:)/i.test(raw.trim()) || !/^https?:$/.test(el.protocol) || el.origin !== location.origin || /^(?:button|menuitem|checkbox|switch|radio|option)$/.test(el.getAttribute('role') ?? '')) return null;
      return `${el.pathname}${el.search}${el.hash}`;
    }
    if (el.matches('summary, [role=tab]')) return '';
    return el.matches('button, [role=button]') && !((el as HTMLButtonElement).form && (el as HTMLButtonElement).type === 'submit') && (/^(?:true|menu|listbox|tree|grid|dialog)$/.test(el.getAttribute('aria-haspopup') ?? '') || el.hasAttribute('aria-expanded')) ? '' : null;
  };
  const FIELDS = 'input:not([type=hidden]):not([type=password]), textarea, select, [contenteditable=""], [contenteditable=true], [role=textbox], [role=combobox]';
  const PRESSED = 'button, a[href], summary, label, select, input, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=checkbox], [role=radio], [role=switch], [role=treeitem], [onclick], [tabindex="0"]';
  const known = does === 'fill' ? best([...document.querySelectorAll(FIELDS)]) : does === 'press' ? best([...document.querySelectorAll(PRESSED)]) : undefined;
  const said = known !== undefined || does === 'fill' ? null : saying();
  const el = known ?? said?.el;
  if (!el || (does === 'press' && (el as HTMLButtonElement).disabled)) return null;
  const box = () => (said ? saying()?.box : el.getBoundingClientRect()) ?? el.getBoundingClientRect();
  const first = box();
  if (first.top < 0 || first.left < 0 || first.bottom > innerHeight || first.right > innerWidth) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  const r = box();
  const left = Math.max(0, r.left), top = Math.max(0, r.top);
  const width = Math.min(innerWidth, r.right) - left, height = Math.min(innerHeight, r.bottom) - top;
  if (width <= 0 || height <= 0) return null;
  const y = top + height / 2;
  if (does === 'see' || does === 'gone') return { x: left + width / 2, y, left, top, width, height, names: [] };
  // a press goes to what lies on top there: a bar or a window over it would get it instead
  const labels = [...((el as HTMLInputElement).labels ?? [])];
  for (const part of [0.5, 0.2, 0.8]) {
    const x = left + width * part;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(el.contains(hit) || labels.some((l) => l.contains(hit)))) continue;
    const pressed = hit.closest(PRESSED);
    const opens = opening(pressed ?? el);
    return { x, y, left, top, width, height, ...(opens === null ? {} : { opens }), ...(does === 'press' && !pressed ? { words: true as const } : {}), names: [...names(el), ...(pressed && pressed !== el ? names(pressed) : [])] };
  }
  return null;
}

/** Whether what the words found is what somebody pointed at as well. Words also stand in a help text, or in a longer name: “lamp” in “Buy a lamp”. */
export function meant(found: Spot | null, on: string | undefined, at: { x: number; y: number }): boolean {
  if (!found || found.words) return false;
  const inside = at.x >= found.left && at.x <= found.left + found.width && at.y >= found.top && at.y <= found.top + found.height;
  return inside || found.names.includes((on ?? '').replace(/\s+/g, ' ').trim().toLowerCase());
}

/** Runs inside the page: draws the pointer that does the test, and a frame around what it is about. `null` takes both away. */
export function pointer(at: (Spot & { tone: 'do' | 'good' | 'bad' }) | null, from: { x: number; y: number } | null): void {
  const w = window as Window & { cairvioPointer?: { box: HTMLElement; arrow: HTMLElement } };
  if (!at) { w.cairvioPointer?.box.remove(); w.cairvioPointer?.arrow.remove(); delete w.cairvioPointer; return; }
  if (!w.cairvioPointer?.box.isConnected) {
    const make = (css: string) => { const el = document.createElement('div'); el.style.cssText = `all:initial;position:fixed;z-index:2147483647;pointer-events:none;left:0;top:0;${css}`; document.documentElement.append(el); return el; };
    const box = make('box-sizing:border-box;border-radius:8px;transition:all .35s ease');
    const arrow = make('width:26px;height:30px;transition:transform .45s cubic-bezier(.3,.1,.2,1);filter:drop-shadow(0 2px 3px rgb(0 0 0 / 45%))');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 26 30');
    path.setAttribute('d', 'M3 2v21l5.500-5 3.700 8.500 4-1.800-3.700-8.300 7.500-.6z');
    path.setAttribute('fill', '#111'); path.setAttribute('stroke', '#fff'); path.setAttribute('stroke-width', '2'); path.setAttribute('stroke-linejoin', 'round');
    svg.append(path); arrow.append(svg);
    w.cairvioPointer = { box, arrow };
    if (from) arrow.style.transform = `translate(${from.x}px, ${from.y}px)`;
    void arrow.offsetWidth; // the start has to count before it moves
  }
  const { box, arrow } = w.cairvioPointer;
  const [line, fill] = at.tone === 'good' ? ['#35b37a', 'rgb(53 179 122 / 14%)'] : at.tone === 'bad' ? ['#e0a030', 'rgb(224 160 48 / 14%)'] : ['#4a90ff', 'rgb(74 144 255 / 14%)'];
  Object.assign(box.style, { transform: `translate(${at.left - 4}px, ${at.top - 4}px)`, width: `${at.width + 8}px`, height: `${at.height + 8}px`, border: `2.5px solid ${line}`, background: fill });
  arrow.style.transform = `translate(${at.x - 2}px, ${at.y - 2}px)`;
}

/** Runs inside the page: picks in a list, or empties a field so the new words don't land behind the old ones. True when nothing has to be typed anymore. */
export function ready(x: number, y: number, text: string): boolean {
  const el = document.elementFromPoint(x, y)?.closest('input, textarea, select, [contenteditable]') as HTMLInputElement | HTMLSelectElement | null;
  if (el instanceof HTMLSelectElement) {
    const pick = [...el.options].find((o) => o.text.trim().toLowerCase() === text.trim().toLowerCase()) ?? [...el.options].find((o) => o.value === text);
    if (pick) el.value = pick.value;
    for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true }));
    return true;
  }
  if (el instanceof HTMLInputElement && /^(date|time|month|week|datetime-local|range|color)$/.test(el.type)) {
    el.value = text;
    for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true }));
    return true;
  }
  if (el && 'select' in el) el.select();
  return false;
}
