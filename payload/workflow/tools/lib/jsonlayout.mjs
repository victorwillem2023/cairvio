// JSON written the way Cairvio lays out its settings files, and written back without reflowing what did not change: the config
// files (lib/config.mjs) and the installer use it, so a setting changed by a command keeps the rest of the file as the owner wrote it.


/**
 * JSON laid out the way Cairvio's config is written, so writing it back does not reflow it: a short list, or a small object of
 * plain values and lists, stays on one line (up to 170 characters, as Cairvio's own config); anything longer opens up, one entry a line. The top level
 * always opens up.
 */
export function formatJson(value, indent = '') {
  const inner = `${indent}  `;
  const fits = (s) => !s.includes('\n') && indent.length + s.length <= 170;
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    const one = `[${value.map((x) => formatJson(x, inner)).join(', ')}]`;
    return indent && fits(one) ? one : `[\n${value.map((x) => `${inner}${formatJson(x, inner)}`).join(',\n')}\n${indent}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    if (!entries.length) return '{}';
    const flat = entries.every(([, x]) => x === null || typeof x !== 'object' || Array.isArray(x));
    const one = `{ ${entries.map(([k, x]) => `${JSON.stringify(k)}: ${formatJson(x, inner)}`).join(', ')} }`;
    return indent && flat && fits(one) ? one : `{\n${entries.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${formatJson(x, inner)}`).join(',\n')}\n${indent}}`;
  }
  return JSON.stringify(value);
}
/** Each top-level key's text in a JSON object, exactly as written ("key": value, without the comma after it). */
function topLevelTexts(text) {
  const out = new Map();
  let depth = 0, inString = false, start = -1, key = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; continue; }
    if (c === '"') { if (depth === 1 && start < 0) { start = i; key = JSON.parse(text.slice(i, text.indexOf('"', i + 1) + 1)); } inString = true; continue; }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { depth--; if (depth === 0 && start >= 0) { out.set(key, text.slice(start, i).trimEnd()); start = -1; } }
    else if (c === ',' && depth === 1 && start >= 0) { out.set(key, text.slice(start, i).trimEnd()); start = -1; }
  }
  return out;
}

/**
 * The JSON written back without reflowing what did not change: a top-level key whose value is the same keeps its text exactly as
 * it was (its one-line lists, its own layout); only a new or changed key is laid out by formatJson.
 */
export function rewriteJson(before, value) {
  let old;
  try { old = JSON.parse(before); } catch { return `${formatJson(value)}\n`; }
  return `{\n${entriesText(topLevelTexts(before), old, value, '  ').join(',\n')}\n}\n`;
}
/** Each key of `now` as text: unchanged, exactly as it was written (its own spacing too); changed, its value kept where it can be. */
const entriesText = (texts, was, now, inner) => Object.entries(now).map(([k, v]) => (!texts.has(k) ? `${inner}${JSON.stringify(k)}: ${formatJson(v, inner)}`
  : same(was[k], v) ? `${inner}${texts.get(k)}` : `${inner}${JSON.stringify(k)}: ${keepText(valueText(texts.get(k), k), was[k], v, inner)}`));
/** The value's text in a `"key": value` piece. */
const valueText = (piece, key) => piece.slice(piece.indexOf(':', JSON.stringify(key).length) + 1).trim();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * A value written back from its old text: unchanged, the old text; a list that only grew at its end, the old text with the new
 * entries added in its own layout (one line stays one line); an object, each key the same way; anything else laid out anew.
 */
function keepText(text, was, now, indent) {
  if (same(was, now)) return text;
  if (Array.isArray(was) && Array.isArray(now) && was.length && now.length > was.length && was.every((x, i) => same(x, now[i]))) {
    const end = text.lastIndexOf(']');
    const extra = now.slice(was.length);
    if (!text.includes('\n')) return `${text.slice(0, end).trimEnd()}, ${extra.map((x) => formatJson(x, `${indent}  `)).join(', ')}]`;
    const lastLine = text.slice(0, end).trimEnd().split('\n').at(-1);
    const pad = /^\s*/.exec(lastLine)[0] || `${indent}  `;
    return `${text.slice(0, end).trimEnd()},\n${extra.map((x) => `${pad}${formatJson(x, pad)}`).join(',\n')}${text.slice(text.slice(0, end).trimEnd().length)}`;
  }
  if (was && now && typeof was === 'object' && typeof now === 'object' && !Array.isArray(was) && !Array.isArray(now) && text.includes('\n')) {
    return `{\n${entriesText(topLevelTexts(text), was, now, `${indent}  `).join(',\n')}\n${indent}}`;
  }
  return formatJson(now, indent);
}
