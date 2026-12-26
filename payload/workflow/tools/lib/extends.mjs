// What an approved spec builds on (/spec step 1): its "Extends:" line names the seam (workflow/config/code.json `seams`, lib/seams.mjs)
// it adds a kind to or changes, "a new seam: <name>" (made first), or "none: <why>". A spec that adds a seam's second kind is
// where a wrong interface is still cheap to change: its "Interface:" line says whether the interface keeps or changes. Every
// approved spec is read (specs are local and `--finish` deletes one once it ships, so each is work still to come); one waiting
// from before the kit asked for the line gets it added once. Pure: the specs and seams come in.
import { isApproved } from './endstate.mjs';
import { slug } from './anatomy.mjs';
import { inMode } from './standalone.mjs';

const lineOf = (spec, name) => new RegExp(`^${name}:[ \\t]*(.*)$`, 'm').exec(String(spec ?? ''))?.[1].trim() ?? null;
export const extendsLineOf = (spec) => lineOf(spec, 'Extends');
export const interfaceLineOf = (spec) => lineOf(spec, 'Interface');
const unfilled = (line) => !line || /^<[^>]*>/.test(line);

/**
 * { fails, advice } for the approved specs ([name, text]): `seams` the config's, `kinds(seam, newKind)` how many kinds a seam had
 * before this change (its kind names less the new one). Missing (after `since`), empty, a "none" with no reason, or a seam the config does not have: fails. A new kind of a seam
 * that has one kind so far, with no "Interface:" line saying keeps or changes: fails.
 */
export function extendsProblems(specs, { seams = [], kinds = () => 0 } = {}) {
  const fails = []; const advice = [];
  const how = inMode`(.claude/skills/spec/SKILL.md, step 1: the seam it builds on, "a new seam: <name>", or "none: <why>")`;
  for (const [name, text] of specs) {
    if (!isApproved(text)) continue;
    const at = inMode`workflow/specs/${name}`;
    const line = extendsLineOf(text);
    if (line == null) { fails.push(`${at}: the "Extends:" line is missing ${how}`); continue; }
    if (unfilled(line)) { fails.push(`${at}: the "Extends:" line is empty ${how}`); continue; }
    if (/^none\b/i.test(line)) { if (line.replace(/^none\b[\s:,.-]*/i, '').trim().length < 8) fails.push(`${at}: "Extends: none" says no why: what makes this change touch no kind of thing the app has several of`); continue; }
    if (/^a new seam\b/i.test(line)) { if (line.replace(/^a new seam\b[\s:,-]*/i, '').trim().length < 2) fails.push(`${at}: "Extends: a new seam" names no seam: "a new seam: <name>, made first (step 1, or card #n)"`); continue; }
    // the longest seam name the line starts with (`trip-type` before `trip`)
    const seam = seams.filter((s) => slug(line).startsWith(slug(s.name)) && (slug(line).length === slug(s.name).length || slug(line)[slug(s.name).length] === '-'))
      .sort((a, b) => slug(b.name).length - slug(a.name).length)[0];
    if (!seam) { fails.push(inMode`${at}: "Extends: ${line}" names no seam in workflow/config/code.json (seams: ${seams.map((s) => s.name).join(', ') || 'none yet'}) ${how}`); continue; }
    const newKind = /\bnew kind\b[\s:]*([^,;(]+)/i.exec(line)?.[1]?.trim() ?? null;
    // its kinds are counted by their names (`values`): with none, the second kind cannot be told and is only said
    if (newKind != null && !seam.values?.length) { advice.push(`advice: ${at} adds a kind to "${seam.name}", which lists no kind names (values): put them in the seam, so the gate can tell its second kind`); continue; }
    if (newKind != null && kinds(seam, newKind) === 1) {
      const face = interfaceLineOf(text);
      if (unfilled(face) || !/^keeps\b|^changes\s*:\s*\S.{3,}/i.test(face)) fails.push(inMode`${at}: it adds the second kind to "${seam.name}": the "Interface:" line says whether the interface keeps (the second kind fits it as it is) or changes: <what>, first (.claude/skills/spec/SKILL.md, step 2, the second kind)`);
    }
  }
  return { fails, advice };
}
