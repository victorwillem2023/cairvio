// The kit with some of its texts cut, for the quality test's --bare and --without: does a text still earn its tokens?
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { textsOf } from '../text-sizes.mjs';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(f, 'utf8');

/**
 * A copy of the kit with texts cut, for `cairvio` to run in a bare run: the skills and guides are read from the kit, not from the
 * project. A path is the kit's own (payload/workflow/guides/WORDS.md) or the project's name for it (.claude/skills/work).
 * { root, left }: `left` are the paths the project itself holds, for strip().
 */
export function cutKit(paths, into) {
  for (const f of ['bin', 'src', 'payload', 'modules', 'defaults', 'schemas', 'starter', 'starter-ts', 'starter-python', 'templates', 'VERSION', 'package.json']) {
    if (existsSync(join(kit, f))) cpSync(join(kit, f), join(into, f), { recursive: true });
  }
  // only what an agent reads from the kit: the rules file is the project's own, so starter/CLAUDE.md is not a text to cut here
  const texts = textsOf(into).filter((f) => /\/(?:\.claude\/skills|workflow\/guides)\//.test(f)), left = [];
  for (const p of paths) {
    const want = p.replace(/\\/g, '/').replace(/\/$/, '');
    const hit = texts.filter((f) => (p === 'bare' ? f.includes('/.claude/skills/') : [f, f.replace(/^(?:payload|modules\/[^/]+\/payload)\//, '')].some((x) => x === want || x.startsWith(want + '/'))));
    for (const f of hit) writeFileSync(join(into, f), f.endsWith('SKILL.md') ? (/^---\n[\s\S]*?\n---\n/.exec(read(join(into, f)).replace(/\r\n/g, '\n'))?.[0] ?? '') : '');
    if (p === 'bare' || !hit.length) left.push(p);
  }
  return { root: into, left };
}
