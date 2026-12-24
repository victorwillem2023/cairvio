/** What the person clicked, as the page knows it. */
export interface Picked { x: number; y: number; label: string; tag: string; text: string; selector: string; html: string; box: Record<string, number>; styles: Record<string, string>; /** Where in a drawn picture, such as a game: the page knows nothing of what is in it. */ iPointedAt?: { fromTheLeft: string; fromTheTop: string; note: string } }

export interface Eyes { at: (x: number, y: number) => Element | null; label: (el: Element) => string; selector: (el: Element) => string }

/** How `pick` and `sketch` see the page: what lies at a spot, and what it is called. It travels to the page as text, like them. */
export function eyes(): Eyes {
  const label = (el: Element) => (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('alt') || el.getAttribute('placeholder') || el.tagName.toLowerCase()).trim().replace(/\s+/g, ' ').slice(0, 60);
  const selector = (el: Element) => {
    const parts: string[] = [];
    for (let e: Element | null = el; e && e !== document.body && parts.length < 6; e = e.parentElement) {
      if (e.id) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
      const same = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e!.tagName) : [];
      const names = [...e.classList].slice(0, 2).map((c) => `.${CSS.escape(c)}`).join('');
      parts.unshift(`${e.tagName.toLowerCase()}${names}${same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''}`);
    }
    return parts.join(' > ');
  };
  // a see-through layer over a drawn picture, such as the one that catches the mouse of a 3D view, isn't what was meant
  const at = (x: number, y: number) => {
    const all = document.elementsFromPoint(x, y), top = all[0] ?? null;
    const under = all.findIndex((el) => /^canvas$/i.test(el.tagName));
    const empty = (el: Element) => { const css = getComputedStyle(el); return !(el as HTMLElement).innerText?.trim() && !/^(?:a|button|input|select|textarea|img|video|iframe|svg)$/i.test(el.tagName) && !el.closest('a, button, svg, [role=button]') && css.backgroundImage === 'none' && /^(?:transparent|rgba\(.*, 0\))$/.test(css.backgroundColor); };
    return under > 0 && all.slice(0, under).every(empty) ? all[under]! : top;
  };
  return { at, label, selector };
}

/**
 * Runs inside the app's page, in a world of its own the page's scripts can't reach. It draws a frame around what the mouse is on,
 * and hands back what was clicked; null after Escape. Everything it uses must stand inside this function or come in, because it travels as text.
 */
export function pick({ at, label, selector }: Eyes): Promise<Picked | null> {
  const w = window as Window & { cairvioPick?: { clear: () => void; stop: () => void } };
  w.cairvioPick?.clear();
  return new Promise((done) => {
    const frame = document.createElement('div');
    frame.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:2px solid #7ab0ff;border-radius:4px;background:rgb(122 176 255 / 14%);display:none';
    document.documentElement.append(frame);
    let on: Element | null = null;
    const move = (e: Event) => {
      const { clientX, clientY } = e as MouseEvent;
      const el = at(clientX, clientY);
      if (!el || el === on) return;
      on = el;
      const r = el.getBoundingClientRect();
      Object.assign(frame.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
    };
    const eat = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const click = (e: Event) => {
      eat(e);
      const { clientX: x, clientY: y } = e as MouseEvent;
      const el = at(x, y);
      if (!el) return;
      move(e);
      stop();
      const r = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      const drawn = /^(?:canvas|video|img)$/i.test(el.tagName) && r.width > 0 && r.height > 0;
      if (drawn) Object.assign(frame.style, { left: `${x - 22}px`, top: `${y - 22}px`, width: '44px', height: '44px', 'border-radius': '50%', 'border-color': '#fff', 'box-shadow': '0 0 0 2px #000', background: 'none' });
      const styles = Object.fromEntries(['color', 'background-color', 'font-size', 'font-weight', 'padding', 'margin', 'border', 'border-radius', 'display', 'gap'].map((k) => [k, css.getPropertyValue(k)]));
      done({
        x, y, label: /^canvas$/i.test(el.tagName) && !el.getAttribute('aria-label') ? 'This spot' : label(el), tag: el.tagName.toLowerCase(), text: ((el as HTMLElement).innerText ?? '').slice(0, 400), selector: selector(el), html: el.outerHTML.slice(0, 2000),
        box: { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }, styles,
        ...(drawn ? { iPointedAt: { fromTheLeft: `${Math.round(((x - r.left) / r.width) * 100)}%`, fromTheTop: `${Math.round(((y - r.top) / r.height) * 100)}%`, note: 'There is a white ring around it in the picture.' } } : {}),
      });
    };
    const key = (e: Event) => { if ((e as KeyboardEvent).key === 'Escape') { eat(e); w.cairvioPick?.stop(); } };
    const quiet = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'dblclick', 'contextmenu'];
    const stop = () => {
      window.removeEventListener('mousemove', move, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('keydown', key, true);
      for (const n of quiet) window.removeEventListener(n, eat, true);
    };
    window.addEventListener('mousemove', move, true);
    window.addEventListener('click', click, true);
    window.addEventListener('keydown', key, true);
    for (const n of quiet) window.addEventListener(n, eat, { capture: true, passive: false });
    w.cairvioPick = { clear: () => { stop(); frame.remove(); }, stop: () => { stop(); frame.remove(); done(null); } };
  });
}

/** The names of the React parts around a point, inside out. They only exist in the page's own world, so this runs there. */
export function partsAt(x: number, y: number): string[] {
  const el = document.elementFromPoint(x, y) as (Element & Record<string, unknown>) | null;
  const key = el && Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
  const names: string[] = [];
  type Fiber = { type?: unknown; return?: Fiber } | undefined;
  for (let f = key ? (el[key] as Fiber) : undefined; f && names.length < 6; f = f.return) {
    const t = f.type as { displayName?: string; name?: string } | undefined;
    const name = typeof f.type === 'function' ? t?.displayName || t?.name : undefined;
    if (name && name !== names.at(-1)) names.push(String(name).slice(0, 60));
  }
  return names;
}
