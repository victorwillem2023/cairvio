// Figures as text, for the chat: what Cairvio used to draw on a page, drawn in characters the owner reads where the answer is
// (boxes and arrows, bars, a line, a list by part, a framed lane). Only shapes whose lines cannot cross: a row of boxes, never a
// web of them, so a figure is always true to its data. At most WIDTH characters wide. Pure: data in, lines out.
export const WIDTH = 100;
const len = (s) => [...String(s)].length;
const cut = (s, n) => (len(s) <= n ? String(s) : [...String(s)].slice(0, Math.max(1, n - 1)).join('') + '…');
const fit = (s, n) => cut(s, n) + ' '.repeat(Math.max(0, n - len(cut(s, n))));
const mid = (s, n) => { const a = Math.max(0, Math.floor((n - len(s)) / 2)); return ' '.repeat(a) + s + ' '.repeat(Math.max(0, n - len(s) - a)); };

/** Words on lines of at most n characters; past most lines the last one ends in "…". A word longer than a line is cut. */
export function wrap(text, n, most = Infinity) {
  const out = [];
  for (const w of String(text ?? '').split(/\s+/).filter(Boolean)) {
    if (out.length && len(out.at(-1)) + 1 + len(w) <= n) out[out.length - 1] += ' ' + w;
    else out.push(cut(w, n));
  }
  if (out.length > most) { out.length = most; out[most - 1] = cut(out[most - 1] + ' …', n).replace(/ ?…?$/, '…'); }
  return out.length ? out : [''];
}

const LIGHT = { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│', out: '├' }, HEAVY = { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃', out: '┠' };

/**
 * A row of boxes with an arrow from each to the next: stops [{ title, mark }]. A stop with a mark ("changed", "new",
 * "removed") gets a heavy frame and its mark under its title. A row that would pass the width goes on below.
 */
export function chain(stops, { width = WIDTH, box = 22 } = {}) {
  const marked = stops.some((s) => s.mark);
  const cells = stops.map((s) => { const t = wrap(s.title, box, 2); return { t, mark: s.mark ?? '', w: Math.max(...t.map(len), len(s.mark ?? '')) + 2, k: s.mark ? HEAVY : LIGHT }; });
  const rows = [[]];
  let used = 0;
  for (const c of cells) {
    const need = c.w + 2 + 3;
    if (rows.at(-1).length && used + need + 2 > width) { rows.push([]); used = 3; }
    rows.at(-1).push(c); used += need;
  }
  const out = [];
  rows.forEach((r, ri) => {
    const th = Math.max(...r.map((c) => c.t.length)), more = ri < rows.length - 1, lead = (i) => (!ri ? '' : i === 0 ? '──►' : '   ');
    const lines = (c) => [...c.t, ...Array(th - c.t.length).fill(''), ...(marked ? [c.mark] : [])];
    out.push(lead(1) + r.map((c) => c.k.tl + c.k.h.repeat(c.w) + c.k.tr).join('   '));
    for (let i = 0; i < th + (marked ? 1 : 0); i++) out.push((lead(i) + r.map((c, ci) => { const goes = i === 0 && (ci < r.length - 1 || more); return c.k.v + mid(lines(c)[i], c.w) + (goes ? c.k.out : c.k.v) + (ci < r.length - 1 ? (i === 0 ? '──►' : '   ') : goes ? '──' : ''); }).join('')).trimEnd());
    out.push(lead(1) + r.map((c) => c.k.bl + c.k.h.repeat(c.w) + c.k.br).join('   '));
  });
  return out;
}

/** Bars, one a row: rows [{ label, value, say, note, soft }]; the longest is width long, a soft one (the value before) lighter. */
export function bars(rows, { width = 30 } = {}) {
  const top = Math.max(...rows.map((r) => Math.abs(Number(r.value) || 0))) || 1, lw = Math.min(34, Math.max(...rows.map((r) => len(r.label)))), sw = Math.max(...rows.map((r) => len(r.say ?? r.value)));
  return rows.map((r) => (fit(r.label, lw) + '  ' + fit((r.soft ? '░' : '█').repeat(Number(r.value) ? Math.max(1, Math.round((Math.abs(Number(r.value)) / top) * width)) : 0), width) + '  ' + fit(String(r.say ?? r.value), sw) + (r.note ? '  ' + r.note : '')).trimEnd());
}

/**
 * A line that starts flat, rises and ends flat (a value with a floor and a cap against what it grows with): the floor and the
 * cap on the left, where it bends below. low, high: what to write at the floor and the cap; from, to: at the two bends.
 */
export function rise({ low, high, from, to, x1, x2, under = '' }, { width = 40, height = 5 } = {}) {
  const end = x2 * 1.35 || 1, at = (c) => (c / (width - 1)) * end, row = (x) => (x <= x1 ? 0 : x >= x2 ? height - 1 : Math.min(height - 2, 1 + Math.floor(((x - x1) / (x2 - x1 || 1)) * (height - 2))));
  const lw = Math.max(len(low), len(high)), rows = Array.from({ length: height }, () => Array(width).fill(' '));
  for (let c = 0; c < width; c++) { const r = row(at(c)), up = c > 0 && r > row(at(c - 1)); rows[r][c] = up ? '╱' : '─'; }
  const out = rows.map((r, i) => (i === 0 ? fit(low, lw) : i === height - 1 ? fit(high, lw) : ' '.repeat(lw)) + ' ' + (i === 0 || i === height - 1 ? '┤' : '│') + r.join('').trimEnd()).reverse();
  const c1 = Math.round((x1 / end) * (width - 1)), c2 = Math.round((x2 / end) * (width - 1)), axis = Array(width).fill('─');
  axis[c1] = '┬'; axis[c2] = '┬';
  const ticks = Array(width + len(to)).fill(' ');
  [...String(from)].forEach((ch, i) => { ticks[Math.max(0, c1 - Math.floor(len(from) / 2)) + i] = ch; });
  [...String(to)].forEach((ch, i) => { ticks[Math.max(c1 + len(from) + 1, c2 - Math.floor(len(to) / 2)) + i] = ch; });
  return [...out, ' '.repeat(lw) + ' └' + axis.join(''), (' '.repeat(lw + 2) + ticks.join('')).trimEnd() + (under ? '   ' + under : '')];
}

/** Groups with their items under them: groups [{ title, note, items: [{ text, mark }] }], the marks in one column. */
export function tree(groups) {
  const tw = Math.min(60, Math.max(0, ...groups.flatMap((g) => g.items.map((i) => len(i.text)))));
  return groups.flatMap((g) => [g.title + (g.note ? '  (' + g.note + ')' : ''), ...g.items.map((it, i) => ((i === g.items.length - 1 ? '└─ ' : '├─ ') + fit(it.text, tw) + (it.mark ? '  ' + it.mark : '')).trimEnd())]);
}

/** Lines in a frame with its title in the top edge: a lane of the board. heavy: the lane to act on. */
export function frame(title, lines, { width = WIDTH, heavy = false } = {}) {
  const k = heavy ? HEAVY : LIGHT, w = width - 4, head = cut(' ' + title + ' ', width - 4);
  return [k.tl + k.h + head + k.h.repeat(Math.max(0, width - 3 - len(head))) + k.tr, ...lines.map((l) => k.v + ' ' + fit(l, w) + ' ' + k.v), k.bl + k.h.repeat(width - 2) + k.br];
}

/** Columns of text side by side, each as wide as its longest cell: rows [[cell, ...]]. */
export function table(rows, { gap = 2, most = [] } = {}) {
  const n = Math.max(0, ...rows.map((r) => r.length)), ws = Array.from({ length: n }, (_, i) => Math.min(most[i] ?? Infinity, Math.max(0, ...rows.map((r) => len(r[i] ?? '')))));
  return rows.map((r) => r.map((c, i) => fit(c ?? '', ws[i])).join(' '.repeat(gap)).trimEnd());
}
