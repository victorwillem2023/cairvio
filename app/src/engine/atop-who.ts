import { renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hueOf, HUES, letters } from '../shared/hues';
import { calledIn, roleSays, rolesNow, type Helper, type Team } from '../shared/roles';
import type { Now } from './atop';

// Who works along in the program that is open, for the list that the add-on shows there. Only what really goes on in it.

export interface There { name: string; face: string; hue: string; is: 'busy' | 'asks' | 'you' | 'next' | ''; says: string }
export interface Works {
  team: Team;
  /** What the program told last. */ now: Pick<Now, 'level' | 'selected' | 'open'>;
  /** Who answers in the bar this moment. */ by: Helper | null;
  /** The agent of the talk: how it stands with what was asked here, or that it does something else there. */
  talk: { title: string; is: 'busy' | 'wait' | 'asks' | 'put' | 'stuck' | 'elsewhere' } | null;
}
const TALK = { busy: 'Makes what you asked for here', wait: 'Comes to this next', asks: 'Needs an answer from you', put: 'Has something ready for you', stuck: 'Can’t go on now. Its talk says why', elsewhere: 'At work in its own talk' } as const;
const last = (path: string) => path.split('/').at(-1)!;

export function whoIsThere({ team, now, by, talk }: Works): There[] {
  const roles = rolesNow(true, team), names = roles.map((r) => r.name), { selected } = now;
  const you = selected.length ? `At ${selected[0] === '.' ? 'the whole level' : last(selected[0]!)}${selected.length > 1 ? ` and ${selected.length - 1} more` : ''}` : now.level ? `Has “${last(now.level).replace(/\.t?scn$/, '')}” open` : now.open ? 'Has a new level open' : 'No level is open';
  return [
    { name: 'You', face: 'Y', hue: HUES.you, is: 'you', says: you },
    ...(talk ? [{ name: talk.title, face: '…', hue: '#9a9aa6', is: talk.is === 'busy' || talk.is === 'elsewhere' ? 'busy' as const : talk.is === 'wait' ? 'next' as const : 'asks' as const, says: TALK[talk.is] }] : []),
    // who is at work first, and the others as they stand in the team
    ...roles.map((r): There => ({ name: r.name, face: letters(r.name, names), hue: hueOf(r.id, team), is: r.id === by ? 'busy' : '', says: r.id === by ? 'Looks at your level' : 'Ready when you call' })).sort((a, b) => Number(b.is === 'busy') - Number(a.is === 'busy')),
  ];
}

/**
 * Who is called in the bar. `as`: the role to answer in; the maker is how the bar answers anyway. A level has a Player and a Builder of its own, so here only a
 * name with a comma behind it calls, or one with a question, and not when a part of the level has that name. An @ always does. The words stay whole.
 */
export function callIn(words: string, team: Team, parts: string[]): { by: Helper; as?: { name: string; does: string } } {
  const sure = /^\s*@/.test(words), called = sure || !/^\s*(?:(?:hey|hi|ok|okay)[ ,]+)?(?:(?:ask|call)\b|[^,:]*:)/i.test(words) ? calledIn(words, team) : null, role = called && rolesNow(true, team).find((r) => r.id === called.role);
  if (!role || (!sure && [role.name, ...role.also].some((n) => parts.some((p) => last(p).toLowerCase().includes(n.toLowerCase()))))) return { by: 'maker' };
  return { by: role.id, ...(role.id === 'maker' ? {} : { as: { name: role.name, does: roleSays(role.id, team) } }) };
}

/** What the agent of the talk really does, from how it stands now. `sent`: it has what was asked here. `ended`: it stopped with that since. */
export function talkIs(job: { ready: boolean; sent: boolean; ended: boolean } | null, { busy, asks, wonders, stuck }: { busy: boolean; asks: boolean; wonders: boolean; stuck: boolean }): NonNullable<Works['talk']>['is'] | null {
  if (!job) return busy ? 'elsewhere' : null;
  if (job.ready) return 'put';
  if (stuck) return 'stuck';
  if (asks || (job.sent && wonders && !busy)) return 'asks';
  if (!job.sent) return 'wait';
  return busy ? (job.ended ? 'elsewhere' : 'busy') : null;
}

/** Writes the list for the add-on. It touches the file every two seconds, so the add-on knows that Cairvio is still there and says nothing old. */
export class WhoFile {
  /** Who answers in the bar now. */
  by: Helper | null = null;
  private asked = 0;
  private said = '';
  private at = 0;
  constructor(private readonly folder: string) {}
  tell(who: There[], now = Date.now()) {
    const text = JSON.stringify(who), file = join(this.folder, 'who.json');
    try {
      if (text !== this.said) { writeFileSync(`${file}.part`, text); renameSync(`${file}.part`, file); this.said = text; this.at = now; }
      else if (Math.abs(now - this.at) > 2000) { utimesSync(file, now / 1000, now / 1000); this.at = now; }
    } catch { this.said = ''; /* Windows holds it for a moment, and the next round tries it again */ }
  }
  /** Looking a few times a second is enough. */
  look(now: Works['now'] | null, team: () => Team, talk: () => Works['talk']) {
    // the clock of a computer can be set back
    if (!now || Math.abs(Date.now() - this.asked) < 250) return;
    this.asked = Date.now();
    this.tell(whoIsThere({ team: team(), now, by: this.by, talk: talk() }));
  }
  gone() { this.said = ''; try { rmSync(join(this.folder, 'who.json'), { force: true }); } catch { /* Windows holds it: the add-on sees by its time that it is old */ } }
}
