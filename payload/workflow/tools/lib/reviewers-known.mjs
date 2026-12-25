// Which agents can review now: installed on this computer, and not known to refuse. One whose plan ended or that wants a sign-in is
// remembered for all projects on this computer, until it answers again, so nobody is offered a reviewer that can't do it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { standalone } from './standalone.mjs';

const HOUR = 3600_000;
const FULL = /\b(?:usage|rate|session|weekly|daily) limit|limit (?:reached|exceeded)|hit your limit|quota|too many requests|resource[_ ]exhausted/i;
const ENDED = /subscription|not (?:logged|signed) in|(?:log|sign) ?in (?:again|first|to)|please (?:log|sign) ?in|unauthori[sz]ed|unauthenticated|authentication|credit balance|billing|payment required/i;
/** Why an agent refuses, in its own output. Null when it says nothing of the kind. `asked`: what it was asked, because some say that back, and a plan can be about signing in. */
export function refusalIn(text, asked = '') {
  const own = new Set(String(asked).split(/\r?\n/).map((l) => l.trim()));
  const t = String(text ?? '').split(/\r?\n/).filter((l) => !own.has(l.trim())).join('\n').slice(-4000);
  return FULL.test(t) ? { why: 'its plan is used up for now', holds: 5 * HOUR } : ENDED.test(t) ? { why: 'its plan ended or it isn’t signed in', holds: 30 * 24 * HOUR } : null;
}

const file = () => (standalone?.home ? join(standalone.home, 'reviewers.json') : null);
const read = () => { try { const v = JSON.parse(readFileSync(file(), 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
/** Keeps that this agent refused, or with null that it answers again. It is only a hint, so one that can't be written is no problem. */
export function noteReviewer(agent, refusal, now = Date.now()) {
  if (!file()) return;
  const { [agent]: was, ...rest } = read();
  if (!was && !refusal) return;
  try { writeFileSync(file(), JSON.stringify(refusal ? { ...rest, [agent]: { why: refusal.why, until: now + refusal.holds } } : rest), { mode: 0o600 }); } catch { /* a hint */ }
}

export function isInstalled(bin, env = process.env) {
  const ends = process.platform === 'win32' ? ['', ...(env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';')] : [''];
  return (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).some((d) => ends.some((e) => existsSync(join(d, bin + e))));
}
/** Why this agent can't review now, in a few words. Null when nothing says so. */
export function cantReview(agent, bin, now = Date.now()) {
  if (!isInstalled(bin)) return 'it isn’t installed here';
  const known = read()[agent];
  return known?.until > now ? String(known.why) : null;
}
