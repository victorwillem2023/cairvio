// These run inside the app's own page, so each stands alone and uses nothing from outside itself. They only read.

/** One rule of the app's own style: the colours it gives a name, and what it says about shapes and letters. */
export interface PageRule {
  /** What stands around it, such as a width of the screen. */ around: string[];
  selector: string;
  /** `form`: how the colour was written, so it can be written back that way. */
  named: { name: string; hex: string; solid: number; form: 'colour' | 'hsl' | 'rgb'; /** The app writes its numbers with commas between them, and reads them back that way. */ commas?: true }[];
  dark: boolean;
  corner?: string; shadow?: 'none' | 'some'; letters?: string; back?: string; picture?: true;
  /** What it says about colours outside the named ones, as it stands there, with the colours that are written out in it. */
  paint?: { what: 'color' | 'border-color' | 'border' | 'back'; value: string; loose: { text: string; hex: string; solid: number }[] }[];
}
export interface PageStyle { rules: PageRule[]; /** The page itself is dark now. */ dark: boolean; /** Sheets from elsewhere, which a page can't look into. */ shut: number }

/** Changes when the page got other style rules or another theme, so a preview knows that it has to look again. */
export function signOf(): string {
  let n = 0;
  for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) { try { n += s.cssRules.length; } catch { n += 0.5; } }
  const at = (e: Element | null) => (e ? `${e.className}|${e.getAttribute('data-theme') ?? ''}|${e.getAttribute('style') ?? ''}` : '');
  return `${location.href}|${n}|${at(document.documentElement)}|${at(document.body)}|${matchMedia('(prefers-color-scheme: dark)').matches}`;
}

export function readStyle(): PageStyle {
  const MOST = 4000, rules: PageRule[] = [];
  let shut = 0;
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const colour = (v: string): [string, number] | null => {
    if (!v || /var\(|currentcolor|inherit|^transparent$/i.test(v) || !CSS.supports('color', v)) return null;
    pen.clearRect(0, 0, 1, 1); pen.fillStyle = v; pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return a! < 6 ? null : [`#${[r, g, b].map((x) => x!.toString(16).padStart(2, '0')).join('')}`, a! / 255];
  };
  const light = (hex: string) => 0.3 * parseInt(hex.slice(1, 3), 16) + 0.59 * parseInt(hex.slice(3, 5), 16) + 0.11 * parseInt(hex.slice(5, 7), 16);
  const backOf = (e: Element) => { const c = colour(getComputedStyle(e).backgroundColor); return c && c[1] > 0.6 ? c[0] : null; };
  /** What the app stands on, as it is on the screen now. */
  const ground = (() => {
    const own = [document.body, document.documentElement].map((e) => e && backOf(e)).find(Boolean);
    if (own) return own;
    for (const e of document.elementsFromPoint(innerWidth / 2, innerHeight / 2).reverse()) { const c = backOf(e); if (c) return c; }
    return '#ffffff';
  })();
  const isDark = (selector: string, named: PageRule['named']) => {
    let e: Element | null = null;
    try { e = document.querySelector(selector); } catch { /* a selector for something that is never in the page */ }
    if (e === document.documentElement || e === document.body) return light(ground) < 128;
    const own = e && backOf(e);
    if (own) return light(own) < 128;
    if (e) { const said = getComputedStyle(e).colorScheme, text = colour(getComputedStyle(e).color); if (said === 'dark') return true; if (text && light(text[0]) > 150) return true; if (text && light(text[0]) < 90) return false; }
    // most of a list of colours is what things stand on; the strong ones say nothing about that
    const calm = named.filter((n) => { const c = [1, 3, 5].map((i) => parseInt(n.hex.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c) < 40; }), dark = calm.filter((n) => light(n.hex) < 110).length;
    return dark * 2 > calm.length;
  };
  const walk = (list: CSSRuleList, around: string[]) => {
    for (const r of list) {
      if (rules.length >= MOST) return;
      if (r instanceof CSSImportRule) { try { if (r.styleSheet) walk(r.styleSheet.cssRules, r.media.mediaText ? [...around, `@media ${r.media.mediaText}`] : around); } catch { shut++; } continue; }
      if (r instanceof CSSMediaRule) { walk(r.cssRules, [...around, `@media ${r.conditionText}`]); continue; }
      if (r instanceof CSSSupportsRule) { if (CSS.supports(r.conditionText)) walk(r.cssRules, around); continue; }
      if (r instanceof CSSContainerRule) { walk(r.cssRules, [...around, `@container ${r.conditionText}`]); continue; }
      if (r instanceof CSSLayerBlockRule) { walk(r.cssRules, around); continue; }
      if (!(r instanceof CSSStyleRule) || /::|:(?:before|after)\b/.test(r.selectorText)) continue;
      const s = r.style, named: PageRule['named'] = [];
      for (const name of s) {
        if (!name.startsWith('--')) continue;
        const v = s.getPropertyValue(name).trim();
        const hsl = /^[\d.]+(?:deg)?[\s,]+[\d.]+%[\s,]+[\d.]+%$/.test(v), rgb = /^\d{1,3}[\s,]+\d{1,3}[\s,]+\d{1,3}$/.test(v) && Math.max(...v.split(/[\s,]+/).map(Number)) > 20;
        const c = colour(hsl ? `hsl(${v})` : rgb ? `rgb(${v})` : v);
        if (c) named.push({ name, hex: c[0], solid: c[1], form: hsl ? 'hsl' : rgb ? 'rgb' : 'colour', ...((hsl || rgb) && v.includes(',') ? { commas: true as const } : {}) });
      }
      const value = (p: string) => s.getPropertyValue(p).trim();
      const corner = value('border-radius') || value('border-top-left-radius'), shadow = value('box-shadow'), letters = value('font-family') || (/var\([^)]*\)/.exec(value('font'))?.[0] ?? ''), back = value('background-color') || value('background');
      const paint: NonNullable<PageRule['paint']> = [];
      for (const [what, v] of [['color', value('color')], value('border-color') ? ['border-color', value('border-color')] : ['border', value('border')], ['back', back]] as [NonNullable<PageRule['paint']>[number]['what'], string][]) {
        // a picture's address counts from the sheet it stands in, so it can't be said again elsewhere
        if (!v || v.includes('url(') || /^(?:inherit|initial|unset)$/.test(v)) continue;
        const loose = [...new Set(v.match(/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lch|lab)\([^()]*\)|\b(?:white|black)\b/gi) ?? [])].flatMap((text) => { const c = colour(text); return c ? [{ text, hex: c[0], solid: c[1] }] : []; });
        paint.push({ what, value: v, loose });
      }
      const one: PageRule = {
        around, selector: r.selectorText, named, dark: named.length ? isDark(r.selectorText, named) : false,
        ...(corner ? { corner } : {}), ...(shadow ? { shadow: shadow === 'none' ? 'none' as const : 'some' as const } : {}), ...(letters ? { letters } : {}),
        ...(back && !/^(?:inherit|initial|unset)$/.test(back) ? { back } : {}), ...(/url\(|gradient\(/.test(back + value('background-image')) ? { picture: true as const } : {}), ...(paint.length ? { paint } : {}),
      };
      if (named.length || one.corner || one.shadow || one.letters || one.back || one.paint) rules.push(one);
    }
  };
  for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) {
    if (s.disabled || (s.media.mediaText && !matchMedia(s.media.mediaText).matches)) continue;
    try { walk(s.cssRules, []); } catch { shut++; }
  }
  return { rules, shut, dark: light(ground) < 128 };
}

/**
 * How well the text that is on the screen now can be read. `keep`: this is the app without a style, to lay the next look beside.
 * It gives back only what is hard to read and could be read better before.
 */
export function readText(keep: boolean): { hard: { text: string; now: number; was: number }[]; onPicture: number } {
  const w = window as unknown as { cairvioRead?: WeakMap<Element, number>; cairvioInk?: WeakMap<Element, number> };
  if (keep || !w.cairvioRead || !w.cairvioInk) { w.cairvioRead = new WeakMap(); w.cairvioInk = new WeakMap(); }
  const was = w.cairvioRead, inks = w.cairvioInk, seen = new Set<Element>(), hard: { text: string; now: number; was: number }[] = [];
  let onPicture = 0;
  type C = [number, number, number, number];
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, known = new Map<string, C>();
  const colour = (v: string): C => {
    let c = known.get(v);
    if (!c) { pen.clearRect(0, 0, 1, 1); pen.fillStyle = v; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; c = [d[0]!, d[1]!, d[2]!, d[3]! / 255]; known.set(v, c); }
    return c;
  };
  const over = (top: C, under: C): C => { const a = top[3]; return [0, 1, 2].map((i) => top[i]! * a + under[i]! * (1 - a)).concat(1) as C; };
  const shine = (c: C) => { const [r, g, b] = [c[0], c[1], c[2]].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  const apart = (a: C, b: C) => { const x = shine(a), y = shine(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = all.nextNode(), i = 0; n && i < 6000 && seen.size < 1200; n = all.nextNode(), i++) {
    const text = n.nodeValue!.replace(/\s+/g, ' ').trim(), e = n.parentElement;
    if (!text || !e || seen.has(e) || /^(?:SCRIPT|STYLE|NOSCRIPT|OPTION|TEXTAREA)$/.test(e.tagName) || e.closest(':disabled, [aria-disabled=true]')) continue;
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const box = range.getClientRects()[0];
    if (!box || box.width < 2 || box.height < 2) continue;
    const x = box.left + Math.min(box.width / 2, 60), y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    const stack = document.elementsFromPoint(x, y), at = stack.indexOf(e);
    // something else lies over it, such as an open menu
    if (at < 0 ? getComputedStyle(e).pointerEvents !== 'none' : stack.slice(0, at).some((o) => !e.contains(o) && colour(getComputedStyle(o).backgroundColor)[3] > 0.5)) continue;
    seen.add(e);
    const under: Element[] = [];
    if (at >= 0) under.push(...stack.slice(at)); else for (let o: Element | null = e; o; o = o.parentElement) under.push(o);
    const layers: C[][] = [];
    let picture = false, solid = false;
    for (const o of under) {
      if (o !== e && /^(?:IMG|CANVAS|VIDEO|IFRAME|PICTURE|svg)$/i.test(o.tagName)) { picture = true; break; }
      const s = getComputedStyle(o), back = colour(s.backgroundColor);
      if (s.backgroundImage.includes('url(')) { picture = true; break; }
      if (s.backgroundImage !== 'none') { const stops = s.backgroundImage.match(/(?:rgba?|color|oklch|oklab|lab|lch|hsla?)\([^()]*\)/g)?.map(colour) ?? []; if (stops.length) layers.push([...stops, [0, 0, 0, 0]]); if (stops.length && stops.every((c) => c[3] > 0.98) && s.backgroundSize === 'auto') { layers.at(-1)!.pop(); solid = true; break; } }
      if (back[3] > 0) layers.push([back]);
      if (back[3] > 0.98) { solid = true; break; }
    }
    if (picture) {
      // a picture can't be measured, but text that went from light to dark on it, or back, is surely worse
      const ink = shine(colour(getComputedStyle(e).color)), before = inks.get(e);
      if (keep) inks.set(e, ink); else if (before !== undefined && (before > 0.4) !== (ink > 0.4) && Math.abs(before - ink) > 0.3) hard.push({ text: text.slice(0, 40), now: 1, was: 0 });
      onPicture++; continue;
    }
    let grounds: C[] = [solid ? [0, 0, 0, 1] : [255, 255, 255, 1]];
    for (const layer of layers.reverse()) grounds = layer.flatMap((c) => grounds.map((g) => over(c, g))).slice(0, 48);
    const s = getComputedStyle(e), size = parseFloat(s.fontSize), least = size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5, ink = colour(s.color);
    const now = Math.min(...grounds.map((g) => apart(over(ink, g), g)));
    if (keep) { was.set(e, now); continue; }
    const before = was.get(e) ?? 0;
    // what was hard to read already isn't the style's doing, unless it got worse
    if (now < least - 0.05 && (!before || before >= least - 0.05 || now < before - 0.4)) hard.push({ text: text.slice(0, 40), now: Math.round(now * 10) / 10, was: Math.round(before * 10) / 10 });
  }
  const one = new Map(hard.sort((a, b) => a.now - b.now).map((h) => [h.text, h] as const).reverse());
  return { hard: [...one.values()].reverse(), onPicture };
}
