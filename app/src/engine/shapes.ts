/** What a sketch may hold. Everything else is left out, so what isn't known here can't do anything either. */
const SHAPES = new Set('svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan textPath linearGradient radialGradient stop clipPath mask pattern marker animate animateTransform animateMotion'.split(' '));
const TRAITS = new Set(`id class style viewBox preserveAspectRatio version role aria-hidden aria-label xml:space x y x1 x2 y1 y2 cx cy r rx ry fx fy fr dx dy width height d points rotate offset pathLength
textLength lengthAdjust startOffset transform transform-origin gradientTransform gradientUnits spreadMethod patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits markerWidth markerHeight markerUnits
refX refY orient marker-start marker-mid marker-end fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit stroke-opacity opacity color display visibility
clip-path clip-rule mask stop-color stop-opacity font-family font-size font-weight font-style text-anchor text-decoration dominant-baseline alignment-baseline baseline-shift letter-spacing word-spacing paint-order vector-effect
shape-rendering text-rendering attributeName type values from to by dur begin repeatCount calcMode keyTimes keySplines additive accumulate path rotate`.split(/\s+/));
/** What may be called in a value. `url` only for something in the drawing itself. */
const CALLS = new Set(['url', 'rgb', 'rgba', 'hsl', 'hsla', 'matrix', 'translate', 'translateX', 'translateY', 'scale', 'scaleX', 'scaleY', 'rotate', 'skewX', 'skewY', 'calc']);
const SPACES: Record<string, string> = { xmlns: 'http://www.w3.org/2000/svg', 'xmlns:xlink': 'http://www.w3.org/1999/xlink' };

function fits(name: string, value: string): boolean {
  if (Object.hasOwn(SPACES, name)) return value === SPACES[name];
  if (name === 'href' || name === 'xlink:href') return /^#[\w-]+$/.test(value);
  // written in code (&#117;rl, url&lpar;, \75rl) it could be something else than it looks like
  if (!TRAITS.has(name) || /&(?!(?:amp|lt|gt|quot|apos);)|\\|\/\*|@/.test(value)) return false;
  // what moves is a trait that may be in a drawing, and it starts by itself
  if (name === 'attributeName' && (!TRAITS.has(value) || value === 'style' || value === 'class' || value === 'id')) return false;
  if (name === 'begin' && !/^-?[\d.]+m?s$/.test(value)) return false;
  return [...value.matchAll(/([\w-]*)\s*\(\s*(.?.?)/g)].every(([, call, first]) => CALLS.has(call!) && (call !== 'url' || /^["']?#/.test(first!)));
}
const traits = (all: string) => [...all.matchAll(/([^\s=/"'<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)]
  .flatMap(([, name, a, b, c]) => { const value = a ?? b ?? c ?? ''; return fits(name!, value) ? [` ${name}="${value.replaceAll('<', '&lt;').replaceAll('"', '&quot;')}"`] : []; }).join('');

/** What moves something that may not move holds nothing at all. */
const inside = (name: string, rest: string) => { const all = traits(rest); return /^animate(?:Transform)?$/.test(name) && !all.includes(' attributeName=') ? '' : all; };

const PIECES = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[?!][^>]*(?:>|$)|<(\/?)([^\s/<>"'=]+)((?:"[^"]*"|'[^']*'|[^"'<>])*)>|</g;
/** A sketch is only ever shown as a picture, where nothing runs. It is also written in the project, where somebody can open it by itself, so only shapes are left in it. */
export function onlyShapes(svg: string): string {
  let out = '', at = 0, /** Inside something that isn't a shape, and how deep. */ skip: { name: string; deep: number } | null = null;
  for (const m of svg.matchAll(PIECES)) {
    if (!skip) out += svg.slice(at, m.index);
    at = m.index + m[0].length;
    const [, close, name, rest = ''] = m;
    if (!name) continue;
    const alone = /\/\s*$/.test(rest);
    if (skip) { if (name === skip.name && !alone) { skip.deep += close ? -1 : 1; if (!skip.deep) skip = null; } continue; }
    if (SHAPES.has(name)) out += close ? `</${name}>` : `<${name}${inside(name, rest)}${alone ? '/' : ''}>`;
    // one that is never closed has nothing in it
    else if (!close && !alone && svg.includes(`</${name}`, at)) skip = { name, deep: 1 };
  }
  return skip ? out : out + svg.slice(at);
}
