// The code read aloud, for a change's steps in words (lib/changetext.mjs): a file's functions, each one's own comment as its
// title, and its statements as plain sentences by fixed rules ("When the trip is set: gives back no"), so nothing is made up.
// The reader is Babel's parser (@babel/parser) from the project's own packages; without it the page has no read-aloud.
// Pure past loadParser: text in, sentences out.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Files it reads: JavaScript and TypeScript, not type files. */
export const readable = (f) => /\.(m|c)?[jt]sx?$/.test(f) && !/\.d\.(m|c)?ts$/.test(f);

/** Babel's parser from the runtime or project's packages as parse(path, text) -> its tree, or null when unavailable. */
export async function loadParser(root) {
  let at = null;
  for (const base of [import.meta.url, join(root, 'package.json')]) {
    try { at = createRequire(base).resolve('@babel/parser'); break; } catch { /* try next */ }
  }
  if (!at) return null;
  try {
    const { parse } = await import(pathToFileURL(at).href);
    return (path, text) => parse(text, { sourceType: 'module', errorRecovery: true, plugins: ['typescript', 'decorators-legacy', ...(/x$|[.][mc]?js$/.test(path) ? ['jsx'] : [])] });
  } catch { return null; }
}

// a name in words: ownMaxLegKm -> own max leg km
export const split = (s) => String(s).replace(/^[_#]+/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
// a comment's first plain words, as a title: no card numbers, cut at the first sentence or bracket, short
const cut = (s) => { const t = String(s ?? '').replace(/\s*\((cards?) #[^)]*\)/g, '').split(/[:;.]\s| — | \(|, (?:so|as|which|or) /)[0].replace(/[.:;]$/, '').trim(); return t && t.length < 70 && (t.match(/"/g) ?? []).length % 2 === 0 && (t.match(/`/g) ?? []).length % 2 === 0 ? t[0].toLowerCase() + t.slice(1) : null; };
const docText = (c) => c.replace(/^\*+/, '').replace(/^\s*\*+ ?/gm, ' ').replace(/\s+/g, ' ').trim();
/** A doc comment's first plain words as a title (short, no card numbers), or null: for the readers of other languages. */
export const titleOf = (comment) => cut(docText(String(comment ?? '')));

// a function, a method or a function held in a name: what calls can reach by that name
const DEF = /(?:function\s*\*?\s*(\w+)\s*[<(]|(?:^|\n)[ \t]*(?:(?:export|default|private|public|protected|static|readonly|async|override|get|set)\s+)*(\w+)\s*(?:<[^>\n]*>)?\([^)\n]*\)\s*(?::[^{=\n;]+)?\{|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\(|function|\w+\s*=>)|(?:^|[{,\n])\s*(\w+)\s*:\s*(?:async\s*)?(?:\([^)\n]*\)\s*=>|function))/g;
const NOT_NAMES = new Set(['if', 'for', 'while', 'switch', 'return', 'catch', 'function', 'constructor', 'super', 'else', 'do', 'try']);

/** The project's own words, read from its files by pattern: each function's comment cut short (a call to it is said by it),
 * only for a name defined once in the project (two functions of one name could be either), and each named setting's value
 * ("own max leg km (25)"). texts: [[path, text]]. */
export function projectWords(texts, types = []) {
  const doc = new Map(), consts = new Map(), defs = new Map(), fields = new Map(), seen = new Map();
  for (const [, t] of texts) for (const m of t.matchAll(DEF)) { const name = m[1] || m[2] || m[3] || m[4]; if (name && !NOT_NAMES.has(name)) defs.set(name, (defs.get(name) ?? 0) + 1); }
  for (const [, t] of texts) {
    for (const m of t.matchAll(/(?:^|\n)\s*(?:export )?const ([A-Z][A-Z0-9_]+)(?:: [\w<>|' ]+)? = ([-\d._]+|'[^'\n]*'|true|false);/g)) consts.set(m[1], m[2].replace(/_/g, ''));
    for (const m of t.matchAll(/\/\*\*\s*((?:(?!\*\/)[\s\S])*?)\*\/\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*(\w+)|(?:(?:private|public|protected|static|readonly|async|override)\s+)*(\w+)\s*\(|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:\(|function|\w+\s*=>))/g)) {
      const name = m[2] || m[3] || m[4];
      if (!name || NOT_NAMES.has(name) || (defs.get(name) ?? 1) > 1) continue;
      const d = cut(docText(m[1]));
      if (d && !doc.has(name)) doc.set(name, d);
    }
    // a field's comment (an interface's, a type's or a class's), when it names a thing: "The route's points, in order." for
    // lines; a name commented two ways in the project is left out
  }
  // (a field's comment of another kind is another meaning of that name: '' marks it)
  for (const [, t] of [...texts, ...types]) for (const m of t.matchAll(/\/\*\*\s*((?:(?!\*\/)[^;{}])*?)\*\/\s*(?:(?:readonly|private|public|protected|static)\s+)*(\w+)\??\s*:\s*[\w[{('"]/g)) {
    const c = cut(docText(m[1]))?.split(',')[0].trim(), d = c && c.length <= 40 && /^(?:the|a|an|its|our|their|all|each|every) /.test(c) ? c : '';
    if (seen.has(m[2]) && seen.get(m[2]) !== d) fields.set(m[2], null); else if (!seen.has(m[2])) fields.set(m[2], d || null);
    seen.set(m[2], d);
  }
  // a field of that name declared elsewhere without the comment (another type's lines) could be either: left out
  // (any declaration of that name: a line of its own, or in a one-line type, with or without ; or a value after it)
  for (const [, t] of [...texts, ...types]) for (const m of t.matchAll(/(^|[\n{,;])([ \t]*)((?:(?:readonly|private|public|protected|static)\s+)*)(\w+)\??\s*:\s*[^\n,;=}]+/g)) {
    const at = m.index + m[1].length + m[2].length, before = t.slice(Math.max(0, at - 300), at);
    m[2] = m[4];
    if (fields.has(m[2]) && !/\/\*\*(?:(?!\*\/)[^;{}])*\*\/\s*$/.test(before)) fields.set(m[2], null);
  }
  for (const [k, v] of fields) if (v == null) fields.delete(k);
  return { doc, consts, fields };
}

const OPS = { '>': 'more than', '>=': 'at least', '<': 'less than', '<=': 'at most', '===': 'is', '==': 'is', '!==': 'is not', '!=': 'is not', '+': 'plus', '-': 'minus', '*': 'times', '/': 'divided by', '&&': 'and', '||': 'or' };
const GENERIC = new Set(['length', 'value', 'size', 'id', 'text', 'version', 'kind', 'type', 'name']);
const FN = new Set(['ArrowFunctionExpression', 'FunctionExpression']);
const MEMBER = new Set(['MemberExpression', 'OptionalMemberExpression']);
const WRAP = new Set(['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression', 'TSTypeAssertion', 'ParenthesizedExpression', 'AwaitExpression', 'TSInstantiationExpression']);

/** A reader of one file's text: words(expression) and lines(statements), with the project's own words. */
function sayer(text, { doc = new Map(), consts = new Map(), fields = new Map() } = {}) {
  const src = (n) => text.slice(n.start, n.end);
  // a loop's or a list step's own short name said as what it stands for ("c" in cards: the card)
  const alias = new Map();
  // one of a list: cards -> card, entries -> entry; a list said in more words than a name: one
  const one = (w) => (!w || /[:(),]/.test(w) || w.split(' ').length > 4 ? 'one' : w.replace(/^(?:the|a|an|all of) /, '').replace(/ies$/, 'y').replace(/(sses|shes|xes|zzes|[tnr]ches|(?:stat|b|bon|vir|camp|foc)uses)$/, (m) => m.slice(0, -2)).replace(/([^su])s$/, '$1'));
  // "no", "any", "each" before a thing: no article after them
  const noun = (w) => String(w).replace(/^(?:the|a|an) /, '');
  const bare = (e) => { while (e && WRAP.has(e.type)) e = e.type === 'AwaitExpression' ? e.argument : e.expression; return e; };
  const isLength = (e) => { const b = bare(e); return MEMBER.has(b?.type) && !b.computed && b.property.name === 'length'; };
  // a name that says a list (cards, the route's points): its length is a count; a text's (password) is not
  const isList = (o) => { const w = nameWords(bare(o)); return !!w && /s$/.test(w) && !/ss$|us$|is$/.test(w); };
  const nameWords = (e) => {
    if (e.type === 'Identifier') return alias.has(e.name) ? alias.get(e.name) : e.name === 'undefined' ? 'nothing' : consts.has(e.name) ? split(e.name) + ' (' + consts.get(e.name) + ')' : split(e.name);
    if (MEMBER.has(e.type) && !e.computed && e.property.type !== 'PrivateName') {
      const last = e.property.name;
      // how many: the number of the cards; a field the project comments as a thing: its words
      if (last === 'length' && isList(e.object)) return 'the number of ' + noun(nameWords(bare(e.object)));
      return GENERIC.has(last) ? (nameWords(bare(e.object)) ?? 'it') + ' ' + split(last) : fields.get(last) ?? split(last);
    }
    if (e.type === 'ThisExpression') return 'it';
    return null;
  };
  const words = (e0) => {
    const e = bare(e0);
    if (!e) return '';
    const n = nameWords(e);
    if (n != null) return n;
    switch (e.type) {
      case 'NumericLiteral': return src(e).replace(/_/g, '');
      case 'StringLiteral': return '"' + e.value + '"';
      case 'BooleanLiteral': return e.value ? 'yes' : 'no';
      case 'NullLiteral': return 'nothing';
      case 'TemplateLiteral': return e.expressions.length ? 'a text made of ' + e.expressions.map(words).join(', ') : '"' + e.quasis.map((q) => q.value.cooked).join('') + '"';
      case 'UnaryExpression': if (e.operator === '!' && isLength(e.argument) && isList(bare(e.argument).object)) return 'no ' + noun(nameWords(bare(bare(e.argument).object)));
        return e.operator === '!' ? 'no ' + noun(words(e.argument)) : e.operator === 'typeof' ? 'the type of ' + words(e.argument) : e.operator === 'void' ? words(e.argument) : e.operator + words(e.argument);
      case 'LogicalExpression': return e.operator === '??' ? words(e.left) : words(e.left) + ' ' + OPS[e.operator] + ' ' + words(e.right);
      case 'BinaryExpression': {
        // x.length === 0: "no x"; x.length < 3: "fewer than 3 x"
        if (isLength(e.left) && e.right.type === 'NumericLiteral' && isList(bare(e.left).object)) {
          const what = noun(nameWords(bare(bare(e.left).object))), n = e.right.value;
          if ((e.operator === '===' || e.operator === '==' || e.operator === '<=') && n === 0) return 'no ' + what;
          if (e.operator === '<') return n === 1 ? 'no ' + what : 'fewer than ' + n + ' ' + what;
          if (e.operator === '<=') return 'at most ' + n + ' ' + what;
          if (e.operator === '>=') return n === 1 ? 'any ' + what : 'at least ' + n + ' ' + what;
          if (e.operator === '>' && n > 0) return 'more than ' + n + ' ' + what;
        }
        // (x?.length ?? 0) > 0, x.length > 0: "any x"
        if (e.operator === '>' && e.right.type === 'NumericLiteral' && e.right.value === 0) {
          let l = bare(e.left);
          if (l.type === 'LogicalExpression' && l.operator === '??') l = bare(l.left);
          if (MEMBER.has(l.type) && !l.computed && l.property.name === 'length') return 'any ' + noun(words(l.object));
          return 'any ' + noun(words(l));
        }
        if (e.operator === 'instanceof') return words(e.left) + ' is a ' + split(src(e.right));
        return OPS[e.operator] ? words(e.left) + ' ' + OPS[e.operator] + ' ' + words(e.right) : src(e).length < 40 ? src(e) : '…';
      }
      case 'AssignmentExpression': return words(e.left) + (e.operator === '=' ? ' becomes ' : e.operator === '+=' ? ' grows by ' : e.operator === '-=' ? ' shrinks by ' : ' ' + e.operator + ' ') + words(e.right);
      case 'ConditionalExpression': return words(e.consequent) + ' when ' + words(e.test) + ', else ' + words(e.alternate);
      case 'CallExpression': case 'OptionalCallExpression': {
        const c = bare(e.callee), member = MEMBER.has(c.type) && !c.computed ? c : null;
        if (member && member.property.name === 'catch') return words(member.object) + ' (a failure is ignored)';
        // a list step with a short callback: the part of each card, the cards where it is done, any card where ...
        const cb = e.arguments[0], step = member?.property.name;
        if (cb && FN.has(cb.type) && cb.body.type !== 'BlockStatement' && cb.params.length === 1 && cb.params[0].type === 'Identifier' && ['map', 'flatMap', 'filter', 'find', 'some', 'every'].includes(step)) {
          const list = words(member.object), each = one(list), p = cb.params[0].name, had = alias.get(p);
          alias.set(p, each === 'one' ? 'it' : 'the ' + each);
          const body = words(cb.body);
          if (had === undefined) alias.delete(p); else alias.set(p, had);
          if (step === 'map' || step === 'flatMap') return 'the ' + noun(body) + ' of each ' + each;
          if (step === 'filter') return 'the ' + noun(list) + ' where ' + body;
          if (step === 'find') return 'the first ' + each + ' where ' + body;
          if (step === 'some') return 'any ' + each + ' where ' + body;
          return body + ' for every ' + each;
        }
        const callee = member ? member.property.name : c.type === 'Identifier' ? c.name : null;
        if (callee && doc.has(callee)) return doc.get(callee);
        const verb = member ? split(callee) : nameWords(c) ?? (src(c).length < 30 ? src(c) : 'a step');
        const who = member && bare(member.object).type !== 'ThisExpression' ? nameWords(bare(member.object)) : null;
        const args = e.arguments.filter((a) => !FN.has(a.type)).map(words).filter((x) => x && x.length < 40);
        return (who && who !== 'it' ? 'the ' + noun(who) + ': ' : '') + verb + (args.length ? ' (' + args.join(', ') + ')' : '');
      }
      case 'NewExpression': return src(e.callee) === 'Set' && e.arguments[0] ? words(e.arguments[0]) + ', each once' : 'a new ' + split(src(e.callee));
      case 'SpreadElement': return words(e.argument);
      case 'ObjectExpression': return '{ ' + e.properties.map((p) => (p.type === 'SpreadElement' ? 'all of ' + words(p.argument) : p.type === 'ObjectProperty' && !p.computed ? split(p.key.name ?? p.key.value) + (p.shorthand ? '' : ': ' + words(p.value)) : '…')).join(', ') + ' }';
      case 'ArrayExpression': if (e.elements.length === 1 && e.elements[0]?.type === 'SpreadElement') return words(e.elements[0].argument);
        return e.elements.length ? 'a list of ' + e.elements.map((x) => (x ? words(x) : '')).join(', ') : 'an empty list';
      case 'ArrowFunctionExpression': case 'FunctionExpression': return 'a step to run later';
      case 'MemberExpression': case 'OptionalMemberExpression': return words(e.object) + ' number ' + words(e.property);
      default: return src(e).length < 40 ? src(e) : '…';
    }
  };
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  // statements: one line each, indented under the condition or loop they sit in
  const lines = (stmts, depth = 0, out = []) => {
    // a new function: the short names of the last one mean nothing here; a block's own short names end with it
    if (depth === 0 && !out.length) alias.clear();
    const saved = depth > 0 ? new Map(alias) : null;
    const put = (t) => out.push({ d: depth, t });
    for (const s of stmts) {
      const blockOf = (b) => (b.type === 'BlockStatement' ? b.body : [b]);
      switch (s.type) {
        case 'IfStatement': {
          const th = blockOf(s.consequent), r = th.length === 1 && th[0].type === 'ReturnStatement' ? th[0] : null;
          const jump = th.length === 1 && (th[0].type === 'ContinueStatement' || th[0].type === 'BreakStatement') ? th[0].type : null;
          if (r) put('When ' + words(s.test) + ': ' + (r.argument ? 'gives back ' + words(r.argument) : 'stops here'));
          else if (jump) put('When ' + words(s.test) + ': ' + (jump === 'ContinueStatement' ? 'skips it' : 'stops going over them'));
          else { put('When ' + words(s.test) + ':'); lines(th, depth + 1, out); }
          if (s.alternate) { put('Otherwise:'); lines(blockOf(s.alternate), depth + 1, out); }
          break;
        }
        case 'ReturnStatement': put(s.argument ? 'Gives back ' + words(s.argument) : 'Stops here'); break;
        case 'ThrowStatement': { const a = bare(s.argument), msg = a?.type === 'NewExpression' && a.arguments[0] ? words(a.arguments[0]) : ''; put('Stops with an error' + (msg ? ': ' + msg : '')); break; }
        case 'VariableDeclaration': for (const d of s.declarations) {
          if (!d.init) continue;
          const w = words(d.init), init = bare(d.init);
          // (a let may change, a plain value says nothing of what it is for: those keep their names)
          const short = s.kind === 'const' && d.id.type === 'Identifier' && d.id.name.length <= 2 && /^(?:Optional)?(?:Call|Member)Expression$|^NewExpression$/.test(init?.type ?? '');
          // a short name (const d = ...) is said as what it holds: "the great-circle distance", else "that value"
          if (short) { const plain = !/[:(),{}"]/.test(w) && w.split(' ').length <= 6; alias.set(d.id.name, plain ? 'the ' + noun(w) : 'that value'); put(plain ? 'Works out the ' + noun(w) : 'Works out a value: ' + w); continue; }
          const nm = d.id.type === 'Identifier' ? split(d.id.name) : 'its parts';
          if (w !== nm) put('Works out ' + nm + ': ' + w);
        } break;
        case 'ExpressionStatement': {
          const e = s.expression, waits = e.type === 'AwaitExpression' || (e.type === 'UnaryExpression' && e.operator === 'void' && e.argument.type === 'AwaitExpression');
          const inner = bare(e.type === 'UnaryExpression' ? e.argument : e);
          if (inner.type === 'AssignmentExpression') { put(words(inner.left) === words(inner.right) ? 'Remembers the ' + words(inner.left) : 'Remembers: ' + words(inner)); break; }
          const w = words(inner);
          put(waits ? 'Waits for ' + w : cap(w));
          break;
        }
        case 'ForStatement': case 'ForOfStatement': case 'ForInStatement': case 'WhileStatement': case 'DoWhileStatement': {
          // for (const c of cards): "each card", and c inside it said as the card
          const v = !s.left ? null : s.left.type === 'VariableDeclaration' ? s.left.declarations[0]?.id : s.left, list = s.type === 'ForOfStatement' || s.type === 'ForInStatement' ? words(s.right) : null;
          const short = v?.type === 'Identifier' && v.name.length <= 2 && s.type === 'ForOfStatement', had = short ? alias.get(v.name) : undefined;
          const each = !list ? 'each one in turn' : short ? 'each ' + one(list) : 'each ' + split(src(s.left).replace(/^(const|let|var) /, '')) + (one(list) === split(v?.name ?? '') ? '' : ' in ' + list);
          if (short) alias.set(v.name, one(list) === 'one' ? 'it' : 'the ' + one(list));
          put('Goes over ' + each + ':');
          lines(blockOf(s.body), depth + 1, out);
          if (short) { if (had === undefined) alias.delete(v.name); else alias.set(v.name, had); }
          break;
        }
        case 'TryStatement': {
          lines(s.block.body, depth, out);
          const c = s.handler?.body.body ?? [];
          put(c.length ? 'If that fails:' : 'If that fails, it carries on (the failure is ignored)');
          const ep = s.handler?.param, epHad = ep?.type === 'Identifier' ? alias.get(ep.name) : undefined;
          if (ep?.type === 'Identifier') alias.set(ep.name, 'the failure');
          if (c.length) lines(c, depth + 1, out);
          if (ep?.type === 'Identifier') { if (epHad === undefined) alias.delete(ep.name); else alias.set(ep.name, epHad); }
          break;
        }
        case 'SwitchStatement': put('Depending on ' + words(s.discriminant) + ':'); for (const k of s.cases) { put((k.test ? 'When it is ' + words(k.test) : 'Anything else') + ':'); lines(k.consequent.filter((x) => x.type !== 'BreakStatement'), depth + 2, out); } break;
        case 'BlockStatement': lines(s.body, depth, out); break;
        case 'EmptyStatement': case 'BreakStatement': case 'ContinueStatement': break;
        case 'FunctionDeclaration': put('Has a step of its own: ' + (doc.get(s.id?.name) ?? split(s.id?.name ?? 'one'))); break;
        default: put(src(s).split('\n')[0].slice(0, 60));
      }
    }
    if (saved) { alias.clear(); for (const [k, v] of saved) alias.set(k, v); }
    return out;
  };
  return { words, lines, reset: () => alias.clear() };
}

/**
 * A file's functions, read aloud: [{ key ('ownTakes', 'Router.route', 'api.load'), name, title (its own comment cut short,
 * else its name in words), body (its code less comments and spacing, to tell a changed or moved one), steps: [{ d, t }] }].
 * parse: from loadParser; words: from projectWords. A file it cannot read gives [].
 */
export function readFunctions(parse, path, text, words = {}) {
  let ast;
  // null: the reader could not read it (half-written code, a syntax it does not know), never "no functions"
  try { ast = parse(path, text); } catch { return null; }
  const say = sayer(text, words), out = [];
  const comments = ast.comments ?? [];
  const norm = (n) => { let t = '', at = n.start; for (const c of comments) if (c.start >= n.start && c.end <= n.end) { t += text.slice(at, c.start); at = c.end; } return (t + text.slice(at, n.end)).replace(/\s+/g, ' ').trim(); };
  const docOf = (...ns) => { for (const n of ns) { const c = (n?.leadingComments ?? []).filter((x) => x.type === 'CommentBlock' && x.value.startsWith('*')).at(-1); if (c) return docText(c.value); } return ''; };
  const add = (key, fn, ...holders) => {
    if (!fn?.body) return;
    const d = docOf(...holders, fn);
    say.reset();
    const steps = fn.body.type === 'BlockStatement' ? say.lines(fn.body.body) : [{ d: 0, t: 'Gives back ' + say.words(fn.body) }];
    const name = key.split('.').pop().replace(/ \((get|set)\)$/, '');
    // its name with its code: an arrow or a method leaves the name out of its own text
    out.push({ key, name, title: cut(d) ?? split(name), body: name + ' ' + norm(fn), steps });
  };
  for (const top of ast.program.body) {
    const s = top.type === 'ExportNamedDeclaration' || top.type === 'ExportDefaultDeclaration' ? top.declaration ?? top : top;
    if (s.type === 'FunctionDeclaration') add(s.id?.name ?? 'default', s, top);
    else if (s.type === 'VariableDeclaration') for (const d of s.declarations) {
      if (d.id.type !== 'Identifier' || !d.init) continue;
      const init = d.init.type === 'TSAsExpression' || d.init.type === 'TSSatisfiesExpression' ? d.init.expression : d.init;
      if (FN.has(init.type)) add(d.id.name, init, top, s);
      else if (init.type === 'ObjectExpression') for (const p of init.properties) {
        if (p.computed || !p.key?.name) continue;
        if (p.type === 'ObjectMethod') add(d.id.name + '.' + p.key.name, p, p);
        else if (p.type === 'ObjectProperty' && FN.has(p.value.type)) add(d.id.name + '.' + p.key.name, p.value, p);
      }
    } else if (s.type === 'ClassDeclaration') for (const m of s.body.body) {
      const nm = m.key?.name ?? m.key?.id?.name;
      if (!nm) continue;
      // a getter and a setter share a name: each keeps its own key
      if (m.type === 'ClassMethod' || m.type === 'ClassPrivateMethod') add((s.id?.name ?? 'default') + '.' + nm + (m.kind === 'get' || m.kind === 'set' ? ' (' + m.kind + ')' : ''), m, m);
      else if ((m.type === 'ClassProperty' || m.type === 'ClassPrivateProperty') && m.value && FN.has(m.value.type)) add((s.id?.name ?? 'default') + '.' + nm, m.value, m);
    }
  }
  return out;
}

// the lines of b matched to those of a, in order (the longest run both share): [[i, j]]
function common(a, b) {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  for (let i = 0, j = 0; i < n && j < m;) { if (a[i] === b[j]) { out.push([i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return out;
}

/** A function's steps now against before: each step as before ('same'), 'changed' (with the line it replaced) or 'new',
 * and the lines it no longer has. was: the old steps, or null for a new function. */
export function compareSteps(was, now) {
  if (!was) return { steps: now.map((s) => ({ ...s, st: 'new' })), gone: [] };
  const pairs = common(was.map((s) => s.t), now.map((s) => s.t));
  const steps = now.map((s) => ({ ...s, st: 'new' })), usedOld = new Set(pairs.map(([i]) => i));
  for (const [, j] of pairs) steps[j].st = 'same';
  // a new line between two kept ones, where an old line also went: that old line changed into it; one that works out the
  // same thing ("Works out key: ...") first, then in order
  const head = (t) => t.split(':')[0];
  const bounds = [...pairs, [was.length, now.length]];
  let pi = 0, pj = 0;
  for (const [i, j] of bounds) {
    const olds = []; for (let x = pi; x < i; x++) if (!usedOld.has(x)) olds.push(x);
    const news = []; for (let y = pj; y < j; y++) if (steps[y].st === 'new') news.push(y);
    const pair = (y, o) => { steps[y].st = 'changed'; steps[y].was = was[o].t; usedOld.add(o); olds.splice(olds.indexOf(o), 1); };
    for (const y of news) { const o = olds.find((x) => head(was[x].t) === head(steps[y].t)); if (o !== undefined) pair(y, o); }
    for (const y of news) if (steps[y].st === 'new' && olds.length && !olds.some((x) => news.some((z) => z !== y && steps[z].st === 'new' && head(was[x].t) === head(steps[z].t)))) pair(y, olds[0]);
    pi = i + 1; pj = j + 1;
  }
  return { steps, gone: was.filter((_, i) => !usedOld.has(i)).map((s) => s.t) };
}
