// `cairvio studio`: the rules a studio has for everyone. They stand in cairvio-studio.json in the folder the studio shares
// (src/studio.mjs), and every computer that uses that folder keeps a copy, so a drive that is away never lifts them.
//   offline   nothing of a project goes on claude.ai as a page
//   plugins   only these: { <name>: "cairvio" | <print> }, one that comes with Cairvio or the very content the studio looked at
// Only a person changes them, never an agent. They hold for what Cairvio does; docs/EXTRAS.md says what they can't stop.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renamed } from './renamed.mjs';
import { MARK, studioOf } from './studio.mjs';

const copyOf = home => join(home, 'studio', 'rules.json');
const NONE = Object.freeze({ offline: false, plugins: null });
const NAME = /^[a-z0-9][a-z0-9.-]{0,63}$/, PRINT = /^[0-9a-f]{64}$/;

/** The rules as they were written. What can't be understood is an error, and never no rule. */
function rulesIn(text) {
  const doc = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('the rules can\'t be read');
  const r = doc.rules;
  if (r === undefined) return { ...NONE };
  const list = r?.plugins ?? null;
  const right = r && typeof r === 'object' && !Array.isArray(r) && [undefined, true, false].includes(r.offline)
    && (list === null || (typeof list === 'object' && !Array.isArray(list) && Object.entries(list).every(([n, v]) => NAME.test(n) && (v === 'cairvio' || PRINT.test(v)))));
  if (!right) throw Error('the rules can\'t be read');
  return { offline: r.offline === true, plugins: list && { ...list } };
}

/** The rules on this computer, as it saw them last. None without a studio. */
export function studioRules(home) {
  const folder = studioOf(home);
  if (!folder) return NONE;
  for (const file of [copyOf(home), join(folder, MARK)]) {
    let text;
    try { text = readFileSync(file, 'utf8'); } catch { continue; }
    try { return rulesIn(text); } catch { /* a copy that is broken: the folder itself says it */ }
  }
  return NONE;
}

/** In one step, so nobody reads half a file. */
function put(file, doc) {
  const next = `${file}.${randomUUID().slice(0, 8)}`;
  try { writeFileSync(next, `${JSON.stringify(doc, null, 2)}\n`); renamed(next, file); } finally { rmSync(next, { force: true }); }
}
const keep = (home, rules) => { mkdirSync(join(home, 'studio'), { recursive: true }); put(copyOf(home), { rules }); };

/** Takes over the rules as they are in the folder now. False when it can't be reached or read: then they stay as they were. */
export async function followRules(home) {
  const folder = studioOf(home);
  if (!folder) return null;
  try {
    const rules = rulesIn(await readFile(join(folder, MARK), 'utf8'));
    if (studioOf(home) !== folder) return false; // another one was chosen meanwhile
    let has = null;
    try { has = JSON.stringify(rulesIn(readFileSync(copyOf(home), 'utf8'))); } catch { /* it has none yet */ }
    if (has !== JSON.stringify(rules)) keep(home, rules);
    return true;
  } catch { return false; }
}

/** Writes the rules for the whole studio. `change` gets them as they are in the folder now, not as this computer knew them. */
export function setRules(home, change) {
  const folder = studioOf(home);
  if (!folder) throw Error('This computer has no folder of a studio yet. Set it with: cairvio parts studio FOLDER');
  const file = join(folder, MARK);
  let doc, now;
  try { const text = readFileSync(file, 'utf8'); now = rulesIn(text); doc = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw Error(`The rules of your studio can't be read now, so nothing changed: ${file}`); }
  const next = rulesIn(JSON.stringify({ rules: change(now) }));
  put(file, { ...doc, rules: next });
  keep(home, next);
  return next;
}

/** Why a plugin can't be used in this studio, or null. `free`: it came with Cairvio. */
export function notChosen(rules, { name, print, free }) {
  if (!rules.plugins) return null;
  const chosen = Object.hasOwn(rules.plugins, name) ? rules.plugins[name] : null;
  if (chosen === null) return 'Your studio didn\'t choose this plugin.';
  if (chosen === 'cairvio' ? free : chosen === print) return null;
  return chosen === 'cairvio' ? 'Your studio chose the one with this name that comes with Cairvio.' : 'Your studio chose another version of it.';
}

export const OFFLINE = 'Your studio keeps its projects off claude.ai.';
