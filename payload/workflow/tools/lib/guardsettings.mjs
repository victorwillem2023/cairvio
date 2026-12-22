// The guard settings the project's own rules hang on: the sign-off list (`sensitive.paths`, the files a person must sign off)
// and the naming rules (`naming`). Taking either out is the owner's call, never an agent's: the gate's loosened step and
// `cairvio doctor` compare the settings now against where the change started (git) and against the last recorded state
// (`.cairvio/guard-settings.json`, standalone; `workflow/guard-settings.json` in 5.x), so a removal in a session folder or
// a committed one is said, and the owner accepts it with `cairvio gate --ok-loosened` in their own terminal.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_PATHS } from './config.mjs';

/** Where the last recorded guard state lives: beside cairvio.json in standalone, in workflow/ in 5.x (no binding needed). */
export const guardRecordPath = (root = '.') => (existsSync(join(root, 'cairvio.json')) ? '.cairvio/guard-settings.json' : 'workflow/guard-settings.json');

/** What the guard settings cover now, from the project's own settings files (no kit defaults merged in). */
export function guardState(read) {
  let sensitive = null;
  let naming = null;
  const own = (doc) => {
    if (doc && typeof doc === 'object') {
      if (doc.security?.sensitive?.paths !== undefined) sensitive = doc.security.sensitive.paths;
      else if (doc.sensitive?.paths !== undefined) sensitive = doc.sensitive.paths;
      if (doc.naming !== undefined) naming = doc.naming;
    }
  };
  const raw = read('cairvio.json');
  if (raw != null) own(tryParse(raw));
  else for (const path of CONFIG_PATHS) own(tryParse(read(path)));
  return { sensitive, naming };
}

const tryParse = (text) => { try { return JSON.parse(text); } catch { return null; } };

const hasGuards = (s) => (Array.isArray(s.sensitive) && s.sensitive.length > 0) || s.naming != null;

/**
 * The guard removals since `base` (the settings at the change's base, same shape as `guardState`) and since the recorded
 * state. One line each, empty when nothing was taken out. `state` is what the settings cover now.
 */
export function guardRemovals(state, baseState, record) {
  const out = [];
  const gone = (what, before) => {
    if (what === 'sensitive.paths') {
      const prev = Array.isArray(before?.sensitive) ? before.sensitive : [];
      const cur = new Set(Array.isArray(state.sensitive) ? state.sensitive : []);
      if (prev.length > 0 && cur.size === 0) {
        out.push('sensitive.paths: taken out (the guard is gone from the settings)');
      } else {
        for (const p of prev) {
          if (!cur.has(p)) out.push(`sensitive.paths: "${p}" taken out (the guard is gone from the settings)`);
        }
      }
      return;
    }
    const had = before?.naming != null;
    const now = state.naming != null;
    if (had && !now) out.push('naming: taken out (the guard is gone from the settings)');
  };
  if (baseState) { gone('sensitive.paths', baseState); gone('naming', baseState); }
  if (record) { gone('sensitive.paths', record); gone('naming', record); }
  return [...new Set(out)];
}

/** The record file's text as state, or null when there is none or it is not the shape it should be. */
export function guardRecord(text) {
  const parsed = tryParse(text ?? '');
  if (!parsed || typeof parsed !== 'object') return null;
  return { sensitive: parsed.sensitive ?? null, naming: parsed.naming ?? null };
}

/** The record to write while the guards are present and nothing was recorded yet, else null. */
export function guardSeed(state, record) {
  if (record || !hasGuards(state)) return null;
  return JSON.stringify({
    $comment: 'The guard settings the last recorded state held (sensitive.paths, naming), so a removal is noticed. Written by the gate and doctor while the guards are present; the owner deletes it only with an accepted removal.',
    sensitive: state.sensitive,
    naming: state.naming,
  }, null, 2) + '\n';
}

/** Reads the guard record beside `root`, or null. */
export function readGuardRecord(root = '.') {
  const at = join(root, guardRecordPath(root));
  return existsSync(at) ? readFileSync(at, 'utf8') : null;
}