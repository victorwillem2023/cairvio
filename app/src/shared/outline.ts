/** The outline of one shape of a sketch, as a path to follow. Empty for what has none. */
export function outlineOf(name: string, get: (trait: string) => string | null): string {
  const n = (trait: string, or = 0) => { const v = parseFloat(get(trait) ?? ''); return Number.isFinite(v) ? v : or; };
  const round = (x: number, y: number, rx: number, ry: number) => (rx > 0 && ry > 0 ? `M${x - rx} ${y}a${rx} ${ry} 0 1 1 ${2 * rx} 0a${rx} ${ry} 0 1 1 ${-2 * rx} 0` : '');
  switch (name) {
    case 'path': return get('d') ?? '';
    case 'rect': {
      // a part of the frame can be said in percents
      const wide = /%/.test(get('width') ?? '') ? n('width') * 3.2 : n('width'), tall = /%/.test(get('height') ?? '') ? n('height') * 2 : n('height');
      return wide > 0 && tall > 0 ? `M${n('x')} ${n('y')}h${wide}v${tall}h${-wide}z` : '';
    }
    case 'circle': return round(n('cx'), n('cy'), n('r'), n('r'));
    case 'ellipse': return round(n('cx'), n('cy'), n('rx'), n('ry'));
    case 'line': return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
    case 'polyline': case 'polygon': {
      const p = (get('points') ?? '').match(/-?[\d.]+(?:e-?\d+)?/gi) ?? [];
      return p.length > 3 ? `M${p.slice(0, p.length - (p.length % 2)).join(' ')}${name === 'polygon' ? 'z' : ''}` : '';
    }
    // words are written from left to right
    case 'text': { const wide = n('font-size', 16) * 2.4, from = { middle: wide / 2, end: wide }[get('text-anchor') ?? ''] ?? 0; return `M${n('x') - from} ${n('y')}h${wide}`; }
    default: return '';
  }
}
