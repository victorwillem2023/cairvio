// What a check said, down to what failed: each failure with its file, its line and its reason, and nothing of what passed. Read from
// the output of the tools projects use (Node's own tests, Vitest, Jest, pytest, Go, Rust, TypeScript, mypy, Ruff, ESLint, Biome,
// Godot). An output none of these readers knows stays as it was, its last lines. Nothing gets lost silently: when the tool counts
// more failures than were read here, that is said, the tool's own last lines stay under it, and `gate --said <check>` prints all.
import { shortMessage } from './quiet-reporter.mjs';

const FULL = 12;  // so many failures with their reason
const NAMED = 60; // so many more by place and name alone
const WIDE = 300;

// eslint-disable-next-line no-control-regex
const ANSI = /\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001B]*(?:\u0007|\u001B\\))/g;
const cut = (l) => (l.length > WIDE ? `${l.slice(0, WIDE)}...` : l);
const PLACE = String.raw`((?:[A-Za-z]:)?[^\s:()'"]+\.\w+):(\d+)(?::(\d+))?`;
const at = (file, line, col) => `${file}:${line}${col ? `:${col}` : ''}`;

/** Paths as the project says them: no file://, forward slashes, and from its root. */
function plain(out, root) {
  const slashed = root.replaceAll('\\', '/').replace(/\/$/, '');
  const from = new RegExp(`(?:file://)?/?${slashed.replace(/^\//, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('/', String.raw`[\\/]`)}[\\\\/]`, 'gi');
  return String(out ?? '').replace(ANSI, '').replace(/\r\n?/g, '\n').replace(from, '').split('\n').map((l) => (/\\\w/.test(l) ? l.replace(/(?<=[\w.-])\\(?=[\w.-]+(?:\\|\.\w+[:(]))/g, '/') : l));
}

const OUTSIDE = /node_modules|node:internal|^node:|\(node:|\/site-packages\//;
/** The first places of a stack that are the project's own: where it went wrong, and the test's line when that is another file. */
function placesIn(lines) {
  const found = [];
  for (const l of lines) {
    if (!/^\s*(?:at|❯)\s/.test(l) || OUTSIDE.test(l)) continue;
    const m = new RegExp(`${PLACE}\\)?\\s*$`).exec(l);
    if (m && !/^\/|^[A-Za-z]:/.test(m[1])) found.push([m[1], m[2], m[3]]);
  }
  const first = found[0], test = found.find(([f]) => f !== first?.[0]);
  return [first, test].filter(Boolean).map((p) => at(...p));
}
/** The reason of a failed test: what stands before its stack, without the code frames and the error's own fields. */
function reasonOf(lines) {
  const end = lines.findIndex((l) => /^\s*(?:at|❯)\s+\S/.test(l));
  return shortMessage((end < 0 ? lines : lines.slice(0, end)).filter((l) => !/^\s*>?\s*\d*\s*\|/.test(l)).join('\n')).map((l) => l.trimEnd());
}
const failed = (name, lines, where) => { const [first, other] = placesIn(lines); return { where: first ?? where ?? '', name, why: reasonOf(lines), via: first ? other : undefined }; };
/** The lines from `i` up to the first one `ends` knows. */
const until = (lines, i, ends) => { let to = i; while (to < lines.length && !ends(lines[to])) to++; return lines.slice(i, to); };

/** node --test, line per test: everything under "failing tests:". */
function nodeSpec(lines) {
  const from = lines.findIndex((l) => /^✖ failing tests:/.test(l));
  if (from < 0) return [];
  const out = [];
  for (let i = from + 1; i < lines.length; i++) {
    const t = /^test at (.+?:\d+(?::\d+)?)$/.exec(lines[i]), n = t && /^\s*✖ (.+?)(?: \([\d.]+ms\))?$/.exec(lines[i + 1] ?? '');
    if (n) out.push(failed(n[1], until(lines, i + 2, (l) => /^test at /.test(l)).map((l) => l.replace(/^ {2}/, '')), t[1]));
  }
  return out;
}
/** node --test in TAP. */
function tap(lines) {
  if (!lines.some((l) => /^TAP version/.test(l))) return [];
  return lines.flatMap((l, i) => {
    const n = /^(\s*)not ok \d+ - (.*)$/.exec(l);
    if (!n) return [];
    const body = until(lines, i + 1, (x) => x.trim() === '...'), text = body.join('\n');
    if (/failureType: 'subtestsFailed'/.test(text)) return [];
    const where = /location: '(.+?)'/.exec(text)?.[1], start = body.findIndex((x) => /^\s*error: /.test(x));
    const why = start < 0 ? [] : until(body, start, (x) => /^\s*(?:code|name|expected|actual|operator|stack): /.test(x)).map((x) => x.replace(/^\s*error: \|-\s*$/, '').replace(/^\s*error: (['"]?)(.*?)\1$/, '$2').replace(/^\s{2,4}/, ''));
    const stack = until(body, body.findIndex((x) => /^\s*stack: /.test(x)) + 1, () => false).map((x) => `at ${x.trim()}`);
    const [first, other] = placesIn(stack);
    return [{ where: first ?? where ?? '', name: n[2], why: shortMessage(why.join('\n')), via: first ? other : undefined }];
  });
}
/** The short reporter of the kit (quiet-reporter.mjs), which says it this way already. */
function quiet(lines) {
  return lines.flatMap((l, i) => {
    const n = /^FAIL (.+) \((\S+?(?::\d+)?)\)(?: \(exit code \d+\))?$/.exec(l);
    if (!n) return [];
    const body = until(lines, i + 1, (x) => !/^ {4}/.test(x)).map((x) => x.slice(4)), went = /^at (\S+)$/.exec(body.at(-1) ?? '')?.[1];
    return [{ where: went ?? n[2], name: n[1], why: went ? body.slice(0, -1) : body, via: went ? n[2] : undefined }];
  });
}
function vitest(lines) {
  if (!lines.some((l) => /^\s*RUN\s+v\d/.test(l) || /^\s*Test Files\s/.test(l))) return [];
  const heads = (l) => /^\s*FAIL\s+\S/.test(l);
  return lines.flatMap((l, i) => {
    if (!heads(l)) return [];
    const [file, ...name] = l.trim().replace(/^FAIL\s+(?:\|[^|]+\|\s+)?/, '').split(' > ');
    // the same reason can stand once under several tests
    let from = i + 1;
    while (heads(lines[from] ?? '')) from++;
    return [failed(name.join(' > ') || 'the file itself', until(lines, from, (x) => /^\s*⎯+/.test(x)), file.replace(/\s*\[.*$/, ''))];
  });
}
function jest(lines) {
  if (!lines.some((l) => /^Test Suites: /.test(l))) return [];
  const stop = lines.findIndex((l) => /^Summary of all failing tests/.test(l)), all = stop < 0 ? lines : lines.slice(stop);
  let file = '';
  return all.flatMap((l, i) => {
    file = /^\s*(?:FAIL|PASS)\s+(\S+)/.exec(l)?.[1] ?? file;
    const n = /^ {2}● (.+)$/.exec(l);
    return n && !/^Console$/.test(n[1]) ? [failed(n[1], until(all, i + 1, (x) => /^ {2}● |^(?:FAIL|PASS)\s|^Test Suites: /.test(x)).map((x) => x.replace(/^ {4}/, '')), file)] : [];
  });
}
function pytest(lines) {
  return lines.flatMap((l, i) => {
    const n = /^_{3,} (?:ERROR (?:at|collecting) )?(.+?) _{3,}$/.exec(l);
    if (!n) return [];
    const body = until(lines, i + 1, (x) => /^_{3,} .+ _{3,}$|^={3,} /.test(x)), went = body.map((x) => /^(\S+\.py):(\d+): (?:\w|$)/.exec(x)).filter(Boolean).at(-1);
    const why = body.filter((x) => /^E\s/.test(x)).map((x) => x.replace(/^E\s{1,7}/, '')), test = body.map((x) => /^(\S+\.py):(\d+): $/.exec(x)).find(Boolean);
    return [{ where: went ? at(went[1], went[2]) : '', name: n[1], why: shortMessage(why.join('\n')), via: test && went && test[2] !== went[2] ? at(test[1], test[2]) : undefined }];
  });
}
function goTest(lines) {
  return lines.flatMap((l, i) => {
    const n = /^\s*--- FAIL: (\S+)/.exec(l);
    if (!n) return [];
    const body = until(lines, i + 1, (x) => /^\s*--- |^(?:FAIL|ok|PASS)\b/.test(x)), said = body.flatMap((x) => { const m = /^\s+(\w[\w./-]*_test\.go):(\d+): (.*)$/.exec(x); return m ? [m] : []; });
    const panic = body.find((x) => /^panic: /.test(x)), went = panic && body.map((x) => /([^\s/]+\.go):(\d+) \+0x/.exec(x) && !/\/(?:testing|runtime)\//.test(x) ? /([^\s/]+\.go):(\d+) \+0x/.exec(x) : null).find(Boolean);
    // one that only holds others that failed says nothing itself
    if (!said.length && !panic) return /^\s*--- FAIL/.test(lines[i + 1] ?? '') ? [] : [{ where: '', name: n[1], why: [] }];
    return [{ where: went ? at(went[1], went[2]) : said[0] ? at(said[0][1], said[0][2]) : '', name: n[1], why: panic ? [panic] : shortMessage(said.map((m) => m[3]).join('\n')) }];
  });
}
/** Rust: what doesn't compile, and tests that panic. */
function rust(lines) {
  return lines.flatMap((l, i) => {
    const e = /^error(?:\[\w+\])?: (.+)$/.exec(l), place = e && /^\s*--> (.+?):(\d+):(\d+)/.exec(lines[i + 1] ?? '');
    if (place) return [{ where: at(place[1], place[2], place[3]), name: e[1], why: [] }];
    const p = /^thread '(.+?)' (?:\(\d+\) )?panicked at (.+?):(\d+):(\d+):$/.exec(l);
    return p ? [{ where: at(p[2], p[3], p[4]), name: p[1], why: until(lines, i + 1, (x) => !x.trim() || /^note: /.test(x)) }] : [];
  });
}
function ruff(lines) {
  return lines.flatMap((l, i) => {
    const e = /^([A-Z]{1,4}\d{2,4}|invalid-syntax)(?: \[\*\])?:? (.+)$/.exec(l), place = e && /^\s*--> (.+?):(\d+):(\d+)/.exec(lines[i + 1] ?? '');
    return place ? [{ where: at(place[1], place[2], place[3]), name: `${e[2]} (${e[1]})`, why: [] }] : [];
  });
}
function eslint(lines) {
  let file = '';
  return lines.flatMap((l) => {
    if (/^\S.*\.\w+$/.test(l)) file = l;
    const m = /^\s+(\d+):(\d+)\s+error\s+(.+?)(?:\s{2,}(\S+))?$/.exec(l);
    return m && file ? [{ where: at(file, m[1], m[2]), name: `${m[3]}${m[4] ? ` (${m[4]})` : ''}`, why: [] }] : [];
  });
}
function biome(lines) {
  return lines.flatMap((l, i) => {
    const m = /^(\S+\.\w+)(?::(\d+):(\d+))? ([\w/]+).*━{3,}$/.exec(l);
    if (!m) return [];
    const why = until(lines, i + 1, (x) => /━{3,}$/.test(x)).find((x) => /^\s*× /.test(x));
    return why ? [{ where: m[2] ? at(m[1], m[2], m[3]) : m[1], name: `${why.trim().slice(2)} (${m[4]})`, why: [] }] : [];
  });
}
/** One line per mistake, as most compilers say it: TypeScript, mypy, go vet, gcc and their like. */
function oneLine(lines) {
  return lines.flatMap((l) => {
    const ts = /^(\S.*?)\((\d+),(\d+)\): error (TS\d+: .+)$/.exec(l) ?? /^(\S.*?):(\d+):(\d+) - error (TS\d+: .+)$/.exec(l);
    if (ts) return [{ where: at(ts[1], ts[2], ts[3]), name: ts[4], why: [] }];
    const m = new RegExp(`^(?:vet: )?${PLACE}: (?:fatal )?(?:error: )(.+)$`).exec(l) ?? /^(?:vet: )?(\S+\.go):(\d+):(\d+): (.+)$/.exec(l);
    return m ? [{ where: at(m[1], m[2], m[3]), name: m[4], why: [] }] : [];
  });
}
/** Godot: the mistake, and the line of the script under it. */
function godot(lines) {
  return lines.flatMap((l, i) => {
    const e = /^\s*(?:SCRIPT ERROR|USER ERROR|ERROR|USER SCRIPT ERROR): (.+)$/.exec(l), place = e && /\((?:res:\/\/)?([^\s()]+\.(?:gd|cs|gdshader|tscn)):(\d+)\)/.exec(lines[i + 1] ?? '');
    return place ? [{ where: at(place[1], place[2]), name: e[1], why: [] }] : [];
  });
}

const READERS = [nodeSpec, tap, quiet, vitest, jest, pytest, goTest, rust, ruff, eslint, biome, oneLine, godot];
/** How many the tools say themselves went wrong, added up; 0 when they don't say. */
function counted(lines) {
  let n = 0;
  for (const l of lines) {
    // (not the count of Node's own tests: a test that only holds one that failed is in it too)
    const m = /^\s*Tests:?\s+(?:.*?\s)?(\d+) failed\b/.exec(l) ?? /^Found (\d+) errors?\b/.exec(l)
      ?? /^=*\s*(\d+) failed(?:, \d+ \w+)* in [\d.]+s/.exec(l) ?? /^\.\.\. and (\d+) more failures/.exec(l) ?? /^✖ \d+ problems? \((\d+) errors?/.exec(l) ?? /^test result: FAILED\. \d+ passed; (\d+) failed/.exec(l);
    if (m) n += Number(m[1]);
  }
  return n;
}

/**
 * A test file that stopped as a whole: the runner only says that it did ("test failed"), and the reason was printed when it happened.
 */
function whyStopped(lines, f) {
  if (f.why.join(' ').replace(/^'|'$/g, '') !== 'test failed') return f;
  const file = f.name.split(/[\\/]/).pop();
  for (const [i, l] of lines.entries()) {
    if (!/^(?:\w*Error\b.*: |Error: )/.test(l)) continue;
    const body = until(lines, i, (x) => /^(?:Node\.js v|test at |[✖✔] )/.test(x)), before = lines.slice(Math.max(0, i - 8), i), head = before.map((x) => new RegExp(`^${PLACE}$`).exec(x)).find(Boolean);
    if (![...before, ...body].some((x) => x.includes(file))) continue;
    const [first, other] = placesIn(body);
    return { ...f, where: head && !OUTSIDE.test(head[1]) ? at(head[1], head[2]) : first ?? f.where, why: reasonOf(body), via: first ? other : undefined };
  }
  // it stopped without an error, such as with an exit code: what it printed itself, right before the runner named it
  const named = lines.findIndex((l) => /^✖ /.test(l) && l.includes(file)), printed = lines.slice(0, Math.max(named, 0)).filter((l) => l.trim()).reverse();
  return { ...f, why: [...f.why, ...until(printed, 0, (l) => /^(?:✖|Node\.js v)/.test(l)).filter((l) => !/^\s*[✔▶]/.test(l)).slice(0, 6).reverse()] };
}

/** Last lines that say nothing about what went wrong: stacks, times, totals and the brackets of an error. */
const ENDING = /^\s*(?:at |❯ |#|ℹ|✖|\.\.\.|\d+\.\.\d+|\d*\s*\||[~^]+$|[}\]]|(?:Tests?|Time|Duration|Start at|Snapshots|Ran all|Found|FAIL|test result|tests):?\b|check ━|\w+: \S+,?$|'test failed'|=+ .* =+$|\[\*\])/;

/** The failures in what a check said: [{ where, name, why: [line], via }]. Each once. */
export function failuresIn(out, root = process.cwd()) {
  const lines = plain(out, root), seen = new Set();
  return READERS.flatMap((read) => read(lines)).map((f) => whyStopped(lines, f)).filter((f) => { const k = `${f.where}\n${f.name}`; return !seen.has(k) && seen.add(k); });
}

/**
 * What to show of a check that failed: { text, short }. `short`: it is less than the check said, so the way to all of it belongs
 * beside it. `most`: so many last lines of an output nobody here can read.
 */
export function onlyFailed(out, { root = process.cwd(), most = 60 } = {}) {
  const whole = String(out ?? '').trim(), all = whole.split('\n'), found = failuresIn(whole, root);
  const last = { text: all.slice(-most).join('\n'), short: all.length > most };
  if (!found.length) return last;
  const text = found.slice(0, FULL).flatMap((f) => [cut([f.where, f.name].filter(Boolean).join(' - ')), ...f.why.map((l) => `    ${cut(l)}`), ...(f.via ? [`    called from ${f.via}`] : [])]);
  const rest = found.slice(FULL);
  if (rest.length) text.push(`and ${rest.length} more:`, ...rest.slice(0, NAMED).map((f) => cut([f.where, f.name].filter(Boolean).join(' - '))));
  if (rest.length > NAMED) text.push(`... and ${rest.length - NAMED} more`);
  const lines = plain(whole, root), quietly = lines.some((l) => /^\.\.\. and \d+ more failures/.test(l)), missed = counted(lines) - (quietly ? 0 : found.length);
  if (missed > 0) text.push(`${missed} more failed than could be read here.`);
  // the tool's own end, which can hold what went wrong after the last failure. Not its times, nor what stands above already
  const known = found.flatMap((f) => [f.name, ...f.why].map((l) => l.trim()).filter((l) => l.length > 3)), end = lines.filter((l) => l.trim()).slice(-3).filter((l) => !ENDING.test(l) && !known.some((k) => l.includes(k.replace(/ \([\w/@-]+\)$/, '')))).map(cut);
  const short = [...text, ...(end.length ? ['its last lines:', ...end.map((l) => `    ${l.trim()}`)] : [])].join('\n');
  // an output that is about as short stays as it is
  return short.length < 0.8 * last.text.length || last.short ? { text: short, short: true } : last;
}
