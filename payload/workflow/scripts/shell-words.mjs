// Reads a shell command the way a shell would: its separate commands, their words, and what runs inside another one.

/** A line that goes on under itself, as one line. */
export const joined = (command) => String(command ?? '').replace(/(?:\\|\s`)\r?\n/g, ' ');

/** What runs inside another command: (...), and $(...) or `...` also between double quotes. A bracket in a message runs nothing. */
export function insides(command) {
  const out = [], s = String(command ?? '');
  let quote = '', tick = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote === "'") { if (ch === "'") quote = ''; continue; }
    if (ch === '\\') { i++; continue; }
    if (ch === '"') quote = quote ? '' : '"';
    else if (ch === "'" && !quote) quote = "'";
    else if (ch === '`') { tick = !tick; if (tick) out.push(s.slice(i + 1)); }
    else if (ch === '(' && (!quote || s[i - 1] === '$')) out.push(s.slice(i + 1));
  }
  return out;
}

/** Splits a shell command into segments on ;, &, | and newlines outside single/double quotes. */
export function shellSegments(command) {
  const out = [];
  let cur = '', quote = '';
  const s = String(command ?? '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i];
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; cur += ch; continue; }
    if (/[;&|\n]/.test(ch)) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** What stands in the blocks of a segment: `if ($?) { git push }` is how Windows PowerShell writes &&, and `then git push` is Bash's. A bracket in a message is none. */
export const blocksOf = (seg) => [...seg.matchAll(/\{\s*|^(?:then|do|else)\s+/g)]
  .filter((m) => !/["']/.test(seg.slice(0, m.index).replace(/"[^"]*"|'[^']*'/g, ''))).map((m) => seg.slice(m.index + m[0].length));

export const ENV_PRE = /^(?:[\w.]+=[^\s]+\s+)*/;

/** Splits a shell segment into unquoted tokens (preserving quoted strings as single tokens). */
export function shellTokens(seg) {
  const out = [];
  let cur = '', quote = '', inTok = false;
  for (let i = 0; i < seg.length; i++) {
    const ch = seg[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && ['"', '\\', '$', '`'].includes(seg[i + 1])) { cur += seg[++i]; continue; }
      if (ch === quote) { quote = ''; continue; }
      cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; inTok = true; continue; }
    if (/\s/.test(ch)) { if (inTok) { out.push(cur); cur = ''; inTok = false; } continue; }
    cur += ch;
    inTok = true;
  }
  if (inTok) out.push(cur);
  return out;
}

// what can stand before a command and still runs it in this same shell, or in one of its own
const BEFORE = /^(?:sudo|command|builtin|env|nohup|time|xargs|!)$/i;
const MOVES = /^(?:cd|chdir|(?:Set|Push|Pop)-Location|sl|pushd|popd)$/i;
/**
 * Follows where a shell stands, one segment after the other: `to(at, folder)` says where a cd ends. What a (...) does to it is over
 * at its end, `cd -` goes back, and popd to where the pushd was. `step(segment, look)` moves, or calls `look` for a segment that doesn't.
 */
export function standing(start, to) {
  let at = start, before = start;
  const pushed = [], outer = [];
  const go = (next) => { before = at; at = next; };
  return {
    get at() { return at; },
    step(segment, look) {
      let bare = segment.replace(/\\.|"(?:\\.|[^"\\])*"|'[^']*'/g, ''), was;
      do { was = bare; bare = bare.replace(/\$?\([^()]*\)/g, (m) => (m[0] === '$' ? '' : m.replace('(', '\x01').replace(')', '\x02'))); } while (bare !== was);
      const signs = bare.replace(/[^()\x01\x02]/g, '');
      for (const s of signs) if (s === '(' || s === '\x01') outer.push([at, before]);
      const seg = segment.replace(/^[({\s]+/, '').replace(ENV_PRE, '');
      const words = shellTokens(seg.replace(/^\\(?=\w)/, ''));
      while (words.length > 1 && BEFORE.test(words[0])) words.shift();
      const [verb = '', ...rest] = words.map((w) => w.replace(/^-(?:Literal)?Path:/i, ''));
      if (MOVES.test(verb.replace(/[)}]+$/, ''))) {
        const name = verb.replace(/[)}]+$/, ''), folder = rest.map((t) => t.replace(t.includes('{') ? /\)+$/ : /[)}]+$/, '')).find((t) => t && (t === '-' || !t.startsWith('-')) && !/^\/d$/i.test(t));
        if (/^pop/i.test(name)) { if (pushed.length) go(pushed.pop()); }
        else {
          if (/^push/i.test(name)) pushed.push(at);
          if (folder === '-') go(before); else if (folder || !rest.length) go(to(at, folder ?? '~'));
        }
      } else look(seg);
      for (const s of signs) if ((s === ')' || s === '\x02') && outer.length) [at, before] = outer.pop();
    },
  };
}

/**
 * "cd there first", to put before a command that ran in another folder. A folder like C:\ would end the quotes with an escaped one, and
 * then the command behind it is read as part of the name. A name that can't be written safely throws, so the step is refused.
 */
export function cdTo(folder) {
  const to = process.platform === 'win32' ? folder.replaceAll('\\', '/') : folder;
  if (!/["`$\\\n\r]/.test(to)) return `cd "${to}" && `;
  // between single quotes a shell reads every other sign as it is; a \ is still taken for a / by who reads the folder later
  if (/['\\\n\r]/.test(to)) throw Error(`Stop point: this step runs in a folder whose name can't be checked: ${folder}`);
  return `cd '${to}' && `;
}
