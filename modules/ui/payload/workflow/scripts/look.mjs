#!/usr/bin/env node
// The style count: the colours, font sizes, corner radii and gaps the UI code really uses, against what the style allows
// (the tokens file, `ui.tokens`, and the sizes docs/STYLE.md names), and the files that use values outside it, worst first.
// It only reads; it changes nothing. The Look work (/ui look) and the drift check build on it.
// Usage: node workflow/scripts/look.mjs --plan small|medium|large | --count [--in src] [--top 10] [--json]
//        node workflow/scripts/look.mjs --drift [--base <commit>]   only the values this change adds: exit 1 when one is outside the style
//        (the gate's `style drift` check; workflow/levels.json says whether that fails the gate or only advises)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const KINDS = ['colour', 'size', 'radius', 'gap'];
const NAMES = { colour: 'Colours', size: 'Font sizes', radius: 'Corner radii', gap: 'Gaps (margin, padding, gap)' };
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/gi;
const LENGTH = /(-?\d*\.?\d+)(px|rem)\b/g;
const SKIP = new Set(['node_modules', 'dist', 'build', '.git', 'coverage']);

/** A colour written the same way every time: #abc and #AABBCC are one colour; rgb() with spaces squeezed out. */
export function normColour(c) {
  let s = c.toLowerCase().replace(/\s+/g, '');
  if (/^#[0-9a-f]{3,4}$/.test(s)) s = '#' + [...s.slice(1)].map((x) => x + x).join('');
  if (/^#[0-9a-f]{8}$/.test(s) && s.endsWith('ff')) s = s.slice(0, 7);
  return s;
}

/** The px lengths in a value (rem as 16 px), without the ones inside var(--x, fallback). */
export function lengths(value) {
  const out = [];
  for (const m of value.replace(/var\([^)]*\)/g, ' ').matchAll(LENGTH)) out.push(Math.abs(Number(m[1]) * (m[2] === 'rem' ? 16 : 1)));
  return out;
}

/** Which kind a property is about, or null. */
export function kindOf(prop) {
  if (prop === 'font-size' || prop === 'font') return 'size';
  if (/^border(-(top|bottom)-(left|right))?-radius$/.test(prop)) return 'radius';
  if (/^(margin|padding)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$/.test(prop) || /^(row-|column-)?gap$/.test(prop)) return 'gap';
  return null;
}

/** The declarations of a stylesheet: { prop, value, line }, comments left out. */
export function declarations(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const out = [];
  const re = /(^|[{;\s])(--[\w-]+|[a-z-]+)\s*:\s*([^;{}]+)/g;
  for (const m of text.matchAll(re)) {
    const before = text.slice(0, m.index + m[1].length);
    // a selector such as a:hover { is not a declaration: it is followed by {
    if (/^\s*\{/.test(text.slice(m.index + m[0].length))) continue;
    out.push({ prop: m[2].toLowerCase(), value: m[3].trim(), line: before.split('\n').length, end: text.slice(0, m.index + m[0].length).trimEnd().split('\n').length });
  }
  return out;
}

/** The CSS of an .html file: its <style> blocks and style="" attributes, each on the line where it stands. */
export function cssOfHtml(html) {
  let out = '', line = 1;
  for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>|\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const at = html.slice(0, m.index + (m[1] != null ? m[0].indexOf('>') + 1 : 0)).split('\n').length;
    if (at > line) { out += '\n'.repeat(at - line); line = at; }
    const body = m[1] ?? `x{${m[2] ?? m[3]};}`;
    out += body + '\n';
    line += (body.match(/\n/g)?.length ?? 0) + 1;
  }
  return out;
}

const tokenKind = (name) =>
  /^--(r|rad|radius|round|corner)(\b|[-_\d]|$)/.test(name) ? 'radius'
    : /^--(s|sp|space|spacing|gap|gutter)(\b|[-_\d]|$)/.test(name) ? 'gap'
    : /^--(fs|font-size|text|size|type)(\b|[-_\d]|$)/.test(name) ? 'size' : null;

/** What the tokens file allows: its colours (light and dark) and the sizes, radii and gaps its named variables hold. */
export function tokensOf(css) {
  const allowed = { colour: new Map(), size: new Map(), radius: new Map(), gap: new Map() };
  for (const d of declarations(css)) {
    if (!d.prop.startsWith('--')) continue;
    for (const c of d.value.match(COLOUR) ?? []) if (!allowed.colour.has(normColour(c))) allowed.colour.set(normColour(c), d.prop);
    const k = tokenKind(d.prop);
    if (k) for (const n of lengths(d.value)) if (!allowed[k].has(n)) allowed[k].set(n, d.prop);
  }
  return allowed;
}

const num = (cell) => { const m = cell.match(/(\d*\.?\d+)\s*(px|rem)?/); return m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : 0; };

/** The sizes docs/STYLE.md names: the Size column of the Type table, and the bold or listed numbers on its Radius and Spacing lines. */
export function styleNumbers(md) {
  const out = { size: [], radius: [], gap: [] };
  const type = md.split(/^## /m).find((s) => /^Type\b/i.test(s));
  if (type) {
    const rows = type.split('\n').filter((l) => l.trim().startsWith('|'));
    const col = rows[0]?.split('|').map((c) => c.trim().toLowerCase()).indexOf('size') ?? -1;
    if (col > 0) for (const r of rows.slice(2)) { const n = num(r.split('|')[col] ?? ''); if (n > 0) out.size.push(n); }
  }
  for (const l of md.split('\n')) {
    const nums = (s) => [...s.replace(/\([^)]*\b(?:buttons?|cards?|chips?|inputs?)\b[^)]*\)/gi, ' ').matchAll(/(?<![\w.])(\d*\.?\d+)\s*(px|rem)?(?=\s*(?:[,.;)*]|and\b|or\b|$))/g)]
      .map((m) => Number(m[1]) * (m[2] === 'rem' ? 16 : 1)).filter((n) => n > 0 && n < 1000);
    if (/^\s*-?\s*\**radi(us|i)\b/i.test(l)) out.radius.push(...nums(l));
    if (/^\s*-?\s*\**spacing\b/i.test(l)) out.gap.push(...nums(l));
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])].sort((a, b) => a - b);
  return out;
}

const isOn = (n, list) => list.some((x) => Math.abs(x - n) < 0.01);

/**
 * The count: for each kind, the uses that are a token (var()), on the style's scale, or off it; each off value with its places;
 * and per file how many values are off. `files`: [{ path, css }]; `tokensPath`: whose custom properties are the tokens.
 */
export function countLook(files, { tokens, style, tokensPath }) {
  const kinds = Object.fromEntries(KINDS.map((k) => [k, { token: 0, scale: 0, off: 0, values: new Map() }]));
  const perFile = new Map();
  const off = (file, kind, value, line, sameAs) => {
    const k = kinds[kind];
    k.off++;
    const v = k.values.get(value) ?? { value, uses: 0, files: new Set(), sameAs };
    v.uses++; v.files.add(file); k.values.set(value, v);
    const f = perFile.get(file) ?? { file, total: 0, colour: 0, size: 0, radius: 0, gap: 0, first: line };
    f.total++; f[kind]++; perFile.set(file, f);
  };
  for (const { path, css } of files) {
    for (const d of declarations(css)) {
      if (d.prop.startsWith('--') && path === tokensPath) continue; // the tokens themselves
      const plain = d.value.replace(/url\([^)]*\)/gi, ' ').replace(/\b(?:rgba?|hsla?)\([^)]*var\(--[^)]*\)[^)]*\)/gi, 'var(--x)');
      const colours = (plain.replace(/var\([^)]*\)/g, ' ').match(COLOUR) ?? []);
      for (const c of colours) off(path, 'colour', normColour(c), d.line, tokens.colour.get(normColour(c)) ?? null);
      if (/var\(--/.test(plain) && !colours.length && /color|background|border|fill|stroke|shadow|outline/.test(d.prop)) kinds.colour.token++;
      const kind = kindOf(d.prop);
      if (!kind) continue;
      if (/var\(--/.test(d.value)) kinds[kind].token++;
      let ls = lengths(d.value);
      if (d.prop === 'font') ls = ls.slice(0, 1); // the size, not the line height after the slash
      for (const n of ls) {
        if (n === 0) continue;
        const allowed = [...tokens[kind].keys(), ...(style[kind] ?? [])];
        if (kind === 'radius' && n >= 999) { kinds[kind].scale++; continue; } // a pill
        if (isOn(n, allowed)) kinds[kind].scale++;
        else off(path, kind, String(n), d.line, null);
      }
    }
  }
  return { kinds, files: [...perFile.values()].sort((a, b) => b.total - a.total || a.file.localeCompare(b.file)) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The count as plain lines: what the style says against what the code does, then the worst files. */
export function lookLines(result, { tokens, style, scanned, folder, top = 10 }) {
  const out = [`look: the style against what the code really uses (${plural(scanned, 'stylesheet')} in ${folder}/; nothing was changed)`];
  for (const kind of KINDS) {
    const k = result.kinds[kind];
    const offValues = [...k.values.values()].sort((a, b) => b.uses - a.uses);
    if (kind === 'colour') {
      const same = offValues.filter((v) => v.sameAs);
      out.push(`  ${NAMES.colour}: the tokens file has ${tokens.colour.size}; ` + (k.off ? `the code writes ${plural(offValues.length, 'other colour')} out ${plural(k.off, 'time')}` : 'the code uses only those') +
        (same.length ? ` (${same.length} of them are a token's value written out: use the token)` : '') + '.');
    } else {
      const allowed = [...new Set([...tokens[kind].keys(), ...(style[kind] ?? [])])].sort((a, b) => a - b);
      const used = new Set([...offValues.map((v) => Number(v.value))]);
      out.push(`  ${NAMES[kind]}: the style says ${allowed.length ? `${allowed.length} (${allowed.join(', ')})` : 'none'}; ` +
        (offValues.length ? `the code also uses ${plural(used.size, 'other')}, ${plural(k.off, 'time')}` : 'the code keeps to them') + '.');
    }
    if (offValues.length) out.push(`    most used outside the style: ${offValues.slice(0, 6).map((v) => `${v.value}${kind === 'colour' ? '' : ' px'} (${v.uses}${v.sameAs ? `, = ${v.sameAs}` : ''})`).join(', ')}`);
  }
  if (result.files.length) {
    out.push(`The files with the most values outside the style, worst first (${result.files.length} in all):`);
    for (const f of result.files.slice(0, top)) out.push(`  ${f.file}: ${f.total} (${KINDS.filter((k) => f[k]).map((k) => plural(f[k], k === 'colour' ? 'colour' : k === 'size' ? 'size' : k === 'radius' ? 'radius' : 'gap', k === 'radius' ? 'radii' : undefined)).join(', ')})`);
  } else out.push('Every stylesheet keeps to the style.');
  return out.join('\n');
}

/**
 * The lines a diff adds, by file: [{ file, line, text }]. `diff` is `git diff -U0` output; only stylesheets and pages count.
 */
export function addedLines(diff) {
  const out = [];
  let file = null, line = 0;
  for (const l of diff.split('\n')) {
    if (l.startsWith('+++ ')) { file = l.slice(4).replace(/^b\//, ''); continue; }
    const h = l.match(/^@@ -\S+ \+(\d+)/);
    if (h) { line = Number(h[1]); continue; }
    if (!file || !/\.(css|html?)$/i.test(file)) continue;
    if (l.startsWith('+')) { out.push({ file, line, text: l.slice(1) }); line++; }
  }
  return out;
}

/**
 * The values outside the style that a change adds: [{ file, line, kind, value, sameAs }]. `files`: [{ file, text, added }], each
 * file's whole new text and the set of line numbers the change added. A declaration counts when it touches an added line; it is
 * read in its whole file, so a comment, a script or a page's text is never taken for style, and a value on its own line still counts.
 */
export function driftOf(files, { tokens, style, tokensPath }) {
  const out = [];
  for (const { file, text, added } of files) {
    const css = /\.html?$/i.test(file) ? cssOfHtml(text) : text;
    for (const d of declarations(css)) {
      let touched = false;
      for (let l = d.line; l <= d.end && !touched; l++) touched = added.has(l);
      if (!touched) continue;
      const r = countLook([{ path: file, css: `x{${d.prop}:${d.value};}` }], { tokens, style, tokensPath });
      for (const kind of KINDS) for (const v of r.kinds[kind].values.values()) out.push({ file, line: d.line, kind, value: v.value, sameAs: v.sameAs });
    }
  }
  return out;
}

const NAME = { colour: 'colour', size: 'font size', radius: 'corner radius', gap: 'gap' };
/** The drift as plain lines. */
export function driftLines(found) {
  if (!found.length) return 'style drift: the change keeps to the style';
  return [`style drift: the change adds ${plural(found.length, 'value')} outside the style (tokens file and docs/STYLE.md):`,
    ...found.map((f) => `  ${f.file}:${f.line}  ${NAME[f.kind]} ${f.value}${f.kind === 'colour' ? '' : ' px'}${f.sameAs ? `: that is ${f.sameAs}, use var(${f.sameAs})` : ': use a token, or add it to the style first'}`)].join('\n');
}

const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

/** A path as the project names it: relative to the project, with forward slashes ("./src/x/" and "src\\x" are "src/x"). */
export const projectPath = (p) => relative('.', resolve(p)).replace(/\\/g, '/');

function walk(dir, skip, out = []) {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (SKIP.has(e.name) || skip.has(projectPath(p)) || e.isSymbolicLink()) continue; // a link is never followed: no loops, no dead ends
    if (e.isDirectory()) walk(p, skip, out);
    else if (e.isFile() && /\.(css|html?)$/i.test(e.name)) out.push(p);
  }
  return out;
}

/** Ignore the starter instructions and placeholder bullets. A token table outside Look is not a design decision. */
export function hasLook(markdown) {
  const section = markdown.replace(/<!--[\s\S]*?-->/g, '').split(/^##[ \t]+Look[ \t]*\r?$/im)[1]?.split(/^#{1,2}\s/m)[0] ?? '';
  return section.split(/\r?\n/).some((raw) => {
    const line = raw.trim();
    if (/^(What the screens are like,|\(`\/ui`,|#|[-*] \*\*Reference pictures)/i.test(line)) return false;
    const value = line.replace(/^[-*]\s+\*\*.*?\*\*\s*/, '').trim();
    return !/<[^>]*>|^(?:todo|tbd|placeholder|n\/a)\b/i.test(value) && /\p{L}/u.test(value);
  });
}

async function plan(effort) {
  if (!['small', 'medium', 'large'].includes(effort)) throw new Error('use --plan small|medium|large');
  const { readConfig } = await import('../tools/lib/config.mjs');
  const { audienceOf } = await import('../tools/lib/audience.mjs');
  const { FILE, needs, readLevels } = await import('../tools/lib/levels.mjs');
  const config = readConfig('.');
  const levels = readLevels(existsSync(FILE) ? readFileSync(FILE, 'utf8') : null, (config.checks ?? []).map(c => c.name));
  if (levels.problems.length) throw new Error(levels.problems.join('\n'));
  const ready = existsSync('docs/STYLE.md') && hasLook(readFileSync('docs/STYLE.md', 'utf8'));
  const first = audienceOf(config) === 'me' ? 'draft' : 'look';
  console.log('Look: ' + (ready ? 'recorded' : effort === 'small' ? 'defer' : 'choose once, recommend ' + first));
  console.log('Card: ' + (needs(levels.process.uiBoard, effort) ? 'mockups' : 'draft'));
}

async function main() {
  const argv = process.argv.slice(2);
  const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  if (argv.includes('--plan')) return plan(value('--plan'));
  const drift = argv.includes('--drift');
  if (!argv.includes('--count') && !drift) { console.log('Usage: look --plan small|medium|large | --count [--in src] [--top 10] [--json] | --drift [--base <commit>]'); return; }
  let ui = {};
  try { ui = (await import('../tools/lib/config.mjs')).readConfig('.').ui ?? {}; } catch { /* no settings: the defaults below */ }
  const tokensPath = projectPath(ui.tokens ?? 'src/web/styles.css');
  if (drift) {
    if (!existsSync(tokensPath)) { console.log(`style drift: no tokens file (${tokensPath}) yet, so nothing to hold the change to`); return; }
    if (git('rev-parse', '--verify', '-q', 'HEAD') == null) { console.log('style drift: no commits yet, so nothing to compare the change with'); return; }
    const picked = value('--base') ?? ['origin/main', 'main', 'origin/HEAD', 'master'].map((b) => git('merge-base', 'HEAD', b)).find(Boolean);
    const base = picked ?? 'HEAD';
    if (!picked) console.log('style drift: no main branch to compare with, so only the changes not yet committed are read');
    const folder = (value('--in') ?? 'src').replace(/\\/g, '/').replace(/\/$/, '');
    const skip = projectPath(ui.variants ?? 'src/variants');
    // --relative: paths from this folder, as the settings name them; the rest keeps the user's git settings out of the output
    const diff = git('diff', '--relative', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', '-U0', '--no-renames', '--diff-filter=d', base, '--', folder);
    if (diff == null) { console.log(`style drift: git could not compare with ${base}; is that a commit?`); process.exitCode = 1; return; }
    const lines = new Map();
    for (const a of addedLines(diff)) { if (!lines.has(a.file)) lines.set(a.file, new Set()); lines.get(a.file).add(a.line); }
    for (const f of (git('ls-files', '--others', '--exclude-standard', '--', folder) ?? '').split('\n')) {
      if (/\.(css|html?)$/i.test(f)) lines.set(f, new Set(readFileSync(f, 'utf8').split('\n').map((_, i) => i + 1)));
    }
    const files = [...lines].filter(([f]) => !f.startsWith(`${skip}/`) && existsSync(f)).map(([file, added]) => ({ file, text: readFileSync(file, 'utf8'), added }));
    const style = existsSync('docs/STYLE.md') ? styleNumbers(readFileSync('docs/STYLE.md', 'utf8')) : { size: [], radius: [], gap: [] };
    const found = driftOf(files, { tokens: tokensOf(readFileSync(tokensPath, 'utf8')), style, tokensPath });
    console.log(driftLines(found));
    if (found.length) process.exitCode = 1;
    return;
  }
  if (!existsSync(tokensPath)) throw new Error(`the tokens file ${tokensPath} is not there (the ui.tokens setting says where it is).`);
  const folder = (value('--in') ?? 'src').replace(/\\/g, '/').replace(/\/$/, '');
  const skip = new Set([projectPath(ui.variants ?? 'src/variants')]);
  const files = walk(folder, skip).map((p) => {
    const path = projectPath(p);
    const text = readFileSync(p, 'utf8');
    return { path, css: /\.html?$/i.test(path) ? cssOfHtml(text) : text };
  });
  if (!files.some((f) => f.path === tokensPath)) files.push({ path: tokensPath, css: readFileSync(tokensPath, 'utf8') });
  const tokens = tokensOf(readFileSync(tokensPath, 'utf8'));
  const style = existsSync('docs/STYLE.md') ? styleNumbers(readFileSync('docs/STYLE.md', 'utf8')) : { size: [], radius: [], gap: [] };
  const result = countLook(files, { tokens, style, tokensPath });
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ kinds: Object.fromEntries(KINDS.map((k) => [k, { ...result.kinds[k], values: [...result.kinds[k].values.values()].map((v) => ({ ...v, files: [...v.files] })) }])), files: result.files }, null, 2));
    return;
  }
  console.log(lookLines(result, { tokens, style, scanned: files.length, folder, top: Number(value('--top')) || 10 }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(`look: ${e.message}`); process.exit(1); });
