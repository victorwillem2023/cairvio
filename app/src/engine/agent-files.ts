import { mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { COLOURS, type Colour, type Words } from '../shared/roles';
import { lf, pageOf, part, partsOf, read, write } from './pages';
import { flat } from './rounds';

// The words of an agent stand where Claude Code keeps its own agents: `.claude/agents` of the project, or of the person for all projects.
// So Claude Code can call them too, and whoever writes in such a file changes the agent in Cairvio. It may read there and nothing more.

const FOLDER = 'agents', FRONT = /^---\n([\s\S]*?)\n---\n?/, TALKS = 'How you talk', ASKS = 'What you always want to know';
/** In the front of a file: this one belongs to the team, and isn't an agent that somebody made for something else. */
const OURS = 'cairvio: team';
export interface Place { root: string; path: string }
/** The folder of Claude Code itself. */
export const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const slugOf = (id: string) => id.replace(/^own-/, '');
export const placeOf = (project: string, id: string, where: 'project' | 'mine'): Place => (where === 'mine' ? { root: claudeHome(), path: `${FOLDER}/${slugOf(id)}.md` } : { root: project, path: `.claude/${FOLDER}/${slugOf(id)}.md` });
export type Kept = Words & { colour?: Colour };

export const readPlace = ({ root, path }: Place): string | null => { try { return read(root, path); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; } };
export function writePlace({ root, path }: Place, text: string) { mkdirSync(root, { recursive: true }); write(root, path, text); }

const short = (t: string, most: number) => flat(t).slice(0, most);
/** Null: it isn't one of the team, or nothing in it says what it does. */
export function readAgent(text: string): Kept | null {
  const page = lf(text), front = FRONT.exec(page)?.[1];
  if (!front?.split('\n').some((l) => l.trim() === OURS)) return null;
  const parts = partsOf(page.replace(FRONT, '')), colour = COLOURS.find((c) => c === /^color:\s*["']?(\w+)/m.exec(front)?.[1]);
  // the first part has the name as its title, and then what it does
  const [, title = '', body = ''] = /^#\s+(.+)\n([\s\S]*)$/.exec(`${parts[0]!.body}\n`) ?? [];
  const name = short(title, 80), does = short(body, 1000), talks = short(part(parts, TALKS), 500), asks = part(parts, ASKS).split('\n').flatMap((l) => { const a = short(l.replace(/^\s*[-*]\s*/, ''), 200); return a ? [a] : []; }).slice(0, 8);
  return name && does ? { name, does, ...(talks ? { talks } : {}), ...(asks.length ? { asks } : {}), ...(colour ? { colour } : {}) } : null;
}
/** The page of an agent. What somebody else wrote in `was` stays: other lines at the top, and other headings. */
export function printAgent(id: string, { name, does, talks, asks, colour }: Kept, was: string | null): string {
  const page = was === null ? '' : lf(was), front = FRONT.exec(page)?.[1], first = flat(does).split(/(?<=[.!?])\s/)[0]!;
  const lines: [string, string][] = [['name', slugOf(id)], ['description', JSON.stringify(`${name}. ${first} Only when the person asks for ${name} by name.`)], ...(colour ? [['color', colour] as [string, string]] : [])];
  let top = front ?? `tools: Read, Grep, Glob\n${OURS}`;
  for (const [key, v] of lines.toReversed()) { const at = new RegExp(`^${key}:.*$`, 'm'); top = at.test(top) ? top.replace(at, () => `${key}: ${v}`) : `${key}: ${v}\n${top}`; }
  const ours = [TALKS, ASKS].map((h) => h.toLowerCase()), rest = partsOf(page.replace(FRONT, '')).filter((p) => p.head && !ours.includes(p.head.toLowerCase()));
  return `---\n${top}\n---\n\n${pageOf([{ head: '', body: `# ${name}\n\n${does}` }, ...(talks ? [{ head: TALKS, body: talks }] : []), ...(asks?.length ? [{ head: ASKS, body: asks.map((a) => `- ${a}`).join('\n') }] : []), ...rest])}`;
}
/** The agents that this person has for all their projects, by id. */
export function myAgents(): Map<string, Kept> {
  const root = claudeHome(), all = new Map<string, Kept>();
  let files: string[];
  try { files = readdirSync(join(root, FOLDER)); } catch { return all; }
  for (const f of files.sort()) {
    const slug = /^([a-z0-9-]{1,40})\.md$/.exec(f)?.[1];
    if (!slug) continue;
    // one that can't be read doesn't take the whole team along
    try { const a = readAgent(readPlace({ root, path: `${FOLDER}/${f}` }) ?? ''); if (a) all.set(`own-${slug}`, a); } catch { /* it isn't in the team then */ }
  }
  return all;
}
