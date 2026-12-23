// The values a change moved, read from the code (the figures of a change, lib/changetext.mjs): each top-level setting
// (const NAME = a number, a sum of numbers, a text, yes or no) before and after, with its unit from its name and its title
// from the comment over it. A figure is drawn only from these; the builder may name one, never give its numbers. Pure: texts in.

// the number a setting's sum gives: digits and + - * / ( ) only, nothing run; undefined for anything else
import { inMode } from './standalone.mjs';

function sum(raw) {
  const toks = raw.replace(/_/g, '').match(/\d+(?:\.\d+)?|\.\d+|\S/g) ?? [];
  let i = 0;
  const atom = () => { const t = toks[i++]; if (t === '(') { const v = add(); return toks[i++] === ')' ? v : NaN; } if (t === '-') return -atom(); return /^[\d.]/.test(t ?? '') ? Number(t) : NaN; };
  const mul = () => { let v = atom(); while (toks[i] === '*' || toks[i] === '/') v = toks[i++] === '*' ? v * atom() : v / atom(); return v; };
  const add = () => { let v = mul(); while (toks[i] === '+' || toks[i] === '-') v = toks[i++] === '+' ? v + mul() : v - mul(); return v; };
  const v = add();
  return i === toks.length && Number.isFinite(v) ? v : undefined;
}

/** A setting's value as written: a number, a text or yes/no; undefined for anything else (a call, a name, a list). */
export function valueOf(raw) {
  const r = String(raw).trim();
  if (r === 'true' || r === 'false') return r === 'true';
  if (/^'[^'\n]*'$|^"[^"\n]*"$/.test(r)) return r.slice(1, -1);
  return /^[-\d._*/+() ]+$/.test(r) && /\d/.test(r) ? sum(r) : undefined;
}

// a comment's first plain words: no card numbers, cut at the first sentence, short
const firstWords = (c) => { const t = c.replace(/\s*\((?:cards?) #[^)]*\)/g, '').split(/[:;.]\s| — | \(|, (?:so|as|which|or) /)[0].replace(/[.:;]$/, '').replace(/,\s*(?:in\s+)?(?:ms|s|m|km|px|days|min)$/, '').trim(); return t && t.length <= 70 ? t : ''; };

/** The first words of the comment right above line i (its last sentence of // lines, or a /** block), or ''. */
function commentAbove(lines, i) {
    // the comment right above: its last sentence of // lines (a file's opening words over it are not its), or a /** */ block
    // that ends on the line before
    const above = [];
    for (let k = i - 1; k >= 0; k--) {
      const t = lines[k].trim();
      if (/^\/\//.test(t)) {
        const w = t.replace(/^\/\/+\s?/, '');
        if (above.length && /[.!?]$/.test(w)) break;
        above.unshift(w);
        // a block that runs up to the file's top opens the file: the setting's is its last sentence, from the line that starts it
        if (k === 0 || lines.slice(0, k).every((x) => !x.trim() || /^#!/.test(x.trim()))) { let s = above.length - 1; while (s > 0 && /^[a-z]/.test(above[s])) s--; above.splice(0, s); }
        continue;
      }
      if (/\*\/$/.test(t) && /^(?:\/\*|\*)/.test(t)) {
        const block = [];
        for (let j = k; j >= 0; j--) { const u = lines[j].trim(); if (!/^(?:\/\*|\*)/.test(u)) { block.length = 0; break; } block.unshift(u.replace(/^\/\*+\s?|\*\/$|^\*\s?/g, '').trim()); if (/^\/\*/.test(u)) break; }
        above.push(...block);
      }
      break;
    }
  return firstWords(above.filter(Boolean).join(' '));
}

/** The file's top-level settings: Map NAME -> { value, raw, doc }. Only a name in capitals at the start of a line (not inside
 * a function), with a value valueOf reads; doc: the first words of the comment right above it. */
export function settingsOf(text) {
  const out = new Map();
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  lines.forEach((l, i) => {
    // the value ends at ; or a comment, never inside a text ('https://...' is one value)
    const m = /^(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*(?::\s*[\w<>|' ]+)?\s*=\s*('[^'\n]*'|"[^"\n]*"|(?:[^;/'"]|\/(?![/*]))+?)\s*;?\s*(?:\/\/.*|\/\*.*)?$/.exec(l);
    if (!m) return;
    const value = valueOf(m[2]);
    if (value === undefined) return;
    out.set(m[1], { value, raw: m[2].trim(), doc: commentAbove(lines, i) });
  });
  return out;
}

// a unit from the end of a name, by fixed rules
const UNITS = [['_MS', 'ms'], ['_SECONDS', 's'], ['_S', 's'], ['_MINUTES', 'min'], ['_KMH', 'km/h'], ['_KM', 'km'], ['_M', 'm'], ['_PX', 'px'], ['_DAYS', 'days']];
/** A setting's unit from its name (WARM_WAIT_MS: ms), or ''. */
export const unitOf = (name) => UNITS.find(([end]) => String(name).endsWith(end))?.[1] ?? '';

const round = (v) => String(Number(v.toFixed(v >= 10 ? 1 : 2)));
const PARTS = { 0.5: 'a half', [1 / 3]: 'one third', [2 / 3]: 'two thirds', 0.25: 'a quarter', 0.75: 'three quarters' };
/** A value as the owner reads it: 600 ms as 0.6 s, 600000 ms as 10 min, 10000 m as 10 km, 1/3 as one third, yes/no. */
export function sayValue(v, unit = '') {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'string') return '"' + v + '"';
  if (v == null) return 'none';
  const num = (n) => Number(n).toLocaleString('en').replace(/,/g, ' ');
  // a long time in days or hours, when it is a whole number of them (604800 s: 7 days)
  const sec = unit === 'ms' ? v / 1000 : unit === 's' ? v : null;
  if (sec != null && sec >= 86400 && sec % 86400 === 0) return round(sec / 86400) + (sec === 86400 ? ' day' : ' days');
  if (sec != null && sec >= 7200 && sec % 3600 === 0) return round(sec / 3600) + ' h';
  if (unit === 'ms') return v >= 60000 && v % 60000 === 0 ? round(v / 60000) + ' min' : v >= 1000 || (v > 0 && v % 100 === 0) ? round(v / 1000) + ' s' : num(v) + ' ms';
  if (unit === 's') return v >= 120 && v % 60 === 0 ? round(v / 60) + ' min' : round(v) + ' s';
  if (unit === 'm') return v >= 1000 ? round(v / 1000) + ' km' : num(v) + ' m';
  if (unit) return (Number.isInteger(v) ? num(v) : round(v)) + ' ' + unit;
  const part = Object.entries(PARTS).find(([k]) => Math.abs(Number(k) - v) < 1e-9)?.[1];
  return part ?? (Number.isInteger(v) ? num(v) : round(v));
}

// where a regex that starts at i ends (a / where a value starts, as after ( , = or a line's start); i when it is none
function regexEnd(text, i, before) {
  if (text[i] !== '/' || text[i + 1] === '/' || text[i + 1] === '*' || !/(^|[(,=:[!&|?{};])\s*$/.test(before.slice(-40))) return i;
  let j = i + 1, cls = false;
  for (; j < text.length && text[j] !== '\n'; j++) { const d = text[j]; if (d === '\\') j++; else if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; }
  return text[j] === '/' ? j : i;
}
// the code without its comments (texts kept), so a call written in a comment is no call
function code(text) {
  let out = '', q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { out += c; if (c === '\\') out += text[++i] ?? ''; else if (c === q) q = null; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    // a block comment keeps its line breaks, so a line counted in the code is the same line in the file
    if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2), end = e < 0 ? text.length : e + 2; out += ' ' + text.slice(i, end).replace(/[^\n]/g, ''); i = end - 1; continue; }
    // a regex (a / where a value starts) is kept whole: its // or ' is no comment and no text
    const r = regexEnd(text, i, out);
    if (r > i) { out += text.slice(i, r + 1); i = r; continue; }
    if (c === '"' || c === "'" || c === '\x60') q = c;
    out += c;
  }
  return out;
}
// each call to callee: what it is assigned to (t = setTimeout(...)) and its arguments at the top level, as text
function calls(text, callee) {
  const out = [];
  for (const m of text.matchAll(new RegExp('(?:([\\w.$]+)(?:\\s*:\\s*[\\w.$<>|\\s]+?)?\\s*=\\s*)?(?:\\b(?:window|globalThis|self)\\.)?\\b' + callee + '\\s*\\(', 'g'))) {
    let depth = 0, q = null, from = m.index + m[0].length, end = text.length;
    const args = [];
    for (let i = from - 1; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      const r = regexEnd(text, i, text.slice(Math.max(0, i - 40), i));
      if (r > i) { i = r; continue; }
      if (c === '"' || c === "'" || c === '\x60') q = c;
      else if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') { if (--depth === 0) { args.push(text.slice(from, i)); end = i; break; } }
      else if (c === ',' && depth === 1) { args.push(text.slice(from, i)); from = i + 1; }
    }
    out.push({ to: m[1] ?? null, args, at: m.index, end });
  }
  return out;
}
/** The shape a value takes in the code, by fixed patterns: 'wait' for a time (_MS, _S) that is the delay of a setTimeout
 * (its second argument), with again: true when that timer is cleared in the same file (a wait that starts over at each
 * change); 'batch' for a count with no unit that cuts a list in pieces (list.slice(i, i + NAME) with i += NAME, list.splice(0, NAME)),
 * with what the list holds in words; else null. Comments are not read. */
export function shapeOf(name, unit, texts, value) {
  if (unit === '' && Number.isInteger(value) && value >= 2) {
    const cut = new RegExp('([A-Za-z_$][\\w$]*)\\s*\\.\\s*(?:slice\\(\\s*([\\w$]+)\\s*,\\s*\\2\\s*\\+\\s*' + name + '\\s*\\)|splice\\(\\s*0\\s*,\\s*' + name + '\\s*\\))', 'g');
    const re = (s) => s.replace(/\$/g, '\\$');
    // a name that says one text (text, line, json, url ...) is cut in characters, no list
    const oneText = /(?:^|[a-z_])(?:text|str|string|line|json|html|name|key|word|path|url|body|src|source|content)$/i;
    for (const t of texts.map(code)) {
      const plain = t.replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|\x60(?:\\.|[^\x60\\])*\x60/g, '""');
      for (const m of plain.matchAll(cut)) {
        if (oneText.test(m[1])) continue;
        // a slice moves on by the whole piece (i += NAME) in its own loop (from the loop's head to just after the slice); one
        // that moves by 1 is a sliding window, no batch
        const head = Math.max(...[...plain.slice(0, m.index).matchAll(/\b(?:for|while)\s*\(/g)].map((x) => x.index), 0), loop = plain.slice(head, m.index + m[0].length + 200);
        if (!m[2] || new RegExp('(^|[^\\w$])' + re(m[2]) + '\\s*(?:\\+=\\s*|=\\s*' + re(m[2]) + '\\s*\\+\\s*)' + name + '(?![\\w$])').test(loop)) return { kind: 'batch', of: split(m[1]) };
      }
    }
    return null;
  }
  if (unit !== 'ms' && unit !== 's') return null;
  const word = new RegExp('(^|[^\\w$])' + name + '(?![\\w$])');
  for (const t of texts.map(code)) {
    for (const c of calls(t, 'setTimeout')) {
      if (!word.test(c.args[1] ?? '')) continue;
      const again = !!c.to && calls(t, 'clearTimeout').some((x) => x.args[0]?.trim() === c.to);
      return { kind: 'wait', again };
    }
  }
  return null;
}

/** A code name in words: warmRadiusM -> warm radius m, WARM_MAX -> warm max. */
export const split = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
// a name's unit when it is the input of a range: km, riseM (m), waitMs (ms), or none
const inputUnit = (n) => (/^km$|Km$/.test(n) ? 'km' : /^m$|M$/.test(n) ? 'm' : /Ms$/.test(n) ? 'ms' : '');
// "km * 1000 * SHARE", "riseM / GRADIENT", "(km ?? DEFAULT) * 1000 * SHARE": the input and what it is multiplied by
function product(expr, value) {
  const terms = expr.trim().replace(/^\((.*)\)$/s, '$1').split(/\s*([*/])\s*/);
  let input = null, k = 1;
  const names = [];
  for (let i = 0; i < terms.length; i += 2) {
    const t = terms[i].trim(), div = terms[i - 1] === '/';
    const inp = /^\(?\s*([a-z][\w]*)(?:\s*\?\?\s*[\w.]+)?\s*\)?$/.exec(t);
    let v;
    if (inp) { if (input || div) return null; input = inp[1]; continue; }
    if (/^\d[\d_.]*$/.test(t)) v = Number(t.replace(/_/g, ''));
    else if (/^[A-Z][A-Z0-9_]*$/.test(t)) { v = value(t); names.push(t); }
    if (typeof v !== 'number' || !v) return null;
    k = div ? k / v : k * v;
  }
  return input ? { input, k, names } : null;
}
const HEADS = [/function\s*\*?\s*(\w+)\s*(?:<[^>]*>)?\([^)]*\)\s*(?::[^{]+)?$/, /(?:const|let|var)\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\s*\w*\s*)?\([^)]*\)\s*(?::[^{=]+)?(?:=>\s*)?$/, /(?:^|[\s;{}])(?!(?:if|for|while|switch|catch|return|function)\b)(\w+)\s*\([^)]*\)\s*(?::[^{]+)?$/];
function enclosing(code, lines, at) {
  // braces in texts are no braces: the texts blanked, the same length
  const src = code.replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, (s) => s.replace(/[^\n]/g, ' '));
  const found = (name, i) => ({ fn: name, doc: commentAbove(lines, src.slice(0, i).split('\n').length - 1) });
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    const ch = src[i];
    if (ch === '}') depth++;
    else if (ch === '{') {
      if (depth > 0) { depth--; continue; }
      const head = src.slice(Math.max(0, i - 300), i).replace(/\s+$/, ''), cut = Math.max(head.lastIndexOf(';'), head.lastIndexOf('}'), head.lastIndexOf('{')) + 1, h = head.slice(cut);
      for (const re of HEADS) { const m = re.exec(h); if (m) return found(m[1], i - head.length + cut + m.index + (m[0].length - m[0].trimStart().length)); }
    }
  }
  // an arrow whose body is the call: const name = (km) => Math.min(...)
  const before = src.slice(0, at), from = Math.max(before.lastIndexOf(';'), before.lastIndexOf('}'), before.lastIndexOf('{')) + 1;
  const m = /(?:const|let|var)\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>\s*$/.exec(before.slice(from));
  return m ? found(m[1], from + m.index) : { fn: '', doc: '' };
}
// each range in a text: Math.min(MAX, Math.max(MIN, x * SHARE)) or Math.max(MIN, Math.min(MAX, ...)), with the function it is in
function rangesIn(text, value) {
  const src = code(String(text)), lines = String(text).replace(/\r\n/g, '\n').split('\n'), out = [];
  for (const [outer, inner] of [['Math.min', 'Math.max'], ['Math.max', 'Math.min']]) {
    for (const c of calls(src, outer.replace('.', '\\.'))) {
      if (c.args.length !== 2) continue;
      const [a, b] = c.args.map((s) => s.trim()), lim = /^[A-Z][A-Z0-9_]*$/.test(a) ? a : /^[A-Z][A-Z0-9_]*$/.test(b) ? b : null;
      const rest = lim === a ? b : a;
      if (!lim || !rest.startsWith(inner + '(')) continue;
      // the inner call is the whole argument: Math.max(MIN, x) + EXTRA is no range
      const [ic] = calls(rest, inner.replace('.', '\\.'));
      if (!ic || ic.args.length !== 2 || ic.at !== 0 || rest.slice(ic.end + 1).trim()) continue;
      const [p, q] = ic.args.map((s) => s.trim()), lim2 = /^[A-Z][A-Z0-9_]*$|^\d[\d_.]*$/.test(p) ? p : /^[A-Z][A-Z0-9_]*$|^\d[\d_.]*$/.test(q) ? q : null;
      const pr = lim2 && product(lim2 === p ? q : p, value);
      const num = (n) => (/^\d/.test(n) ? Number(n.replace(/_/g, '')) : value(n));
      const [maxN, minN] = outer === 'Math.min' ? [lim, lim2] : [lim2, lim];
      const max = num(maxN), min = num(minN);
      if (!pr || typeof max !== 'number' || typeof min !== 'number' || !(max > min) || !(pr.k > 0)) continue;
      // the function it is in: the nearest unclosed { before it whose head is a function (a block of an if is passed
      // through), else an arrow the call is the body of; its comment is the one over its head
      const { fn, doc } = enclosing(src, lines, c.at);
      out.push({ fn: fn ?? '', doc, min, max, minName: minN, maxName: maxN, input: pr.input, k: pr.k, unit: unitOf(/^\d/.test(maxN) ? minN : maxN), inUnit: inputUnit(pr.input), names: [minN, maxN, ...pr.names].filter((n) => /^[A-Z]/.test(n)) });
    }
  }
  return out;
}
/** The ranges a change made or moved: a value kept between a floor and a cap that grows with an input (Math.min(MAX,
 * Math.max(MIN, x * SHARE))), in a file of the change; a setting another file holds is read through lookup(name, file,
 * 'was' | 'now'). files: [{ id, path, was, now }]. [{ id, fn, doc, min, max, input, k, unit, inUnit, names, was: { min, max, k } | undefined }] */
export function rangesOf(files, lookup = () => undefined) {
  const out = [];
  for (const f of files) {
    if (f.now == null) continue;
    const own = settingsOf(f.now), old = f.was == null ? new Map() : settingsOf(f.was);
    const nowV = (n) => (own.has(n) ? own.get(n).value : lookup(n, f, 'now')), wasV = (n) => (old.has(n) ? old.get(n).value : lookup(n, f, 'was'));
    const before = f.was == null ? [] : rangesIn(f.was, wasV);
    // the old range of the same function and input, in the same order (a function may clamp twice)
    const seen = new Map();
    for (const r of rangesIn(f.now, nowV)) {
      const key = r.fn + ' ' + r.input, n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      const b = before.filter((x) => x.fn + ' ' + x.input === key)[n];
      if (b && b.min === r.min && b.max === r.max && b.k === r.k) continue;
      out.push({ id: f.id, fn: r.fn, doc: r.doc, min: r.min, max: r.max, minName: r.minName, maxName: r.maxName, input: r.input, k: r.k, unit: r.unit, inUnit: r.inUnit, names: r.names, was: b ? { min: b.min, max: b.max, k: b.k } : undefined });
    }
  }
  return out;
}

// a step the code reader says as an early stop: "When X: stops here", or one that gives back nothing (a no is an answer)
const STOP = /^When (.+): (?:stops here|gives back (?:nothing|an empty list))$/;
// the stops a function opens with (a line that only works something out may sit between them)
function opening(fn) {
  const out = [];
  for (const s of fn?.steps ?? []) {
    if (s.d !== 0) break;
    const m = STOP.exec(s.t);
    if (!m) { if (/^Works out /.test(s.t)) continue; break; }
    // "key is key" (this.key === key) says nothing to the owner: kept out, as a stop all the same
    const same = /^(.+?) (?:is not|is) (.+)$/.exec(m[1]);
    out.push(same && same[1] === same[2] ? null : m[1]);
  }
  return out.filter(Boolean);
}
/** Where a new or changed function now does nothing: the stops it opens with, read aloud by the code reader, when one is
 * new. files: [{ id, was: Fn[] | null, now: Fn[] | null }] (readFunctions). [{ id, key, title, stops: [{ t, fresh }] }] */
export function stopsOf(files) {
  const out = [], before = files.flatMap((f) => f.was ?? []);
  // a stop the old code had anywhere in the change, at any depth, is no new one (code that moved, or was split out)
  const anywhere = new Set(before.flatMap((x) => x.steps).map((s) => STOP.exec(s.t)?.[1]).filter(Boolean));
  // words the owner can read: short, no code left in them (brackets, "number" for an index, "that value"), no one-letter names
  const SHORT = new Set(['a', 'an', 'is', 'or', 'no', 'at', 'of', 'in', 'to', 'by', 'on', 'it', 'up', 'km', 'kg', 'ms', 'id', 'ok']);
  const plain = (t) => t.length <= 40 && !/[()[\]{}]| number |that value|"/.test(t) && !(t.match(/[a-z]+/gi) ?? []).some((w) => w.length <= 2 && !SHORT.has(w.toLowerCase()));
  for (const f of files) {
    for (const fn of f.now ?? []) {
      // its old self: in its own file, else one of that name another file of the change had (code that moved)
      if (before.some((x) => x.body === fn.body)) continue;
      const old = (f.was ?? []).find((x) => x.key === fn.key) ?? before.find((x) => x.name === fn.name);
      const was = new Set(opening(old)), stops = opening(fn).filter(plain).map((t) => ({ t, fresh: !was.has(t) && !anywhere.has(t) }));
      if (stops.some((s) => s.fresh)) out.push({ id: f.id, key: fn.key, title: fn.title, stops });
    }
  }
  return out;
}

// the outcomes a function picks between, from the code reader's steps: "When X: gives back A" lines, then "Gives back B"
// (or one line "Gives back A when X, else B"); null when it does more than pick, or picks between a yes and a no
function choices(fn) {
  const top = (fn?.steps ?? []).filter((s) => s.d === 0 && !/^Works out /.test(s.t));
  if ((fn?.steps ?? []).some((s) => s.d > 0)) return null;
  let out = [];
  const one = top.length === 1 && /^Gives back (.+) when (.+), else (.+)$/.exec(top[0].t);
  if (one && !/ when /.test(one[3])) out = [{ v: one[1], when: one[2] }, { v: one[3], when: '' }];
  else {
    for (const [i, s] of top.entries()) {
      const w = /^When (.+): gives back (.+)$/.exec(s.t), last = i === top.length - 1 && /^Gives back (.+)$/.exec(s.t);
      if (w) out.push({ v: w[2], when: w[1] }); else if (last) out.push({ v: last[1], when: '' }); else return null;
    }
    if (!out.length || out.at(-1).when) return null;
  }
  // a value it works out first is part of the pick only when a condition or an outcome says it; else it does more
  for (const s of (fn?.steps ?? []).filter((x) => /^Works out /.test(x.t))) {
    const name = s.t.replace(/^Works out (?:a value: .*|the )?/, '').split(':')[0].trim();
    if (!name || !out.some((o) => (o.v + ' ' + o.when).includes(name))) return null;
  }
  // words the owner reads (no code, no "that value", no one-letter name, no check of a type), and two real outcomes: a
  // thing or nothing is a filter, a yes or a no an answer
  const plain = (t) => t.length <= 32 && !/[:()[\]{}…,]| number |[a-z][A-Z]|that value|a step to run later|the type of|^""$/.test(t) && !(t.match(/[a-z]+/gi) ?? []).some((w) => w.length === 1 && !/^[ai]$/i.test(w));
  const empty = (v) => /^(?:nothing|an empty list|yes|no)$/.test(v);
  if (out.length < 2 || out.length > 3 || !out.every((o) => plain(o.v) && plain(o.when || 'otherwise'))) return null;
  if (new Set(out.map((o) => o.v)).size !== out.length || out.filter((o) => !empty(o.v)).length < 2) return null;
  return out;
}
/** Where a new or changed function picks one of two or three outcomes: [{ id, key, title, options: [{ v, when, fresh }] }],
 * an option new when the old function did not give it back under that condition. files as stopsOf. */
export function picksOf(files) {
  const out = [], before = files.flatMap((f) => f.was ?? []);
  for (const f of files) for (const fn of f.now ?? []) {
    if (before.some((x) => x.body === fn.body)) continue;
    const now = choices(fn);
    if (!now) continue;
    // a function that only moved or was renamed picks as one in the old code did: not drawn
    const same = (a, b) => a && a.length === b.length && a.every((o, i) => o.v === b[i].v && o.when === b[i].when);
    if (before.some((x) => same(choices(x), now))) continue;
    // its old self: what it picked, or the one thing it gave back
    const old = (f.was ?? []).find((x) => x.key === fn.key) ?? before.find((x) => x.name === fn.name);
    const only = old?.steps.length === 1 && /^Gives back (.+)$/.exec(old.steps[0].t), was = choices(old) ?? (only ? [{ v: only[1], when: '' }] : []);
    const options = now.map((o) => ({ ...o, fresh: !was.some((w) => w.v === o.v && w.when === o.when) }));
    if (options.some((o) => o.fresh)) out.push({ id: f.id, key: fn.key, title: fn.title, options });
  }
  return out;
}

// words still in code: a bracket, a colon, a joined name
const CODE_WORDS = /[()[\]{}:]|[a-z][A-Z]/;
/** A value written as code, not words: one name with a capital inside, an underscore between letters or a dot between names
 * (bikeProfile, BIKE_PROFILE, Profile.bike); an acronym (GPS) or "e.g." stays a word. */
export const CODE_VALUE = /^(?=[\w$.]+$)(?=.*(?:[a-z][A-Z]|[A-Za-z0-9]_[A-Za-z0-9]|[A-Za-z]\.[A-Za-z]{2,}))/;
// a condition's " or " parts, outside brackets: "trip or is one of (a or b)" is two
function orParts(t) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++; else if (t[i] === ')') depth--;
    else if (depth === 0 && t.startsWith(' or ', i)) { out.push(t.slice(from, i)); from = i + 4; i += 3; }
  }
  return [...out, t.slice(from)];
}
// a yes-or-no function's cases: each "When A or B: gives back no" line split into its cases, and what it gives back
// otherwise ("Gives back yes" last); null for any other function
function casesOf(fn) {
  const steps = fn?.steps ?? [], last = steps.at(-1);
  const end = last?.d === 0 && /^Gives back (yes|no)$/.exec(last.t);
  if (!end) return null;
  const out = { yes: [], no: [], otherwise: end[1], loop: '' };
  // a step it does on the way, or an if with more than a return in it, makes it more than a yes or a no: not read; a loop
  // whose lines only answer is kept as it is (loop), not drawn
  const out0 = { loop: '' };
  for (const [i, s] of steps.slice(0, -1).entries()) {
    if (s.d > 0) { if (!/^When .+: gives back (yes|no)$/.test(s.t) || !/^Goes over /.test(steps.slice(0, i + 1).findLast((x) => x.d === 0)?.t ?? '')) return null; out0.loop += s.t + '\n'; continue; }
    if (/^Goes over /.test(s.t)) { out0.loop += s.t + '\n'; continue; }
    const m = /^When (.+): gives back (yes|no)$/.exec(s.t);
    if (!m) return null;
    // a condition with an "and" in it is one case, not split
    // an "and" is one case; so is "no a or b", which may be "neither a nor b" ("no is ok (x) or b" is two: the no is the call's)
    const parts = m && orParts(m[1]);
    if (m) out[m[2]].push(...(/ and /.test(m[1]) || (/^no /.test(m[1]) && parts.length > 1 && !parts[0].includes('(')) ? [m[1]] : parts));
  }
  out.loop = out0.loop;
  // a loop line giving the otherwise answer can overrule: not read
  if (out.loop.includes('gives back ' + out.otherwise)) return null;
  return out.yes.length || out.no.length ? out : null;
}
/** Who a yes-or-no function now takes: the cases a change added to or took out of its "no" (or "yes") lines, with the ones it
 * kept: [{ id, key, title, otherwise, sides: { yes: [{ t, st }], no: [{ t, st }] } }], st 'same', 'new' (added to that side)
 * or 'moved' (taken out of the other side, so it now falls to this one). files as stopsOf. */
export function takesOf(files) {
  const out = [];
  for (const f of files) for (const fn of f.now ?? []) {
    const old = (f.was ?? []).find((x) => x.key === fn.key);
    const now = casesOf(fn), was = casesOf(old);
    // a line giving the otherwise answer early can overrule the cases: not drawn
    if (!now || !was || now.otherwise !== was.otherwise || now.loop !== was.loop || now[now.otherwise].length || was[was.otherwise].length) continue;
    const other = now.otherwise, ruled = other === 'yes' ? 'no' : 'yes';
    const kept = now[ruled].map((t) => ({ t, st: was[ruled].includes(t) ? 'same' : 'new' }));
    // a case taken out falls to the other answer; where another came in too it may have been edited: struck where it was
    const edited = kept.some((c) => c.st === 'new');
    const out1 = was[ruled].filter((t) => !now[ruled].includes(t));
    const gone = edited ? [] : out1.map((t) => ({ t, st: 'moved' }));
    if (edited) kept.push(...out1.map((t) => ({ t, st: 'gone' })));
    if (!out1.length && !edited) continue;
    out.push({ id: f.id, key: fn.key, title: fn.title, otherwise: other, sides: { [ruled]: kept, [other]: gone } });
  }
  return out;
}

/** The values a change moved or added: files [{ id, path, was, now }] (texts; was null for a new file, now null for a gone one).
 * [{ id, name, was, now, unit, doc }] (was undefined: new; a value that stayed is left out). */
export function valuePairs(files) {
  const out = [];
  for (const f of files) {
    if (f.now == null) continue;
    const A = f.was == null ? new Map() : settingsOf(f.was), B = settingsOf(f.now);
    for (const [name, b] of B) {
      const a = A.get(name);
      if (a && a.value === b.value) continue;
      out.push({ id: f.id, name, was: a ? a.value : undefined, now: b.value, unit: unitOf(name), doc: b.doc || a?.doc || '' });
    }
  }
  // a value's shape is read where it is used: any file of the change
  // its own file, and the others that use the name without a setting of that name of their own
  const own = (p) => files.filter((f) => f.now != null && (f.id === p.id || !settingsOf(f.now).has(p.name))).map((f) => f.now);
  for (const p of out) { const s = typeof p.now === 'number' ? shapeOf(p.name, p.unit, own(p), p.now) : null; if (s) p.shape = s; }
  return out;
}

/** A figure's title: the builder's words for it (Name:), else the comment over it, else its name in words without its unit. */
export function figureTitle(p, named) {
  const t = named?.get(p.name) || p.doc || p.name.toLowerCase().split('_').filter((w, i, a) => !(i === a.length - 1 && unitOf(p.name) && UNITS.some(([end]) => end === '_' + w.toUpperCase()))).join(' ');
  return t ? t[0].toUpperCase() + t.slice(1) : p.name;
}

/** The numbers a card states that no moved value holds ("1.5 seconds" with no 1500 ms among them): said at the hand-over. */
export function numbersNotRead(text, pairs) {
  const vals = pairs.flatMap((p) => [p.was, p.now].filter((v) => typeof v === 'number').map((v) => ({ v, unit: p.unit })));
  // the value, its units, and as the page writes it (0.6 s, one third as 33%)
  const exact = ({ v }) => [v, v / 1000, v / 60000, v / 3600000, v / 60], shown = ({ v, unit }) => [v * 100, ...(sayValue(v, unit).match(/\d+(?:\.\d+)?/g) ?? []).map(Number)];
  const out = [];
  // 12 500 and 12,500 are one number, as the page writes it; 1,5 is one and a half
  for (const m of String(text ?? '').matchAll(/\d{1,3}(?:[ ,]\d{3})+(?:\.\d+)?(?!\d)|\d+(?:[.,]\d+)?/g)) {
    const n = /^\d{1,3}(?:[ ,]\d{3})+/.test(m[0]) ? Number(m[0].replace(/[ ,]/g, '')) : Number(m[0].replace(',', '.'));
    // the value in its units exactly; as the page shows it, as precise as the card writes it (1.23 s is 1234 ms, 33% a third)
    const near = 0.5 * 10 ** -((/[.,](\d+)$/.exec(m[0])?.[1].length) ?? 0);
    if (!vals.some((x) => exact(x).some((f) => Math.abs(f - n) < 1e-9) || shown(x).some((f) => Math.abs(f - n) < near))) out.push(m[0]);
  }
  return out;
}

/** Every figure of a change, as its text draws them, and the notes for the builder about the brief. texts: the
 * change's code files [{ id, path, was, now }]; brief: { named, cards } (briefOf); lookup(name, file, side): a setting from
 * a file outside the change; fnsOf(path, text): the code reader's functions (readFunctions), null when there is none. */
export function figuresOf({ texts, brief, lookup = () => undefined, fnsOf = null }) {
  const notes = [], pairs = valuePairs(texts);
  const ranges = rangesOf(texts, lookup);
  // a side the reader cannot read (null though the file was there) would make every old stop look new: that file is left out
  const read2 = fnsOf ? texts.map((t) => ({ id: t.id, was: fnsOf(t.path, t.was), now: fnsOf(t.path, t.now), t })) : [];
  // (one whose new side cannot be read still gives its old functions, so a stop that moved out of it is no new one)
  const takes = fnsOf ? takesOf(read2.filter((x) => x.t.was && x.was).map(({ id, was, now }) => ({ id, was, now }))) : [];
  // a case says the builder's words where it calls a function a Name: line names (Name: isBike | bike rides: "no is allowed
  // (activity)" with Name: isAllowed | ... ); a case still in code words asks for one, by the function it calls
  const named2 = brief.named.filter((x) => x.t);
  // the words of the call a case makes, after any "and", "no" or "the x:" in front: "trip and is bike (activity)" -> "is bike"
  const callWords = (t) => /(?:^|: | and )(?:no |the )?([a-z0-9][a-z0-9 ]*?) \((?![\d.]+\))/i.exec(t.split(/ and (?=[^()]*(?:\(|$))/).at(-1).replace(/^/, ''))?.[1].trim() ?? null;
  const callOf = (t) => callWords(t)?.replace(/ ([a-z0-9])/gi, (x, ch) => ch.toUpperCase()) ?? null;
  for (const s of takes) {
    s.cases = [];
    for (const c of Object.values(s.sides).flat()) {
      // every Name: line a part of the case calls rewords that part; a case still in code words after them asks for words
      const hit = (x) => c.t === x.code || c.t === split(x.code) || callWords(c.t)?.toLowerCase() === split(x.code).toLowerCase() || new RegExp('(?:^| )' + split(x.code).toLowerCase().replace(/[.*+?^$()[\]{}|\\]/g, (ch) => '\\' + ch) + '(?: \\(|$)').test(c.t.toLowerCase());
      for (const n of named2) if (hit(n)) { s.cases.push(n.code); c.t = c.t === n.code ? n.t : c.t.replace(new RegExp(split(n.code).replace(/[.*+?^$()[\]{}|\\]/g, '\\$&') + '(?: \\([^)]*\\))?', 'i'), n.t); c.by = 'brief'; }
      if (c.by && CODE_WORDS.test(c.t)) delete c.by;
    }
    const raw = Object.values(s.sides).flat().filter((c) => !c.by && CODE_WORDS.test(c.t));
    for (const c of raw) notes.push('names: who ' + s.key + ' takes: the case "' + c.t + inMode`" needs a name in workflow/names.json: "` + (callOf(c.t) ?? '<the code name in it>') + '": "<at most four words>"');
  }
  const picks = fnsOf ? picksOf(read2.filter((x) => x.t.was == null || x.was).map(({ id, was, now }) => ({ id, was, now }))) : [];
  const stops = fnsOf ? stopsOf(read2.filter((x) => x.t.was == null || x.was).map(({ id, was, now }) => ({ id, was, now }))).filter((s) => !takes.some((t) => t.id === s.id && t.key === s.key)) : [];
  for (const x of brief.named.filter((y) => !y.kept)) if (!x.t) notes.push('brief: Name: ' + x.code + ' needs a code name, then | and a few words');
  const namedBy = new Map(brief.named.filter((x) => x.t).map((x) => [x.code, x.t]));
  // which figures this change draws past the cap: the ones its own brief names; a name kept from earlier changes
  // (workflow/names.json) only titles a figure
  const chosen = new Set(brief.named.filter((x) => x.t && !x.kept).map((x) => x.code));
  // a new setting a range draws is in that figure, not a tile of its own (one that moved keeps its tile)
  // (a pair of its own file, or of a file whose setting it imports by that name)
  const usedBy = (p) => ranges.some((r) => r.names.includes(p.name) && (r.id === p.id || new RegExp('import\\s*(?:type\\s*)?\\{[^}]*\\b' + p.name + '\\b').test(texts.find((t) => t.id === r.id)?.now ?? '')));
  const inRange = new Set(pairs.filter((p) => p.was === undefined && usedBy(p)).map((p) => p.name));
  for (const x of brief.named.filter((y) => y.t && !y.kept && inRange.has(y.code))) notes.push('brief: Name: ' + x.code + ' is drawn inside the range ' + ranges.find((r) => r.names.includes(x.code)).fn + ': name that one');
  for (const x of brief.named.filter((y) => y.t && !y.kept && !inRange.has(y.code))) if (!pairs.some((p) => p.name === x.code) && !ranges.some((r) => r.fn === x.code) && !stops.some((s) => s.key === x.code) && !picks.some((s) => s.key === x.code) && !takes.some((s) => s.key === x.code || s.cases.includes(x.code))) notes.push('brief: Name: ' + x.code + ' names no value the change moved (--figures lists them)');
  // a card may say a range's floor and cap, now and before, and where it bends
  const rangeVals = ranges.flatMap((r) => [r, ...(r.was ? [{ ...r, ...r.was }] : [])].flatMap((x) => [{ name: r.fn, now: x.min, unit: r.unit }, { name: r.fn, now: x.max, unit: r.unit }, { name: r.fn, now: x.min / x.k, unit: r.inUnit }, { name: r.fn, now: x.max / x.k, unit: r.inUnit }]));
  // and the numbers a 'does nothing when' figure says
  const stopVals = stops.flatMap((s) => s.stops.flatMap((x) => (x.t.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => ({ name: s.key, now: Number(n), unit: '' }))));
  const pickVals = picks.flatMap((s) => s.options.flatMap((o) => ((o.v + ' ' + o.when).match(/\d+(?:\.\d+)?/g) ?? []).map((n) => ({ name: s.key, now: Number(n), unit: '' }))));
  const takeVals = takes.flatMap((s) => Object.values(s.sides).flat().flatMap((c) => (c.t.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => ({ name: s.key, now: Number(n), unit: '' }))));
  for (const c of brief.cards) for (const n of numbersNotRead(c.before + ' ' + c.now, [...pairs, ...rangeVals, ...stopVals, ...pickVals, ...takeVals])) notes.push('brief: Card "' + c.title + '": ' + n + ' is in no value the change moved (say it with a figure, or leave the number out)');
  // at most two, the shortest first: a clean-up that moves many functions would fill the page
  // (a function the brief names is always drawn)
  // a case still in code words is drawn as "Name needed" (the hand-over asks for its name), never as the code
  for (const s of takes) for (const c of Object.values(s.sides).flat()) if (!c.by && CODE_WORDS.test(c.t)) { c.t = 'Name needed'; c.need = true; }
  const took = takes.sort((a, b) => Number(chosen.has(b.key) || b.cases.some((c) => chosen.has(c))) - Number(chosen.has(a.key) || a.cases.some((c) => chosen.has(c)))).filter((s, i) => i < 2 || chosen.has(s.key) || s.cases.some((c) => chosen.has(c))).map((s) => ({ ...s, kind: 'takes', name: s.key, title: namedBy.get(s.key) || s.title[0].toUpperCase() + s.title.slice(1), by: namedBy.has(s.key) ? 'brief' : 'code' }));
  const picked = picks.sort((a, b) => Number(chosen.has(b.key)) - Number(chosen.has(a.key))).filter((s, i) => i < 2 || chosen.has(s.key)).map((s) => ({ ...s, kind: 'picks', name: s.key, title: namedBy.get(s.key) || s.title[0].toUpperCase() + s.title.slice(1), by: namedBy.has(s.key) ? 'brief' : 'code' }));
  // (a function drawn as a pick is not drawn again for its stops; one past the two picks drawn keeps its stops)
  const figures = [...took, ...picked, ...stops.filter((s) => !picked.some((p) => p.id === s.id && p.key === s.key)).sort((a, b) => Number(chosen.has(b.key)) - Number(chosen.has(a.key)) || a.stops.length - b.stops.length).filter((s, i) => i < 2 || chosen.has(s.key)).map((s) => ({ ...s, kind: 'stops', name: s.key, title: namedBy.get(s.key) || s.title[0].toUpperCase() + s.title.slice(1), by: namedBy.has(s.key) ? 'brief' : 'code' })), ...ranges.map((r) => ({ ...r, kind: 'range', name: r.fn, title: namedBy.get(r.fn) || (r.doc ? r.doc[0].toUpperCase() + r.doc.slice(1) : r.fn ? split(r.fn) : 'A value between two limits'), inputWords: split(r.input), by: namedBy.has(r.fn) ? 'brief' : 'code' })),
    ...pairs.filter((p) => !inRange.has(p.name)).map((p) => ({ ...p, title: figureTitle(p, namedBy), by: namedBy.has(p.name) ? 'brief' : 'code' }))];
  // shapes first, then moved values, then new ones; six are shown
  figures.sort((a, b) => Number(!a.kind && !a.shape) - Number(!b.kind && !b.shape) || Number(a.was === undefined) - Number(b.was === undefined));
  return { figures, notes };
}

/** How big a change really is: its files counted by kind, app code first, from git's numstat rows ({ path, added, removed,
 * binary }); null when it is small (20 files or fewer) with no binary file in it, which needs no figure. Tests are code in a
 * test place, test data anything else there or a binary beside them; a file a tool writes (a lock file) is its own kind. */
export function sizeOf(rows, { isApp, isTest, isCode, isMade }) {
  if (rows.length <= 20 && !rows.some((r) => r.binary)) return null;
  const testPlace = (f) => isTest(f) || /(^|\/)(tests?|__tests__|spec|fixtures?|testdata)\//.test(f) || /[._-](test|spec)s?\.[^./]+$/.test(f);
  // app code as the rest of the page counts it first, so a file is never app code there and a test here
  const kindOf = (r) => isMade(r.path) ? 'made' : !r.binary && isApp(r.path) ? 'app' : testPlace(r.path) ? (!r.binary && isCode(r.path) ? 'tests' : 'data') : /\.(md|mdx|txt|rst)$/i.test(r.path) || /^docs?\//.test(r.path) ? 'docs' : 'other';
  const words = { app: 'app code', tests: 'tests', data: 'test data', docs: 'docs', made: 'written by a tool', other: 'the rest' };
  const groups = Object.keys(words).map((k) => {
    const of = rows.filter((r) => kindOf(r) === k);
    return { k, label: words[k], files: of.length, lines: of.reduce((s, r) => s + (r.binary ? 0 : r.added + r.removed), 0), binary: of.filter((r) => r.binary).length };
  }).filter((g) => g.files);
  const app = groups.find((g) => g.k === 'app')?.files ?? 0;
  return { kind: 'size', id: '', name: 'files', title: rows.length + ' files, ' + (app ? app + ' of them app code' : 'none of them app code'), by: 'code', groups };
}

/** A figure's title as one fixed sentence for its kind (the figures of a change), from the project's names (lib/names.mjs)
 * and the values the script read: never free text, never a code word. nameOf(code) gives the project's name or null;
 * fileName is the name of the file the figure is in. A name the project lacks reads "Name needed" (the hand-over asks for it). */
export function figureSentence(f, nameOf, fileName) {
  const NEED = 'Name needed';
  const nm = (k) => (k && nameOf(k)) || NEED;
  // mid-sentence a name starts small ("by route length"), unless it starts with a name of its own ("BRouter")
  const low = (t) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
  // a value in quotes is a code value: its name, else the gap
  // a value in quotes is a code value, and so is a bare code name (BIKE_PROFILE, Profile.bike, bikeProfile): its name, else the gap
  const plain = (t) => (CODE_VALUE.test(String(t ?? '').trim()) ? nameOf(String(t).trim()) || NEED.toLowerCase()
    : String(t ?? '').replace(/"([^"]*)"/g, (_, x) => nameOf(x) || NEED.toLowerCase()).replace(/[\w$]+(?:\.[\w$]+)*/g, (w) => (CODE_VALUE.test(w) ? nameOf(w) || NEED.toLowerCase() : w)));
  const v = (x) => sayValue(x, f.unit);
  // a sentence a person would say: what it is, then what it does now; what it was comes after, as "instead of"
  // (a value that was null moved from none; a name that ends in s is many things: "Bike rides are", "Saved routes do")
  const fresh = f.was === undefined, moved = !fresh && (f.was === null || typeof f.was !== 'object');
  // (not -ss, -us, -is: "Order status is", "Search radius is"; a few plurals with no s)
  const many = (t) => { const w = String(t ?? '').trim().toLowerCase(); return (/[^siu]s$/.test(w) && !/(?:ss)$/.test(w)) || /(?:^|\s)(?:people|children|men|women|data)$/.test(w); }, wasSaid = f.was === null ? 'none' : v(f.was);
  if (f.kind === 'size') return f.title;
  if (f.kind === 'range') {
    // was: the limits before when they moved; only the slope moved: whether it now grows faster or slower
    const was = !f.was ? '' : f.was.min !== f.min || f.was.max !== f.max ? ', instead of ' + v(f.was.min) + ' to ' + v(f.was.max) : f.was.k !== f.k ? ', and grows ' + (f.k > f.was.k ? 'faster' : 'slower') + ' with it than before' : '';
    return nm(f.rangeKey ?? f.fn) + (many(nm(f.rangeKey ?? f.fn)) ? ' now go from ' : ' now goes from ') + v(f.min) + ' to ' + v(f.max) + ', depending on ' + low(nm(f.input)) + was;
  }
  if (f.kind === 'stops') {
    // the new cases (else all of them): one or two said, more counted
    const anyNew = f.stops.some((s) => s.fresh), c = (anyNew ? f.stops.filter((s) => s.fresh) : f.stops).map((s) => plain(s.t));
    return nm(f.key) + (anyNew ? ' now ' : ' ') + (many(nm(f.key)) ? 'do' : 'does') + ' nothing when ' + (c.length <= 2 ? c.join(' or ') : c[0] + ', and in ' + (c.length - 1) + ' other cases');
  }
  if (f.kind === 'picks') { const o = f.options.find((x) => x.fresh) ?? f.options[0]; return (o.when ? plain(o.when).replace(/^./, (x) => x.toUpperCase()) : 'Anything else') + (o.fresh ? ' now gets ' : ' gets ') + plain(o.v); }
  if (f.kind === 'takes') {
    // the cases the change moved or added: to the side that says yes they now go to it; to no, they no longer do
    for (const side of ['yes', 'no']) {
      const cs = (f.sides[side] ?? []).filter((c) => c.st === 'moved' || c.st === 'new').map((c) => c.t);
      if (cs.length) return cs.join(' and ') + (side === 'yes' ? ' now go to ' : ' no longer go to ') + low(nm(f.key));
    }
    return nm(f.key);
  }
  const instead = moved ? ', instead of ' + wasSaid : '', is = (t) => (many(t) ? ' are now ' : ' is now ');
  if (f.shape?.kind === 'wait') return (fileName || NEED) + ' now waits ' + v(f.now) + (f.shape.again ? ' after the last input' : ' before it runs') + instead;
  if (f.shape?.kind === 'batch') return nm(f.name) + (moved ? ' went from ' + wasSaid + ' to ' + v(f.now) + ' at a time' : is(nm(f.name)) + v(f.now) + ' at a time');
  return nm(f.name) + (moved ? ' went from ' + wasSaid + ' to ' + v(f.now) : is(nm(f.name)) + v(f.now));
}
