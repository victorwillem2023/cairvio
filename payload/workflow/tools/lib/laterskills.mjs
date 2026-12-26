// The skills an agent sees in every chat only from a phase on. Before it, the installer writes the stop line into the skill's
// SKILL.md (Claude Code's disable-model-invocation): the owner can still type it, and its description stays out of every turn,
// which every chat pays for. Cairvio's update takes the line out once the project is in that phase (workflow/levels.json), and
// `npm run phase` says so; an install with --with <skill> keeps one in every chat (the record's awake=). The stage commands (/launch, /market, /advise, /arch,
// /secops, /setup) carry the line in every phase and are not here.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHASES } from './levels.mjs';

/** Each skill that waits, and the phase from which it is in every chat. */
export const LATER = { estimate: 'pilot' };
export const STOP = 'disable-model-invocation: true';

/** Whether a skill still waits in this phase (an unknown phase: production's rules, nothing waits). */
export const waits = (skill, phase) => skill in LATER && PHASES.includes(phase) && PHASES.indexOf(phase) < PHASES.indexOf(LATER[skill]);

/** The SKILL.md text with the stop line under its description, once. */
export function withStop(text) {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!front || /^disable-model-invocation:/m.test(front[1])) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return text.replace(/^(description: .*?)(\r?\n)/m, `$1${eol}${STOP}$2`);
}

/** The SKILL.md text without the stop line the installer wrote. */
export const withoutStop = (text) => text.replace(/\r?\ndisable-model-invocation: true(?=\r?\n)/, '');

/** The skills whose phase has come but that still carry the stop line: Cairvio's update brings them in (it keeps the record's hashes). */
export function dueIn(root, phase) {
  return Object.keys(LATER).filter((skill) => {
    const file = join(root, '.claude', 'skills', skill, 'SKILL.md');
    return !waits(skill, phase) && existsSync(file) && withoutStop(readFileSync(file, 'utf8')) !== readFileSync(file, 'utf8');
  });
}
