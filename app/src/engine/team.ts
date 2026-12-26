import { FIRST_TEAM, HOW, isHelper, isKnown, KNOWN, type Member, type Team } from '../shared/roles';
import { isTaken, isThere, MOST_DOES, MOST_NAME, MOST_TEAM, TEAM_FILE, type TeamChange } from '../shared/team';
import { git } from './changes';
import { read, write } from './pages';
import { flat } from './rounds';
import { wroteParts } from './partpages';

// Reads and writes the team in the project, so it goes along with it to somebody else.

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const keys = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 80))].slice(0, 300);
const words = (v: unknown, most: number) => (typeof v === 'string' ? flat(v).slice(0, most) : '');
function memberOf(v: unknown): Member | null {
  if (!isObject(v) || !isHelper(v.id)) return null;
  // longer than the window lets somebody write is fine: it is theirs
  const name = words(v.name, 80), does = words(v.does, 1000), how = HOW.find((h) => h === v.how);
  if (!isKnown(v.id) && !name) return null;
  return { id: v.id, ...(isKnown(v.id) ? {} : { name, does }), after: keys(v.after), ...(how ? { how } : {}), ...(v.gone === true && v.id !== 'maker' ? { gone: true as const } : {}) };
}
interface Doc { team: Team; /** What Cairvio can't read in it. It stays in the file. */ odd: unknown[]; more: Loose }
function readDoc(project: string): Doc {
  const kept = read(project, TEAM_FILE);
  if (kept === null) return { team: FIRST_TEAM, odd: [], more: {} };
  let doc: unknown;
  try { doc = JSON.parse(kept.replace(/^\uFEFF/, '')); } catch { /* said below */ }
  if (!isObject(doc) || !Array.isArray(doc.agents)) throw Error(`Cairvio can’t read your team in ${TEAM_FILE}. Ask your agent to look at it.`);
  const { agents, ...more } = doc, team: Member[] = [], odd: unknown[] = [];
  for (const a of agents as unknown[]) { const m = memberOf(a); if (m && !team.some((x) => x.id === m.id)) team.push(m); else odd.push(a); }
  return { team: team.some((m) => m.id === 'maker') ? team : [{ id: 'maker', after: [] }, ...team], odd, more };
}
/** The team as it stands in the project. Without a file everybody is there. */
export const readTeam = (project: string): Team => readDoc(project).team;

/** How many sounds git knows in this folder, with what isn't committed yet. */
export async function soundsIn(project: string): Promise<number> {
  const all = await git(project, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...['ogg', 'wav', 'mp3', 'flac', 'opus'].map((e) => `:(icase)*.${e}`)]).catch(() => '');
  return new Set(all.split('\0').filter(Boolean)).size;
}

/** What was there before the last change here, and what that change wrote. */
const before = new Map<string, { was: Team; now: string; nth: number }>();
let count = 0;
const print = ({ team, odd, more }: Doc) => `${JSON.stringify({ ...more, agents: [...team, ...odd] }, null, 2)}\n`;
/** The number of the last change here, while nothing came after it. */
export const canGoBack = (project: string) => { const b = before.get(project); return b && b.now === print(readDoc(project)) ? b.nth : undefined; };
export const forgetTeam = (project: string) => { before.delete(project); };

const nameFor = (team: Team, v: unknown, but?: string) => {
  const name = words(v, MOST_NAME + 1);
  if (!name) throw Error('Give it a name first.');
  if (name.length > MOST_NAME) throw Error(`Keep the name under ${MOST_NAME} letters.`);
  if (isTaken(name)) throw Error(`“${name}” already calls somebody that Cairvio brings. Pick another name.`);
  if (isThere(team.filter((m) => m.id !== but), name)) throw Error(`There is a “${name}” in your team already.`);
  return name;
};
const doesFor = (v: unknown) => { const does = words(v, MOST_DOES); if (!does) throw Error('Say in a few words what it does.'); return does; };
/** A key that no one has or had, or old words would get a new name. */
function idFor(team: Team, name: string): Member['id'] {
  const base = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'agent';
  for (let n = 1; ; n++) { const id = `own-${base}${n > 1 ? `-${n}` : ''}` as const; if (!team.some((m) => m.id === id)) return id; }
}
function changedTeam(team: Team, c: Exclude<TeamChange, { back: number }>): Team {
  if ('add' in c || 'own' in c) {
    if (team.filter((m) => !m.gone).length >= MOST_TEAM) throw Error(`A team has at most ${MOST_TEAM} agents. Take somebody out first.`);
    if ('own' in c) { const name = nameFor(team, c.own.name); const after = keys(c.own.after); return [...team.map((m) => ({ ...m, after: m.after.filter((k) => !after.includes(k)) })), { id: idFor(team, name), name, does: doesFor(c.own.does), after }]; }
    if (!KNOWN.includes(c.add)) throw Error('Nobody here has that name.');
    return [...team.filter((m) => m.id !== c.add), { ...(team.find((m) => m.id === c.add) ?? { after: [] }), id: c.add }].map((m) => { if (m.id !== c.add) return m; const { gone: _, ...rest } = m as Member; return rest; });
  }
  const id = 'out' in c ? c.out : 'part' in c ? c.by : c.set;
  if (!team.some((m) => m.id === id && !m.gone)) throw Error('That agent isn’t in your team anymore.');
  if ('out' in c) {
    if (id === 'maker') throw Error('The maker stays: it answers when you call nobody in particular.');
    return team.map((m) => (m.id === id ? { ...m, after: [], gone: true } : m));
  }
  // a part has one agent that looks after it
  if ('part' in c) { const [key] = keys([c.part]); return key ? team.map((m) => { const rest = m.after.filter((k) => k !== key); return { ...m, after: m.id === id && c.on ? [...rest, key] : m.id === id || c.on ? rest : m.after }; }) : team; }
  return team.map((m) => {
    if (m.id !== id) return m;
    const { how: had, ...rest } = m, how = c.how === undefined ? had : HOW.find((h) => h === c.how);
    return { ...rest, ...(how ? { how } : {}), ...(!isKnown(id) && c.name !== undefined ? { name: nameFor(team, c.name, id) } : {}), ...(!isKnown(id) && c.does !== undefined ? { does: doesFor(c.does) } : {}) };
  });
}
/** Changes the team, and writes it in the project. */
export function changeTeam(project: string, c: TeamChange): Team {
  const doc = readDoc(project), undo = before.get(project);
  if ('back' in c && canGoBack(project) !== c.back) throw Error('Your team was changed after that, so it stays as it is now.');
  // somebody who was added a moment ago can have said something already, so the name stays known
  const team = 'back' in c ? [...undo!.was, ...doc.team.filter((m) => !isKnown(m.id) && !undo!.was.some((x) => x.id === m.id)).map((m) => ({ ...m, after: [], gone: true as const }))] : changedTeam(doc.team, c), now = print({ ...doc, team });
  write(project, TEAM_FILE, now);
  wroteParts.add(project, [TEAM_FILE]);
  if ('back' in c) before.delete(project); else before.set(project, { was: doc.team, now, nth: ++count });
  return team;
}
