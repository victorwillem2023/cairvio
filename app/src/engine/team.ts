import { FIRST_TEAM, HOW, isHelper, isKnown, KNOWN, type Member, type Team } from '../shared/roles';
import { isThere, MOST_DOES, MOST_NAME, MOST_TEAM, TEAM_FILE, type TeamChange } from '../shared/team';
import { git } from './changes';
import { read, write } from './pages';
import { flat } from './rounds';
import { wroteParts } from './partpages';

// Reads and writes the team in the project, so it goes along with it to somebody else.

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const keys = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 80))].slice(0, 300);
const words = (v: unknown, most: number) => (typeof v === 'string' ? flat(v).slice(0, most) : '');
function memberOf(v: unknown): Member[] {
  if (!isObject(v) || !isHelper(v.id)) return [];
  const name = words(v.name, MOST_NAME), does = words(v.does, MOST_DOES), how = HOW.find((h) => h === v.how);
  if (!isKnown(v.id) && !name) return [];
  return [{ id: v.id, ...(isKnown(v.id) ? {} : { name, does }), after: keys(v.after), ...(how ? { how } : {}), ...(v.gone === true && v.id !== 'maker' ? { gone: true as const } : {}) }];
}
/** The team as it stands in the project. Without a file everybody is there. */
export function readTeam(project: string): Team {
  const kept = read(project, TEAM_FILE);
  if (kept === null) return FIRST_TEAM;
  let doc: unknown;
  try { doc = JSON.parse(kept.replace(/^\uFEFF/, '')); } catch { /* said below */ }
  if (!isObject(doc) || !Array.isArray(doc.agents)) throw Error(`Cairvio can’t read your team in ${TEAM_FILE}. Ask your agent to look at it.`);
  const seen = new Set<string>(), team = doc.agents.flatMap(memberOf).filter((m) => !seen.has(m.id) && seen.add(m.id));
  return team.some((m) => m.id === 'maker') ? team : [{ id: 'maker', after: [] }, ...team];
}

/** How many sounds git knows in this folder, with what isn't committed yet. */
export async function soundsIn(project: string): Promise<number> {
  const all = await git(project, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...['ogg', 'wav', 'mp3', 'flac', 'opus'].map((e) => `:(icase)*.${e}`)]).catch(() => '');
  return new Set(all.split('\0').filter(Boolean)).size;
}

/** What was there before the last change here, and what that change wrote. */
const before = new Map<string, { was: Team; now: string }>();
const print = (team: Team) => `${JSON.stringify({ agents: team }, null, 2)}\n`;
export const canGoBack = (project: string) => { const b = before.get(project); return b !== undefined && b.now === print(readTeam(project)); };
export const forgetTeam = (project: string) => { before.delete(project); };

const nameFor = (team: Team, v: unknown, but?: string) => {
  const name = words(v, MOST_NAME + 1);
  if (!name) throw Error('Give it a name first.');
  if (name.length > MOST_NAME) throw Error(`Keep the name under ${MOST_NAME} letters.`);
  if (isThere(team.filter((m) => m.id !== but), name)) throw Error(`There is a “${name}” in your team already.`);
  return name;
};
const doesFor = (v: unknown) => { const does = words(v, MOST_DOES); if (!does) throw Error('Say in a few words what it does.'); return does; };
/** A key that no one has or had, or old words would get a new name. */
function idFor(team: Team, name: string): Member['id'] {
  const base = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'agent';
  for (let n = 1; ; n++) { const id = `own-${base}${n > 1 ? `-${n}` : ''}` as const; if (!team.some((m) => m.id === id)) return id; }
}
function changedTeam(team: Team, c: Exclude<TeamChange, { back: true }>): Team {
  if ('add' in c || 'own' in c) {
    if (team.filter((m) => !m.gone).length >= MOST_TEAM) throw Error(`A team has at most ${MOST_TEAM} agents. Take somebody out first.`);
    if ('own' in c) { const name = nameFor(team, c.own.name); const after = keys(c.own.after); return [...team.map((m) => ({ ...m, after: m.after.filter((k) => !after.includes(k)) })), { id: idFor(team, name), name, does: doesFor(c.own.does), after }]; }
    if (!KNOWN.includes(c.add)) throw Error('Nobody here has that name.');
    return [...team.filter((m) => m.id !== c.add), { ...(team.find((m) => m.id === c.add) ?? { after: [] }), id: c.add }].map((m) => { if (m.id !== c.add) return m; const { gone: _, ...rest } = m as Member; return rest; });
  }
  const id = 'out' in c ? c.out : c.set;
  if (!team.some((m) => m.id === id && !m.gone)) throw Error('That agent isn’t in your team anymore.');
  if ('out' in c) {
    if (id === 'maker') throw Error('The maker stays: it answers when you call nobody in particular.');
    return team.map((m) => (m.id === id ? { ...m, after: [], gone: true } : m));
  }
  const after = c.after && keys(c.after);
  return team.map((m) => {
    // a part has one agent that looks after it
    if (m.id !== id) return after ? { ...m, after: m.after.filter((k) => !after.includes(k)) } : m;
    const { how: had, ...rest } = m, how = c.how === undefined ? had : HOW.find((h) => h === c.how);
    return { ...rest, ...(after ? { after } : {}), ...(how ? { how } : {}), ...(!isKnown(id) && c.name !== undefined ? { name: nameFor(team, c.name, id) } : {}), ...(!isKnown(id) && c.does !== undefined ? { does: doesFor(c.does) } : {}) };
  });
}
/** Changes the team, and writes it in the project. */
export function changeTeam(project: string, c: TeamChange): Team {
  const was = readTeam(project), undo = before.get(project);
  if ('back' in c && !canGoBack(project)) throw Error('Your team was changed somewhere else just now. It stands here as it is now.');
  const now = 'back' in c ? undo!.was : changedTeam(was, c);
  write(project, TEAM_FILE, print(now));
  wroteParts.add(project, [TEAM_FILE]);
  if ('back' in c) before.delete(project); else before.set(project, { was, now: print(now) });
  return now;
}
