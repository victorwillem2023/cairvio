// Reads a shell command the way a shell would: its separate commands, their words, and what runs inside another one.

/** A line that goes on under itself, as one line. */
export const joined = (command) => String(command ?? '').replace(/(?:\\|\s`)\r?\n/g, ' ');

/**
 * The command without its comments: the apostrophe in `# it's tested` opens no text, or everything below it would be out of sight.
 * And a Windows folder with a \ at its end ("C:\app\") closes where PowerShell closes it.
 */
export function withoutComments(command) {
  const s = String(command ?? '').replace(/"((?:[A-Za-z]:|\.{1,2}|\$\w+)\\(?:[^"\n]*\\)?)"(?=[ \t]*(?:[;&|\n]|$))/g, (_m, folder) => `"${folder.slice(0, -1)}"`).replace(/ {200,}/g, ' ');
  if (!s.includes('#')) return s;
  let out = '', quote = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && quote !== "'" && i + 1 < s.length) { out += ch + s[++i]; continue; }
    if (quote) { if (ch === quote) quote = ''; } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#' && /^$|[\s;&|(]/.test(s[i - 1] ?? '')) { while (i + 1 < s.length && s[i + 1] !== '\n') i++; continue; }
    out += ch;
  }
  return out;
}

/**
 * The command as Bash reads a \ before a space, a quote or a bracket: `cd my\ app` goes to "my app", so such a word goes in quotes here.
 * In PowerShell the same \ ends a folder, so a stop point looks at both.
 */
export function escapesRead(command) {
  const s = String(command ?? '');
  if (!/\\[ \t'"()[\]&;#]/.test(s)) return s;
  // of the word it stands in: as it is, without its \, and with each sign after a \ in quotes of its own
  let out = '', raw = '', plain = '', apart = '', escaped = false, quoted = false;
  const wordEnds = () => {
    const name = /^\w+=/.exec(plain)?.[0] ?? '';
    out += !escaped ? raw : quoted ? apart : `${name}"${plain.slice(name.length)}"`;
    raw = plain = apart = ''; escaped = quoted = false;
  };
  const add = (as, bare = as, own = as) => { raw += as; plain += bare; apart += own; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], next = s[i + 1] ?? '';
    if (ch === '"' || ch === "'") {
      let end = i + 1;
      while (end < s.length && s[end] !== ch) end += ch === '"' && s[end] === '\\' ? 2 : 1;
      add(s.slice(i, end + 1)); quoted = true; i = end;
    } else if (ch === '\\' && next && ' \t\'"()[]&;#'.includes(next)) {
      add(ch + next, next, next === "'" ? `"'"` : `'${next}'`); escaped = true; quoted ||= next === '"'; i++;
    } else if (ch === '\\' && next) { add(ch + next); i++; } else if (/[\s;&|()<>]/.test(ch)) { wordEnds(); out += ch; } else { if (ch === '`' || ch === '$') quoted = true; add(ch); }
  }
  wordEnds();
  return out;
}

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
    // >| writes over a file, it hands nothing on
    if (/[;&|\n]/.test(ch) && !(ch === '|' && s[i - 1] === '>')) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** What stands in the blocks of a segment: `if ($?) { git push }` is how Windows PowerShell writes &&, and `then git push` is Bash's. A bracket in a message is none. */
export function blocksOf(seg) {
  const starts = [...seg.matchAll(/\{\s*|^(?:then|do|else)\s+/g)];
  if (!starts.length) return [];
  // where a text in quotes stands; from a quote that never closes on, nothing is a block
  const quoted = [...seg.matchAll(/"[^"]*"|'[^']*'|["'][^]*$/g)].map((m) => [m.index, m.index + m[0].length]);
  // a file written on one line has thousands of brackets: then the start of each is enough
  const most = starts.length > 50 ? 1000 : Infinity;
  let q = 0;
  return starts.filter((m) => {
    while (q < quoted.length && quoted[q][1] <= m.index) q++;
    return !(q < quoted.length && quoted[q][0] < m.index);
  }).map((m) => seg.slice(m.index + m[0].length, m.index + m[0].length + most));
}

/** The words of a segment from the command itself on: without what stands before it (sudo, env A=1, timeout 5, xargs -I {}). */
export function bareWords(words) {
  const w = [...words];
  while (w.length > 1 && /^(?:sudo|command|builtin|env|nohup|time|timeout|xargs|!)$/i.test(w[0])) {
    const first = w.shift().toLowerCase();
    while (w.length > 1 && (/^-/.test(w[0]) || (first === 'env' && /^\w+=/.test(w[0])))) {
      if (/^-[unIPLksg]$/.test(w.shift()) && first !== 'env' && w.length > 1) w.shift();
    }
    if (first === 'timeout' && w.length > 1) w.shift();
  }
  return w;
}

/** The command another shell gets as text (bash -c "...", eval "...", cmd /c ..., powershell -Command ...), or ''. */
export function givenText(words) {
  const w = bareWords(words);
  if (/^(?:eval|iex|invoke-expression)$/i.test(w[0] ?? '')) return w.slice(1).join(' ');
  if (!/(?:^|[\\/])(?:(?:ba|z|da|k)?sh|cmd|pwsh|powershell)(?:\.exe)?$/i.test(w[0] ?? '')) return '';
  const at = w.findIndex((t, i) => i > 0 && /^(?:-\w*c|-Command|\/[ck])$/i.test(t));
  if (at > 0) return w.slice(at + 1).join(' ');
  // Windows PowerShell runs a text without -Command too
  if (!/(?:pwsh|powershell)(?:\.exe)?$/i.test(w[0]) || w.some((t) => /^-(?:f|file|e|ec|enc\w*)$/i.test(t))) return '';
  return w.slice(1).filter((t, i, all) => !t.startsWith('-') && !/^-(?:ex\w*|ep|version|w\w*|inputformat|outputformat)$/i.test(all[i - 1] ?? '')).join(' ');
}

/** `{a,b}` in a word as the words Bash makes of it. */
export const braced = (word) => {
  const m = /^([^{}]*)\{([^{}\s]*,[^{}\s]*)\}([^{}]*)$/.exec(word);
  return m ? m[2].split(',').map((one) => m[1] + one + m[3]) : [word];
};

/** The command without the text a file gets from `cat > file <<'END'`: it runs nothing there. All of it stays when the command does more than a few harmless things. */
const HARMLESS = /^(?:cat|tee|echo|printf|ls|cd|pwd|mkdir|rm|touch|wc|head|tail|grep|true|test|git|cairvio)$/;
export function withoutHeredocs(command) {
  const s = String(command ?? '');
  const out = s.replace(/^([ \t]*(?:[^\n"'`|;]*&&[ \t]*)?(?:cat|tee)\b[^\n|;&"'`()]*<<-?[ \t]*(['"])(\w+)\2[^\n|;&"'`()]*)\n(?:[^]*?\n)??[ \t]*\3[ \t]*(?=\n|$)/gm, '$1');
  // whatever could run the file, or puts it where git runs it, keeps the text in sight
  const rest = shellSegments(out);
  return out !== s && !/[`]|\$\(|<\(|hooks/i.test(out) && rest.every((seg) => HARMLESS.test(shellTokens(seg.replace(ENV_PRE, ''))[0] ?? 'true')) ? out : s;
}

/** Settings before a command: A=1 B="two words" git push. */
export const ENV_PRE = /^(?:[\w.]+=(?:"[^"]*"|'[^']*'|[^\s"'])*\s+)*/;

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

// what can stand before a command in the same segment: a bracket, $( with or without a name for it, and the words of an if or a loop
const OPENS = /^(?:[({\s]+|(?:\w+=)?["']?\$\(|(?:if|then|elif|else|do|while|until|!)\s+)+/;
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
      const seg = segment.replace(OPENS, '').replace(ENV_PRE, '');
      const words = bareWords(shellTokens(seg.replace(/^\\(?=\w)/, '')));
      const [verb = '', ...rest] = words.map((w) => w.replace(/^-(?:Literal)?Path:/i, ''));
      if (MOVES.test(verb.replace(/[)}]+$/, ''))) {
        const name = verb.replace(/[)}]+$/, ''), folder = rest.map((t) => /\([^()]*\)$/.test(t) ? t : t.replace(t.includes('{') ? /\)+$/ : /[)}]+$/, '')).find((t) => t && (t === '-' || !t.startsWith('-')) && !/^\/d$/i.test(t));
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

/** Git Bash writes C:\\ as /c/. */
export const windowsDrive = (path) => (process.platform === 'win32' ? path.replace(/^\/([a-z])(?=\/|$)/i, '$1:/') : path);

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

/** The command with a new line after each backtick that starts a command: not one in single quotes, an escaped one, or one in a text between <<'END' and END. */
export function ticksOpened(command) {
  const s = String(command ?? '');
  if (!s.includes('`')) return s;
  const texts = [...s.matchAll(/<<-?[ \t]*(['"])(\w+)\1[^\n]*\n(?:[^]*?\n)??[ \t]*\2(?!\w)/g)].map((m) => [m.index, m.index + m[0].length]);
  let out = '', quote = '', open = false;
  for (let i = 0; i < s.length; i++) {
    const text = texts.find(([from]) => from === i);
    if (text) { out += s.slice(i, text[1]); i = text[1] - 1; continue; }
    const ch = s[i];
    out += ch;
    if (quote === "'") { if (ch === "'") quote = ''; continue; }
    // PowerShell's way to go on on the next line
    if (ch === '`' && !open && !quote && /\s/.test(s[i - 1] ?? '') && /^\r?\n/.test(s.slice(i + 1, i + 3))) continue;
    if (ch === '\\' && i + 1 < s.length) out += s[++i];
    else if (ch === '"') quote = quote ? '' : '"';
    else if (ch === "'" && !quote) quote = "'";
    else if (ch === '`' && (open = !open)) out += '\n';
  }
  return out;
}
