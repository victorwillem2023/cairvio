import { rmSync } from 'node:fs';
import { BROUGHT, COLOURS, FIRST_TEAM, here, HOW, isHelper, isKnown, KNOWN, wordsOf, type Helper, type Member, type Team, type Words } from '../shared/roles';
import { isTaken, isThere, MOST_ASK, MOST_ASKS, MOST_DOES, MOST_NAME, MOST_TALKS, MOST_TEAM, TEAM_FILE, type TeamChange } from '../shared/team';
import { myAgents, placeOf, printAgent, readAgent, readPlace, writePlace, type Kept, type Place } from './agent-files';
import { git } from './changes';
import { at, read, write } from './pages';
import { flat } from './rounds';
import { wroteParts } from './partpages';

// Reads and writes the team in the project, so it goes along with it to somebody else. Who is in it stands here; what each one is stands in a file of its own.

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const keys = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 80))].slice(0, 300);
const words = (v: unknown, most: number) => (typeof v === 'string' ? flat(v).slice(0, most) : '');
function memberOf(v: unknown): Member | null {
  if (!isObject(v) || !isHelper(v.id)) return null;
  // longer than the window lets somebody write is fine: it is theirs
  const name = words(v.name, 80), does = words(v.does, 1000), how = HOW.find((h) => h === v.how);
  if (!isKnown(v.id) && !name) return null;
  const where = v.where === 'project' || v.where === 'mine' ? { where: v.where } as const : {};
  return { id: v.id, ...(name ? { name } : {}), ...(does ? { does } : {}), ...where, after: keys(v.after), ...(how ? { how } : {}), ...(v.id === 'maker' ? {} : { ...(v.paused === true ? { paused: true as const } : {}), ...(v.gone === true ? { gone: true as const } : {}) }) };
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
/** What stands in the file of an agent now. */
const keptOf = (project: string, m: Member): Kept | null => { try { const t = m.where && readPlace(placeOf(project, m.id, m.where)); return t ? readAgent(t) : null; } catch { return null; /* it can't be read, and then nobody can be asked to be that */ } };
/** The members with their words. One whose file is gone is gone too, and one for all projects of the person comes along by itself. */
function whole(project: string, team: Team): Team {
  const mine = myAgents();
  const all = team.map((m): Member => {
    if (!m.where || m.gone) return m;
    const kept = m.where === 'mine' ? mine.get(m.id) : keptOf(project, m);
    // one that Cairvio brings is there without a file too
    if (!kept) { const { name: _, does: _d, where: _w, ...plain } = m; return isKnown(m.id) ? plain : { ...m, gone: true, lost: true }; }
    return { ...m, ...kept };
  });
  return [...all, ...[...mine].filter(([id]) => !team.some((m) => m.id === id)).map(([id, kept]): Member => ({ id: id as Helper, ...kept, where: 'mine', after: [] }))];
}
/** The team as it is now. Without a file everybody that Cairvio brings is there. */
export const readTeam = (project: string): Team => whole(project, readDoc(project).team);

/** How many sounds git knows in this folder, with what isn't committed yet. */
export async function soundsIn(project: string): Promise<number> {
  const all = await git(project, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...['ogg', 'wav', 'mp3', 'flac', 'opus'].map((e) => `:(icase)*.${e}`)]).catch(() => '');
  return new Set(all.split('\0').filter(Boolean)).size;
}

/** One file of an agent before and after a change. */
interface Wrote { place: Place; was: string | null; now: string | null }
/** What was there before the last change here, and what that change wrote. */
const before = new Map<string, { was: Team; now: string; files: Wrote[]; nth: number }>();
let count = 0;
/** What stands in a file of its own isn't kept twice, but the name is: for what it said before, once its file is gone. */
const bare = ({ id, name, does, where, after, how, paused, gone }: Member) => ({ id, ...(name ? { name } : {}), ...(does && !where ? { does } : {}), ...(where ? { where } : {}), after, ...(how ? { how } : {}), ...(paused ? { paused } : {}), ...(gone ? { gone } : {}) });
const print = ({ team, odd, more }: Doc) => `${JSON.stringify({ ...more, agents: [...team.map(bare), ...odd] }, null, 2)}\n`;
/** The number of the last change here, while nothing came after it. */
export const canGoBack = (project: string) => { const b = before.get(project); return b && b.now === print(readDoc(project)) && b.files.every((f) => readPlace(f.place) === f.now) ? b.nth : undefined; };
export const forgetTeam = (project: string) => { before.delete(project); };

const nameFor = (team: Team, v: unknown, but?: Helper) => {
  const name = words(v, MOST_NAME + 1);
  if (!name) throw Error('Give it a name first.');
  if (name.length > MOST_NAME) throw Error(`Keep the name under ${MOST_NAME} letters.`);
  // the maker can be called Creator: that word calls it already
  if (isTaken(name) && !(but && isKnown(but) && [but, BROUGHT[but].name.toLowerCase(), ...BROUGHT[but].also].includes(name.toLowerCase()))) throw Error(`“${name}” already calls somebody that Cairvio brings. Pick another name.`);
  if (isThere(team.filter((m) => m.id !== but), name)) throw Error(`There is a “${name}” in your team already.`);
  return name;
};
function wordsFor(team: Team, w: Partial<Words>, had: Words | null, id?: Helper): Words {
  const line = (v: unknown, most: number) => words(typeof v === 'string' ? v.replace(/^[\s#`-]+/, '') : v, most) /* a heading or a list would cut the page in two */, does = line(w.does ?? had?.does, MOST_DOES), talks = line(w.talks ?? had?.talks, MOST_TALKS), asks = (w.asks ?? had?.asks ?? []).map((a) => words(a, MOST_ASK)).filter(Boolean).slice(0, MOST_ASKS);
  if (!does) throw Error('Say in a few words what it does.');
  return { name: w.name === undefined && had ? had.name : nameFor(team, w.name, id), does, ...(talks ? { talks } : {}), ...(asks.length ? { asks } : {}) };
}
/** Claude Code has these itself, and one with the same name would take their place. */
const CLAUDES = new Set(['explore', 'plan', 'general-purpose', 'claude', 'statusline-setup']);
/** A key that no one has or had, or old words would get a new name. A file with that name can be of somebody else. */
function idFor(project: string, team: Team, name: string): Member['id'] {
  const base = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'agent';
  for (let n = 1; ; n++) { const id = `own-${base}${n > 1 ? `-${n}` : ''}` as const; if (!team.some((m) => m.id === id) && !CLAUDES.has(base + (n > 1 ? `-${n}` : '')) && (['project', 'mine'] as const).every((w) => readPlace(placeOf(project, id, w)) === null)) return id; }
}
const colourFor = (team: Team) => { const used = here(team).map((m) => m.colour); return COLOURS.find((c) => !used.includes(c)) ?? COLOURS[here(team).length % COLOURS.length]!; };
interface Changed { team: Team; files: Wrote[] }
function changedTeam(project: string, team: Team, c: Exclude<TeamChange, { back: number }>): Changed {
  const only = (t: Team): Changed => ({ team: t, files: [] });
  const file = (m: Member, now: string | null, where = m.where!): Wrote => { const place = placeOf(project, m.id, where); return { place, was: readPlace(place), now }; };
  const kept = (m: Member): Wrote => { const f = file(m, null); return { ...f, now: printAgent(m.id, m as Kept, f.was) }; };
  if ('add' in c || 'own' in c) {
    if (here(team).length >= MOST_TEAM) throw Error(`A team has at most ${MOST_TEAM} agents. Take somebody out first.`);
    if ('own' in c) {
      const w = wordsFor(team, c.own, null), after = keys(c.own.after), m: Member = { id: idFor(project, team, w.name), ...w, colour: colourFor(team), where: c.own.mine ? 'mine' : 'project', after };
      return { team: [...team.map((x) => ({ ...x, after: x.after.filter((k) => !after.includes(k)) })), m], files: [kept(m)] };
    }
    if (!KNOWN.includes(c.add)) throw Error('Nobody here has that name.');
    const { gone: _, ...back } = team.find((m) => m.id === c.add) ?? { id: c.add, after: [] };
    return only([...team.filter((m) => m.id !== c.add), back]);
  }
  const id = 'out' in c ? c.out : 'part' in c ? c.by : 'pause' in c ? c.pause : 'mine' in c ? c.of : 'plain' in c ? c.plain : c.set, m = here(team).find((x) => x.id === id);
  if (!m) throw Error('That agent isn’t in your team anymore.');
  const now = (to: Member) => team.map((x) => (x.id === id ? to : x));
  if ('out' in c) {
    if (id === 'maker') throw Error('The maker stays: it answers when you call nobody in particular.');
    // one of Cairvio keeps its words for when it comes back, and one for all projects stays in the others
    return { team: now({ ...m, after: [], gone: true }), files: !isKnown(id) && m.where && (m.where === 'project' || c.everywhere) ? [file(m, null)] : [] };
  }
  if ('pause' in c) {
    if (id === 'maker') throw Error('The maker can’t be paused: it answers when you call nobody in particular.');
    const { paused: _, ...rest } = m;
    return only(now(c.on ? { ...rest, paused: true } : rest));
  }
  if ('mine' in c) {
    if (isKnown(id)) throw Error('Cairvio brings this one to every project already.');
    const to = { ...m, ...wordsOf(id, false, team), colour: m.colour ?? colourFor(team), where: c.mine ? 'mine' as const : 'project' as const };
    if (m.where === to.where) return only(team);
    const was = m.where ? file(m, null) : null, next = file(to, null);
    // what somebody else wrote in the file goes along
    return { team: now(to), files: [{ ...next, now: printAgent(id, to, was?.was ?? null) }, ...(was ? [was] : [])] };
  }
  if ('plain' in c) { if (!isKnown(id)) return only(team); const { name: _, does: _d, talks: _t, asks: _a, colour: _c, where, ...rest } = m; return { team: now(rest), files: where ? [file(m, null)] : [] }; }
  // a part has one agent that looks after it
  if ('part' in c) { const [key] = keys([c.part]); return only(key ? team.map((x) => { const rest = x.after.filter((k) => k !== key); return { ...x, after: x.id === id && c.on ? [...rest, key] : x.id === id || c.on ? rest : x.after }; }) : team); }
  const { how: had, ...rest } = m, how = c.how === undefined ? had : HOW.find((h) => h === c.how), next: Member = { ...rest, ...(how ? { how } : {}) };
  if ([c.name, c.does, c.talks, c.asks].every((v) => v === undefined)) return only(now(next));
  const { talks: _t, asks: _a, ...more } = next, to: Member = { ...more, ...wordsFor(team, c, wordsOf(id, false, team), id), where: m.where ?? 'project', ...(isKnown(id) ? {} : { colour: m.colour ?? colourFor(team) }) };
  return { team: now(to), files: [kept(to)] };
}
const put = ({ place }: Wrote, text: string | null) => { if (text === null) rmSync(at(place.root, place.path), { force: true }); else writePlace(place, text); };
/** What the project has to know. An agent whose file isn't on this computer can be on that of somebody else, and one of the person comes along by itself. */
const noted = (team: Team, was: Team): Team => team.flatMap((m) => { const had = was.find((x) => x.id === m.id); return m.gone && had && !had.gone && had.where && m.lost ? [had] : m.where === 'mine' && !had && !m.after.length && !m.how && !m.paused && !m.gone ? [] : [m]; });
/** Changes the team, and writes it in the project. */
export function changeTeam(project: string, c: TeamChange): Team {
  const doc = readDoc(project), undo = before.get(project);
  if ('back' in c && canGoBack(project) !== c.back) throw Error('Your team was changed after that, so it stays as it is now.');
  // somebody who was added a moment ago can have said something already, so the name stays known
  const { team, files }: Changed = 'back' in c ? { team: [...undo!.was, ...doc.team.filter((m) => !isKnown(m.id) && !undo!.was.some((x) => x.id === m.id)).map((m) => ({ ...m, after: [], gone: true as const }))], files: undo!.files.map((f) => ({ place: f.place, was: f.now, now: f.was })) } : changedTeam(project, whole(project, doc.team), c);
  const now = print({ ...doc, team: 'back' in c ? team : noted(team, doc.team) });
  for (const f of files) put(f, f.now);
  try { write(project, TEAM_FILE, now); } catch (e) { for (const f of files) put(f, f.was); throw e; }
  wroteParts.add(project, [TEAM_FILE, ...files.flatMap((f) => (f.place.root === project ? [f.place.path] : []))]);
  if ('back' in c) before.delete(project); else before.set(project, { was: doc.team, now, files: files.map((f) => ({ ...f, now: f.now === null ? null : readPlace(f.place) })), nth: ++count });
  return readTeam(project);
}
