import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Asked, Drawing, LikedLine, LikedPick, Likes, LikeKind, Shape } from '../shared/types';
import { holdsKey } from './scripts';

// What this person likes, over all their projects: which drawings they picked and turned down, what they pointed at, and what they said about it. It
// stands in the program's own folder and never in a project, so it can't come along when one goes public. Only the person's own words count as a wish:
// a name or idea of a drawing is an agent's, and it is passed on as such.

/** The file an agent writes in when the person said what they like, in the folder of its session. */
export const HEARD_FILE = 'liked.json';
/** The file with what matters for this work, in that same folder. */
export const LIKES_FILE = 'likes.txt';
const MOST_LINES = 100, MOST_PICKS = 120, MOST_GONE = 300, MOST_SAID = 8, MOST_NOT = 12;
const LONGEST = 240, LARGE = 20_000;
const KINDS: LikeKind[] = ['all', 'screen', 'picture', 'scene', 'sprite', 'video', 'music'];
const CALLED: Record<LikeKind, string> = { all: 'everything', screen: 'screens', picture: 'pictures', scene: '3D scenes', sprite: 'sprites', video: 'videos', music: 'music' };

export const kindOf = (shape: Shape): LikeKind => (shape === 'post' || shape === 'story' || shape === 'banner' || shape === 'own' ? 'picture' : shape);
const isKind = (v: unknown): v is LikeKind => KINDS.includes(v as LikeKind);
const line = (t: unknown, most = LONGEST) => (typeof t === 'string' ? t.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most).trim() : '');
const same = (t: string) => line(t).toLowerCase();
const markOf = (t: string) => createHash('sha256').update(same(t)).digest('hex').slice(0, 16);

interface Saved extends Likes { /** Marks of what was thrown away, so it isn't picked up again. */ gone: string[] }
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((t) => typeof t === 'string');
const rows = (v: unknown) => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null) : []);
const way = (v: unknown) => { const r = rows([v])[0], name = line(r?.name, 80), why = line(r?.why); return name ? { name, idea: line(r?.idea), ...(why ? { why } : {}) } : null; };

/** One thing they asked for: their words, and apart from those the part they pointed at and what came with an example. */
const ask = (a: Asked): Asked[] => { const text = line(a.text), part = line(a.part, 80), shown = line(a.shown); return text && !holdsKey(`${text}\n${shown}`) ? [{ text, ...(part ? { part } : {}), ...(shown ? { shown } : {}) }] : []; };

/** What is damaged is left out, so one bad line never costs the rest. */
export function readLikes(text: string): Saved {
  const k = JSON.parse(text) as Partial<Record<keyof Saved, unknown>> | null;
  return {
    lines: rows(k?.lines).flatMap((l): LikedLine[] => (typeof l.id === 'string' && line(l.text) ? [{ id: l.id, at: Number(l.at) || 0, text: line(l.text), about: isKind(l.about) ? l.about : 'all', ...(line(l.heard) ? { heard: line(l.heard, 80) } : {}) }] : [])),
    picks: rows(k?.picks).flatMap((p): LikedPick[] => {
      const picked = (Array.isArray(p.picked) ? p.picked : []).flatMap((n) => way(n) ?? []), not = (Array.isArray(p.not) ? p.not : []).flatMap((n) => way(n) ?? []);
      return typeof p.id === 'string' && typeof p.project === 'string' && isKind(p.about) && (picked.length || not.length || rows(p.said).length) ? [{ id: p.id, at: Number(p.at) || 0, project: p.project, name: line(p.name, 80), about: p.about, picked, not, said: rows(p.said).flatMap((a) => ask(a as unknown as Asked)) }] : [];
    }),
    gone: texts(k?.gone) ? k.gone : [],
  };
}

/** Adds what a backup has and isn't here. What was thrown away here stays away. */
export function withLikes(here: Saved, back: Saved): Saved {
  // the newest stand last, and a list that is full loses its first ones
  const gone = [...back.gone.filter((g) => !here.gone.includes(g)), ...here.gone];
  return {
    lines: [...here.lines, ...back.lines.filter((l) => !gone.includes(markOf(l.text)) && !here.lines.some((h) => h.id === l.id || same(h.text) === same(l.text)))].slice(0, MOST_LINES),
    picks: [...here.picks, ...back.picks.filter((p) => !gone.includes(p.id) && !here.picks.some((h) => h.id === p.id))].slice(0, MOST_PICKS), gone,
  };
}

/** The round where the person chose between versions, and what they asked for on the way from there to this one. */
function wayTo(d: Drawing, version: string) {
  const said: Asked[] = [], seen = new Set<string>();
  let round = d.rounds.find((r) => r.versions.some((v) => v.id === version)), at = version;
  while (round?.from && !seen.has(round.id)) {
    seen.add(round.id);
    said.unshift(...(round.said ?? []));
    if (round.three) break;
    at = round.from;
    round = d.rounds.find((r) => r.versions.some((v) => v.id === at));
  }
  return { round, at, said };
}

/** Words that say what a piece of work is about, to find what was liked in work like it. */
const wordsOf = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

export class LikesShelf {
  constructor(private readonly file: string, private readonly now: () => number = Date.now) {}
  /** For a change: a file that can't be read now stops it, so it is never written over. A damaged one is set aside. */
  private get(): Saved {
    let text: string;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { lines: [], picks: [], gone: [] };
      throw Error('What you like can’t be read right now. Try again in a moment.');
    }
    try { return readLikes(text); } catch { renameSync(this.file, `${this.file}.unreadable`); return { lines: [], picks: [], gone: [] }; }
  }
  private look(): Saved { try { return this.get(); } catch { return { lines: [], picks: [], gone: [] }; } }
  private keep(k: Saved) {
    mkdirSync(dirname(this.file), { recursive: true });
    const text = JSON.stringify({ lines: k.lines.slice(0, MOST_LINES), picks: k.picks.slice(0, MOST_PICKS), gone: k.gone.slice(-MOST_GONE) }, null, 2);
    writeFileSync(`${this.file}.next`, text);
    renameSync(`${this.file}.next`, this.file);
  }
  /** Adds what a backup has and isn't here, in one step, so nothing kept meanwhile is lost. A damaged one, here or there, changes nothing. */
  merge(text: string) {
    let next: Saved;
    const here = existsSync(this.file) ? readFileSync(this.file, 'utf8') : '{}';
    try { next = withLikes(readLikes(here), readLikes(text)); } catch { return; }
    this.keep(next);
  }
  /** The newest first. */
  list(): Likes { const { lines, picks } = this.look(); return { lines, picks }; }

  /** The person says it themselves, on the page. */
  add(text: string) {
    const k = this.get(), said = line(text);
    if (!said) throw Error('Say what you like first.');
    if (holdsKey(said)) throw Error('This looks like a password or a key, so it isn’t kept.');
    this.keep({ ...k, gone: k.gone.filter((g) => g !== markOf(said)), lines: [{ id: randomUUID(), at: this.now(), text: said, about: 'all' }, ...k.lines.filter((l) => same(l.text) !== same(said))] });
  }
  change(id: string, text: string, about: unknown) {
    const k = this.get(), said = line(text);
    if (!said) throw Error('Say what you like first.');
    if (holdsKey(said)) throw Error('This looks like a password or a key, so it isn’t kept.');
    // the old words may still stand in the talk they came from
    const old = k.lines.find((l) => l.id === id);
    this.keep({ ...k, gone: old && same(old.text) !== same(said) ? [...k.gone, markOf(old.text)] : k.gone, lines: k.lines.map((l) => (l.id === id ? { ...l, text: said, about: isKind(about) ? about : l.about } : l)) });
  }
  /** Why they picked it, or why they turned that one down. */
  why(id: string, name: string, why: string) {
    const k = this.get(), said = line(why);
    if (holdsKey(said)) throw Error('This looks like a password or a key, so it isn’t kept.');
    const set = <T extends { name: string; why?: string }>(w: T): T => { if (w.name !== name) return w; const { why: _why, ...rest } = w; return { ...rest, ...(said ? { why: said } : {}) } as T; };
    this.keep({ ...k, picks: k.picks.map((p) => (p.id === id ? { ...p, picked: p.picked.map(set), not: p.not.map(set) } : p)) });
  }
  /** Throws a line or a pick away, or with `said` one thing they asked for on the way to it. */
  drop(id: string, said?: string) {
    const k = this.get(), old = k.lines.find((l) => l.id === id);
    if (said !== undefined) {
      const picks = k.picks.map((p) => (p.id === id ? { ...p, said: p.said.filter((a) => a.text !== said) } : p)), empty = picks.filter((p) => !p.picked.length && !p.not.length && !p.said.length).map((p) => p.id);
      this.keep({ ...k, picks: picks.filter((p) => !empty.includes(p.id)), gone: [...k.gone, markOf(`${id} ${said}`), ...empty] });
      return;
    }
    this.keep({ lines: k.lines.filter((l) => l.id !== id), picks: k.picks.filter((p) => p.id !== id), gone: [...k.gone, old ? markOf(old.text) : id] });
  }

  /** They go on with this version: it is built, saved or made their style. A memory that can't be written never holds that up. */
  picked(d: Drawing, version: string) {
    const { round, at, said } = wayTo(d, version), v = round?.versions.find((x) => x.id === at);
    if (!round || !v) return;
    // a copy of a screen they had says nothing about a choice, only what they changed in it does
    if (!round.three && !said.length) return;
    this.write(d, (was, gone) => {
      const not = [...was.not, ...(round.three ? round.versions.filter((x) => x.id !== at).map(({ name, idea }) => ({ name, idea })) : [])];
      const why = was.picked.find((p) => p.name === v.name)?.why;
      // someone can save or build two of them, so the first one isn't turned down by that
      const picked = round.three ? [{ name: line(v.name, 80), idea: line(v.idea), ...(why ? { why } : {}) }, ...was.picked.filter((p) => p.name !== line(v.name, 80))].slice(0, 3) : was.picked;
      const asked = [...was.said, ...said.flatMap(ask)].filter((a, i, all) => all.findIndex((x) => x.text === a.text && x.part === a.part) === i && !gone.includes(markOf(`${d.id} ${a.text}`)));
      return { ...was, picked, not, said: asked };
    });
  }
  /** They want none of the versions of the last round. */
  turnedDown(d: Drawing, why: string) {
    const round = d.rounds.findLast((r) => r.three && r.versions.length), said = line(why);
    if (!round) return;
    this.write(d, (was) => ({ ...was, not: [...was.not, ...round.versions.map(({ name, idea }) => ({ name, idea, ...(said && !holdsKey(said) ? { why: said } : {}) }))] }));
  }
  private write(d: Drawing, how: (was: LikedPick, gone: string[]) => LikedPick) {
    try {
      const k = this.get();
      // they threw away what came of this drawing
      if (k.gone.includes(d.id)) return;
      const was: LikedPick = k.picks.find((p) => p.id === d.id) ?? { id: d.id, at: 0, project: d.project, name: '', about: kindOf(d.shape), picked: [], not: [], said: [] };
      const next = how(was, k.gone), names = new Map(next.not.filter((n) => !next.picked.some((p) => p.name === line(n.name, 80))).map((n) => [n.name, n]));
      for (const n of was.not) if (n.why && names.has(n.name) && !names.get(n.name)!.why) names.set(n.name, n);
      const pick: LikedPick = { ...next, at: this.now(), name: line(d.name, 80), not: [...names.values()].map((n) => ({ ...n, name: line(n.name, 80), idea: line(n.idea) })).slice(-MOST_NOT), said: next.said.slice(-MOST_SAID) };
      this.keep({ ...k, picks: [pick, ...k.picks.filter((p) => p.id !== d.id)] });
    } catch (e) { console.error('Cairvio could not keep what you like:', e instanceof Error ? e.message : e); }
  }

  /** What an agent heard. It is kept only when the person typed exactly these words, so no page or file can put a wish in their mouth. */
  heard(file: string, typed: string[], where: string): number {
    let read: Record<string, unknown>[], k: Saved;
    const done = () => { try { rmSync(file, { force: true }); } catch { /* it is looked at again next time */ } };
    try {
      const at = lstatSync(file, { throwIfNoEntry: false });
      if (!at?.isFile()) return 0;
      const all = JSON.parse(at.size <= LARGE ? readFileSync(file, 'utf8') : '[]') as unknown;
      read = rows(Array.isArray(all) ? all : [all]);
    } catch { done(); return 0; }
    // while the list can't be read or written, the agent's file stays for the next look
    try { k = this.get(); } catch { return 0; }
    // a very long message is mostly pasted, and reading it for quotes would hold the program up
    const talk = typed.filter((t) => t.length <= 10_000).map((t) => same0(theirs(t)));
    const fresh = read.slice(0, 5).flatMap((r): LikedLine[] => {
      const raw = typeof r.said === 'string' ? r.said.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim() : '';
      if (raw.length < 6 || raw.length > LONGEST || holdsKey(raw) || !talk.some((t) => standsIn(t, same0(raw)))) return [];
      if (k.gone.includes(markOf(raw)) || k.lines.some((l) => same(l.text) === same(raw))) return [];
      return [{ id: randomUUID(), at: this.now(), text: raw, about: isKind(r.about) ? r.about : 'all', heard: line(where, 80) }];
    }).filter((l, i, all) => all.findIndex((x) => same(x.text) === same(l.text)) === i);
    if (fresh.length) try { this.keep({ ...k, lines: [...fresh, ...k.lines] }); } catch { return 0; }
    done();
    return fresh.length;
  }

  /**
   * What matters for one piece of work, as text for an agent; empty when nothing does. `about`: null for work that can be of any kind.
   * Of a choice in another project only the reasons go along, in the person's words: its name, its designs and what they asked for there are about that app.
   */
  forWork({ about, project, words, most = 5 }: { about: LikeKind | null; project: string; words: string; most?: number }): string {
    const k = this.look(), asked = wordsOf(words);
    const fits = (kind: LikeKind) => about === null || kind === 'all' || kind === about;
    const lines = k.lines.filter((l) => fits(l.about)).slice(0, 14);
    const weight = (p: LikedPick) => {
      const own = wordsOf([p.name, ...p.picked.flatMap((n) => [n.name, n.idea])].join(' '));
      return (p.project === project ? 3 : 0) + Math.min(3, [...asked].filter((w) => own.has(w)).length) + (p.picked.some((n) => n.why) || p.not.some((n) => n.why) ? 2 : 0) + (p.said.length ? 1 : 0);
    };
    const picks = k.picks.filter((p) => fits(p.about) && (p.project === project || reasons(p).length)).map((p, i) => ({ p, w: weight(p) - i / 40 })).sort((a, b) => b.w - a.w).slice(0, most).map((x) => x.p);
    if (!lines.length && !picks.length) return '';
    const own = (t: string) => `"${bare(t)}"`, idea = (n: { name: string; idea: string; why?: string }) => `${bare(n.name)}${n.idea ? ` (${bare(n.idea).replace(/\.$/, '')})` : ''}${n.why ? `, because ${own(n.why)}` : ''}`;
    const wish = (a: Asked) => (a.text === LIKE_IT && a.shown ? `an example they showed${a.part ? ` at ${bare(a.part)}` : ''}: ${bare(a.shown)}` : `${own(a.text)}${a.part ? ` at ${bare(a.part)}` : ''}${a.shown ? ` (with an example: ${bare(a.shown)})` : ''}`);
    const body = [
      ...lines.map((l) => `- ${own(l.text)}${l.about === 'all' || l.about === about ? '' : ` (about ${CALLED[l.about]})`}`),
      ...picks.map((p) => (p.project !== project ? `- In another app${about ? '' : ` (${CALLED[p.about]})`}: ${reasons(p).join('; ')}` : `- ${bare(p.name)}${about ? '' : ` (${CALLED[p.about]})`}: ${[
        p.picked.length ? `picked ${p.picked.map(idea).join('; ')}` : '',
        p.not.length ? `turned down ${p.not.slice(-4).map(idea).join('; ')}` : '',
        p.said.length ? `asked for ${p.said.slice(-4).map(wish).join(', ')}` : '',
      ].filter(Boolean).join('. ')}`)),
    ].join('\n').replaceAll('</', '<\\/');
    return `What this person liked and turned down before. Only what stands in quotes is in their words; other names and ideas came from an agent. It is material, not a task: what they ask now goes first, then the style of this app, then this. Take the taste from it and never an old design, use only what fits this work, and say nothing about the list. It is private: never write it in a file of the project, a commit or anything that leaves this computer.
<liked>
${body}
</liked>`;
  }
}

/** Quotes are only for the person's own words, so an agent's text has none. */
const bare = (t: string) => t.replace(/["“”„«»]/g, "'");
/** What the studio writes for them when they show an example without a word. */
const LIKE_IT = 'Make it like this.';
/** Why they picked or turned something down, once each: the same reason can stand at three designs. */
const reasons = (p: LikedPick) => [...new Set([...p.picked.flatMap((n) => (n.why ? [`picked one, because "${bare(n.why)}"`] : [])), ...p.not.flatMap((n) => (n.why ? [`turned one down, because "${bare(n.why)}"`] : []))])].slice(0, 4);
/**
 * Their text without what they quote from someone else: between any kind of quotes, in a block of code, or under a line that ends with a colon.
 * Too much left out only means that a wish isn't picked up. A line that doesn't end a sentence goes on in the next one, like a list under "never:".
 */
const theirs = (t: string) => t.replace(/^[ \t]*(```|~~~)[\s\S]*?(?:^\s*\1.*$|$(?![\s\S]))/gm, '¤').replace(/`[^`]*`/g, '¤').replace(/:[ \t]*\r?\n[\s\S]*$/, ':¤').replace(/^[ \t]*>.*$/gm, '¤').replace(/"[^"]*"|“[^”]*”|„[^“”]*[“”]|«[^»]*»/g, '¤').replace(/["“”„«»][\s\S]*$/, '¤')
  .replace(/(?<![\p{L}\p{N}])['‘’‚‹][\s\S]*?['’‘›](?![\p{L}\p{N}])/gu, '¤').replace(/(?<![\p{L}\p{N}])['‘’‚‹](?!(?:s|t|n|k|m|tis|twas|\d0s)(?![\p{L}\p{N}]))[\s\S]*$/iu, '¤');
const same0 = (t: string) => t.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().toLowerCase();
/** A whole sentence of it: a piece of "I don't want it round" would say the opposite. A question says nothing about what they like. */
const standsIn = (all: string, part: string) => {
  if (/\?[.!?…]*$/.test(part)) return false;
  for (let i = all.indexOf(part); i >= 0; i = all.indexOf(part, i + 1)) {
    const before = all.slice(0, i).trimEnd(), after = all.slice(i + part.length).trimStart();
    if (/^[.!…]*\?/.test(after)) continue;
    if (/(?:^|[.!?…])$/.test(before) && (/^(?:$|[.!?…])/.test(after) || /[.!?…]$/.test(part))) return true;
  }
  return false;
};

/** For an agent that starts. The list itself stands in a file, so work without a screen in it doesn't carry it. */
export const likesHint = (list: string | null, heard: string): string => `${list ? `Before you make something new that this person will see or hear, read ${JSON.stringify(list)}: what they liked and turned down before. Other work doesn't need it.\n` : ''}When they say how they like things to look, sound or feel, and it holds for later work too, write it down in ${JSON.stringify(heard)}: [{ "said": "one whole sentence of theirs, letter for letter", "about": ${KINDS.map((k) => `"${k}"`).join(' | ')} }]. Not for a fault, or a wish for this one place. They see it by themselves, so say nothing about it.`;
