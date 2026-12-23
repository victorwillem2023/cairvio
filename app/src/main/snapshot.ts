import type { Screen } from '../engine/screen';

/** Runs in the app. Copies the screen as it stands there: its parts, the style rules it really uses, and what is filled in. */
export function screenOf(): Screen {
  const pictures: string[] = [], holes: Screen['holes'] = [];
  const css: Screen['css'] = [];
  const used = (rule: CSSRule): string => {
    if (rule instanceof CSSStyleRule) {
      // what appears when the mouse is on it, or beside it, counts as the part itself
      const plain = rule.selectorText.replace(/::?(?:hover|focus(?:-visible|-within)?|active|visited|before|after|placeholder|marker|selection|disabled|checked|-webkit-[\w-]+|-moz-[\w-]+)(?:\([^)]*\))?/g, '').replace(/:not\(\s*\)/g, '').replace(/\s*([>+~,])\s*/g, '$1').trimStart() || '*';
      try { if (!document.querySelector(plain.replace(/(^|[\s>+~,(])(?=$|[\s>+~,)])/g, '$1*'))) return ''; } catch { /* a selector this doesn't understand stays */ }
      return rule.cssText;
    }
    if (rule instanceof CSSImportRule) { css.push({ href: rule.href }); return ''; }
    const inner = (rule as CSSGroupingRule).cssRules;
    if (inner && !(rule instanceof CSSKeyframesRule)) {
      const text = [...inner].map(used).join('');
      return text && `${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${text}}`;
    }
    return rule.cssText;
  };
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
    if (sheet.disabled || (sheet.media.length && !/screen|all|\(/.test(sheet.media.mediaText))) continue;
    try { const text = [...sheet.cssRules].map(used).join('\n'); css.push({ text, base: sheet.href ?? document.baseURI }); } catch { if (sheet.href) css.push({ href: sheet.href }); }
  }
  const copy = document.documentElement.cloneNode(true) as HTMLElement;
  const real = [document.documentElement, ...document.documentElement.querySelectorAll('*')], twin = [copy, ...copy.querySelectorAll('*')];
  const gone: Element[] = [];
  real.forEach((el, i) => {
    const t = twin[i]!;
    if (el.matches('script, style, link, noscript, template, base, meta, title, source, track')) { gone.push(t); return; }
    for (const a of [...t.attributes]) if (/^on/i.test(a.name)) t.removeAttribute(a.name);
    if (el instanceof HTMLImageElement) {
      for (const a of ['srcset', 'sizes', 'loading']) t.removeAttribute(a);
      const src = el.currentSrc || el.src;
      if (src && !src.startsWith('data:')) t.setAttribute('src', `cairvio-picture:${pictures.push(src) - 1}`);
    } else if (el instanceof HTMLCanvasElement || el instanceof HTMLVideoElement || el instanceof HTMLIFrameElement) {
      const r = el.getBoundingClientRect(), look = getComputedStyle(el);
      if (!r.width || !r.height) { gone.push(t); return; }
      const img = document.createElement('img');
      img.alt = '';
      img.className = String(el.className);
      img.id = el.id;
      img.style.cssText = `${el.style.cssText};object-fit:cover;${/absolute|fixed/.test(look.position) ? 'width:100%;height:100%' : `width:${look.width};max-width:100%;height:auto;aspect-ratio:${r.width} / ${r.height}`}`;
      img.setAttribute('src', `cairvio-hole:${holes.push({ left: r.left, top: r.top, width: r.width, height: r.height }) - 1}`);
      t.replaceWith(img);
    } else if (el instanceof HTMLInputElement) {
      if (el.type === 'password' || el.type === 'hidden') t.removeAttribute('value'); else t.setAttribute('value', el.value);
      if (el.checked) t.setAttribute('checked', ''); else t.removeAttribute('checked');
    } else if (el instanceof HTMLTextAreaElement) t.textContent = el.value;
    else if (el instanceof HTMLOptionElement) { if (el.selected) t.setAttribute('selected', ''); else t.removeAttribute('selected'); }
  });
  for (const t of gone) t.remove();
  return { title: document.title, page: location.pathname, html: copy.outerHTML, css, pictures, holes };
}
