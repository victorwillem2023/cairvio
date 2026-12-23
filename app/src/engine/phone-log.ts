import { open, stat } from 'node:fs/promises';
import type { ServerLine } from '../shared/phone';

const HIDDEN = '•••';
const SECRET = new Set(['token', 'key', 'secret', 'password', 'passwd', 'pwd', 'pw', 'pass', 'passcode', 'passphrase', 'code', 'session', 'sid', 'auth', 'oauth', 'authorization',
  'authentication', 'signature', 'sig', 'cookie', 'credential', 'jwt', 'otp', 'pin', 'csrf', 'xsrf', 'bearer']);
/** Words without a seam between them: "accesstoken". */
const GLUED = /token|secret|password|passwd|apikey|accesskey|privatekey|sessionid|authorization|cookie|credential|signature/;
/** These codes say what went wrong, and open nothing. */
const HARMLESS = new Set(['status', 'error', 'err', 'exit', 'http', 'zip', 'postal', 'country', 'currency', 'language', 'lang']);

/** Whether a value under this name has to stay hidden: "accessToken", "x-api-key", "reset_code". */
export function secretName(name: string): boolean {
  const words = name.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/).filter(Boolean);
  return GLUED.test(words.join('')) || words.some((w, i) => (SECRET.has(w) || SECRET.has(w.replace(/s$/, ''))) && !(/^codes?$/.test(w) && HARMLESS.has(words[i - 1] ?? '')));
}
/** Nothing to hide: an empty value, or a plain "code" that names an error. Under any other name the same letters can be a password. */
const harmless = (name: string, value: string) => /^(?:|null|undefined|true|false|•••)$/.test(value)
  || (/^codes?$/i.test(name) && /^(?:[1-5]\d\d|E(?:NOENT|ACCES|PERM|EXIST|MFILE|NOTDIR|ISDIR|NOTEMPTY|PIPE|INVAL|NOSPC|BUSY|ADDRINUSE|CONN(?:REFUSED|RESET|ABORTED)|TIMEDOUT|HOSTUNREACH|NOTFOUND|AI_AGAIN)|ERR_[A-Z_]+)$/.test(value));
/** What is escaped wrongly stays as it is, and the rest is still read. */
const decodedOnce = (text: string) => text.replace(/\+/g, ' ').replace(/(?:%[\da-f]{2})+/gi, (run) => { try { return decodeURIComponent(run); } catch { return run; } });
/** An address in an address in an address: read until nothing is packed any more. `more` when there still is. */
function decoded(text: string): { text: string; more: boolean } {
  for (let i = 0; i < DEEPEST; i++) { const next = decodedOnce(text); if (next === text) return { text, more: false }; text = next; }
  return { text, more: decodedOnce(text) !== text };
}

/** A password can be a few words. It ends with the line, or where the next name begins. */
const WORDS = /pass|pwd|^pw$/i, IN_WORDS = /^(?:(?!(?:,\s?|[\s;&])\\{0,8}["'`]?[\w$.-]{1,60}["'`]?\s?(?:=>|[:=]))(?:[^\r\n"'}<>]|(?<=\w)'(?=\w)))*/;

/** Where the value that starts here ends. A value that was cut off runs to the end. */
function valueAt(text: string, from: number, name: string): [number, number] {
  const opens = /\\*["'`]/y;
  opens.lastIndex = from;
  const quote = opens.exec(text)?.[0];
  if (quote) {
    const start = from + quote.length;
    let at = text.indexOf(quote, start);
    while (at > start && text[at - 1] === '\\') at = text.indexOf(quote, at + 1);
    return [start, at < 0 ? text.length : at];
  }
  if (text[from] === '{' || text[from] === '[') {
    let depth = 0, quoted = false;
    for (let i = from; i < text.length; i++) {
      const c = text[i];
      if (c === '"' && text[i - 1] !== '\\') quoted = !quoted;
      else if (!quoted && (c === '{' || c === '[')) depth++;
      else if (!quoted && (c === '}' || c === ']') && --depth === 0) return [from, i + 1];
    }
    return [from, text.length];
  }
  // a header holds more words than one: "Authorization: Basic …", "Cookie: a=b; c=d"
  const rest = (WORDS.test(name) ? IN_WORDS : /authorization|cookie/i.test(name) ? /^[^\r\n"'}]*/ : /^[^\s,;&)}\]"'<>]*/).exec(text.slice(from))![0];
  return [from, from + rest.length];
}

/** Behind these words an address holds a key: "/magic/3f9a…". */
const OPENS = /(?:^|[-_])(?:magic|log-?in|sign-?in|sign-?up|verify|confirm|activate|invite|invitation|join|reset|recover|unlock)(?:[-_]|$)/i;
/** Whether the word behind "password" is the password itself: "password hunter2", and not "password required". */
const looksSecret = (word: string) => (/\d/.test(word) && word.length >= 4) || (word.length >= 6 && (/[a-z][A-Z]|[@#$%^&*!+=~]./.test(word))) || /^[a-z]{16,}$/i.test(word);
/** An address in a value in an address can go on without end. Nobody writes more than this. */
const DEEPEST = 4;

/** A name and what stands between it and its value. A name in quotes can hold a space. */
const PAIR = /(?:(?<=["'`])([\w$][\w$. -]{0,80}?)(?=\\*["'`])|(?<![\w$.-])([\w$][\w$.-]*))\\*["'`]?\s*(?:=>|[:=])\s*/g;
/** The same as a list of two: ["password", "…"]. */
const LISTED = /\[\s*\\*["'`]([\w$][\w$. -]{0,80})\\*["'`]\s*,\s*/g;
function hide(text: string, pair: RegExp): string {
  let out = '', done = 0;
  pair.lastIndex = 0;
  for (let m = pair.exec(text); m; m = pair.exec(text)) {
    const name = (m[1] ?? m[2])!;
    if (!secretName(name)) continue;
    const [from, to] = valueAt(text, pair.lastIndex, name);
    if (!harmless(name, text.slice(from, to))) { out += text.slice(done, from) + HIDDEN; done = to; }
    pair.lastIndex = Math.max(to, pair.lastIndex);
  }
  return out + text.slice(done);
}

/** The text without what could open something: tokens, passwords, cookies, codes. Hides too much rather than too little.
 * The page decides what comes in here, so no pattern may go over the same text again and again. */
export function mask(text: string, deep = 0): string {
  const plain = text
    .replace(/([?&#;])([^=&#?\s"'<>]{1,80})=([^&#\s"'<>]*)/g, (all, lead: string, name: string, value: string) => {
      const { text: inside, more } = decoded(value), called = decoded(name).text;
      return (secretName(called) && !harmless(called, value)) || more || (inside !== value && (deep >= DEEPEST || mask(inside, deep + 1) !== inside)) ? `${lead}${name}=${HIDDEN}` : all;
    })
    // up to the last "@": a password can have one in it
    .replace(/:\/\/([^/\s"']*)/g, (all, who: string) => { const at = who.lastIndexOf('@'); return who.slice(0, Math.max(at, 0)).includes(':') ? `://${HIDDEN}${who.slice(at)}` : all; })
    .replace(/\b(Bearer)(\s+|%20|\+)[\w.~+/=%-]{4,}/gi, `$1 ${HIDDEN}`)
    .replace(/\beyJ[\w-]{8,}(?:\.[\w-]*)*/g, HIDDEN)
    .replace(/\b(?:sk|pk|rk|whsec|gh[opsur]|github_pat|glpat|xox[abprs]|AKIA|AIza)[-_A-Za-z\d]{12,}/g, HIDDEN)
    // "/reset-password/3f9a…": the address itself is the key
    .replace(/\/([\w-]{3,40})\/(?=[^/?#\s"']*(?:\d|[a-z][A-Z]))([\w.~%-]{6,})/g, (all, name: string) => secretName(name) || OPENS.test(name) ? `/${name}/${HIDDEN}` : all)
    // "token abc123": written with nothing in between
    .replace(/\b(token|secret|password|passwd|key|cookie|jwt|session|signature|code)(["']?\s+["']?)(?=[^\s"']*\d)[\w.+/=~-]{8,}/gi, `$1$2${HIDDEN}`)
    .replace(/\b(password|passwd|pwd|passcode|passphrase)(\s+(?:(?:is|was):?\s+)?)(["'])(?!\s)([^"'\r\n]{1,200})\3/gi, `$1$2$3${HIDDEN}$3`)
    .replace(/\b(password|passwd|pwd|pw|passcode|passphrase)(["']?\s+(?:(?:is|was):?\s+)?["']?)([^\s"'<>]+)/gi, (all, name: string, gap: string, word: string) => {
      const bare = word.replace(/[.,;:!?)]{1,8}$/, '');
      return looksSecret(bare) ? name + gap + HIDDEN + word.slice(bare.length) : all;
    });
  return hide(hide(plain, LISTED), PAIR);
}

/** More than is ever shown, so what is hidden leaves room for what comes after it. */
const MOST_READ = 8000;
/** Masked first and cut after, so half a token can't slip through. A long text loses its last word before that, for the same reason. */
export const short = (text: string, most = 1000) => {
  let end = Math.min(text.length, MOST_READ);
  if (text.length > end) while (end > 0 && !/[\s"'`]/.test(text[end - 1]!)) end--;
  if (!end && text) return `(${text.length} characters without a space)`;
  const m = mask(text.slice(0, end));
  return m.length > most || end < text.length ? `${m.slice(0, most - 1)}…` : m;
};

export interface Heard { /** When the server says it was. */ at: number | null; id: string | null; level: ServerLine['level']; text: string }
const SHOWN_ALREADY = new Set(['time', 'level', 'msg', 'message', 'requestId', 'method', 'path', 'error', 'causes', 'app', 'version']);

/** One line of the app's own server. The kit writes JSON (workflow/scripts/logs.mjs reads it the same way); anything else stays as it is. */
export function serverLine(raw: string): Heard | null {
  const line = raw.replace(/\x1b\[[\d;]*[A-Za-z]/g, '').trim();
  if (!line) return null;
  let e: Record<string, unknown> | null = null;
  try { const read: unknown = JSON.parse(line); if (read && typeof read === 'object' && !Array.isArray(read)) e = read as Record<string, unknown>; } catch { /* the server's own words */ }
  const says = e?.msg ?? e?.message;
  if (!e || !says) return { at: null, id: null, level: /\b(?:error|exception|fatal)\b/i.test(line) ? 'error' : /\bwarn(?:ing)?\b/i.test(line) ? 'warn' : 'info', text: short(line) };
  const fields = Object.entries(e).filter(([k]) => !SHOWN_ALREADY.has(k))
    .map(([k, v]) => `${k}=${secretName(k) ? HIDDEN : typeof v === 'string' ? v : JSON.stringify(v)}`).join(' ');
  const causes = Array.isArray(e.causes) ? e.causes.map((c) => ` caused by ${errorText(c)}`).join('') : '';
  const at = typeof e.time === 'number' ? e.time : Date.parse(String(e.time ?? ''));
  const level = typeof e.level === 'number' ? e.level : { error: 50, fatal: 60, warn: 40, warning: 40 }[String(e.level).toLowerCase()] ?? 30;
  return {
    at: Number.isFinite(at) ? at : null,
    id: typeof e.requestId === 'string' && e.requestId ? e.requestId : null,
    level: level >= 50 ? 'error' : level >= 40 ? 'warn' : 'info',
    text: short(`${String(says)}${e.error ? `: ${errorText(e.error)}` : ''}${causes}${fields ? `  ${fields}` : ''}`),
  };
}
function errorText(e: unknown, depth = 0): string {
  if (!e || typeof e !== 'object') return String(e);
  const { kind, name, code, message, cause } = e as Record<string, unknown>;
  return `${String(kind ?? name ?? 'Error')}${code ? ` (${String(code)})` : ''}: ${String(message ?? '')}${cause && depth < 4 ? ` caused by ${errorText(cause, depth + 1)}` : ''}`;
}

const EVERY = 150;
const MOST_AT_ONCE = 1 << 20;

const startOf = async (file: string) => { const f = await open(file, 'r'); try { const { buffer, bytesRead } = await f.read(Buffer.alloc(64), 0, 64, 0); return buffer.subarray(0, bytesRead); } finally { await f.close(); } };

/** Reads what is written to a file from now on. `heard` gets each line and the time it was last known not to be there. Resolves once it knows where the end is. */
export async function tail(file: string, heard: (line: string, since: number) => void): Promise<() => Promise<void>> {
  const first = await stat(file).catch(() => null);
  let at = first?.size ?? 0, inode = first?.ino, wrote = first?.mtimeMs, left: Buffer = Buffer.alloc(0), since = Date.now(), stopped = false, head: Buffer = first ? await startOf(file) : Buffer.alloc(0);
  let timer: ReturnType<typeof setTimeout> | null = null, busy: Promise<void> = Promise.resolve();
  const look = async () => {
    const now = Date.now();
    const s = await stat(file).catch(() => null);
    // gone, emptied or another file under the same name, which can get the old one's number: from its beginning
    const starts = s && s.mtimeMs !== wrote ? await startOf(file) : head;
    if (!s || s.size < at || s.ino !== inode || !starts.subarray(0, head.length).equals(head)) { at = 0; left = Buffer.alloc(0); inode = s?.ino; }
    head = starts;
    wrote = s?.mtimeMs;
    if (s && s.size > at) {
      if (s.size - at > MOST_AT_ONCE) { at = s.size - MOST_AT_ONCE; left = Buffer.alloc(0); }
      const f = await open(file, 'r');
      try {
        const { buffer, bytesRead } = await f.read(Buffer.alloc(s.size - at), 0, s.size - at, at);
        at += bytesRead;
        const all = Buffer.concat([left, buffer.subarray(0, bytesRead)]);
        const end = all.lastIndexOf(10) + 1;
        left = all.length - end > MOST_AT_ONCE ? Buffer.alloc(0) : Buffer.from(all.subarray(end));
        if (!stopped) for (const line of all.toString('utf8', 0, end).split('\n')) if (line.trim()) try { heard(line, since); } catch { /* one odd line must not cost the others */ }
      } finally { await f.close(); }
    }
    since = now;
  };
  const next = () => { timer = setTimeout(() => { busy = look().catch(() => {}).then(() => { if (!stopped) next(); }); }, EVERY); };
  next();
  return () => { stopped = true; if (timer) clearTimeout(timer); return busy; };
}
