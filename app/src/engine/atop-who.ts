import { renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hueOf, HUES, letters } from '../shared/hues';
import { calledIn, rolesNow, type Helper, type Team } from '../shared/roles';
import type { Now } from './atop';

// Who works along in the program that is open, for the list that the add-on shows there. Only what really goes on in it.

export interface There { name: string; face: string; hue: string; is: 'busy' | 'asks' | 'you' | 'next' | ''; says: string }
export interface Works {
  team: Team;
  /** What the program told last. */ now: Pick<Now, 'level' | 'selected'>;
  /** Who answers in the bar this moment. */ by: Helper | null;
  /** The agent of the talk: how it stands with what was asked here, or that it does something else there. */
  talk: { title: string; is: 'busy' | 'wait' | 'asks' | 'put' | 'elsewhere' } | null;
}
const TALK = { busy: 'Makes what you asked for here', wait: 'Comes to this next', asks: 'Needs an answer from you', put: 'Has something ready for you', elsewhere: 'At work in its own talk' } as const;
const last = (path: string) => path.split('/').at(-1)!;

export function whoIsThere({ team, now, by, talk }: Works): There[] {
  const roles = rolesNow(true, team), names = roles.map((r) => r.name), { selected } = now;
  const you = selected.length ? `At ${selected[0] === '.' ? 'the whole level' : last(selected[0]!)}${selected.length > 1 ? ` and ${selected.length - 1} more` : ''}` : now.level ? `Has “${last(now.level).replace(/\.t?scn$/, '')}” open` : 'No level is open';
  return [
    { name: 'You', face: 'Y', hue: HUES.you, is: 'you', says: you },
    ...(talk ? [{ name: talk.title, face: '…', hue: '#9a9aa6', is: talk.is === 'busy' || talk.is === 'elsewhere' ? 'busy' as const : talk.is === 'wait' ? 'next' as const : 'asks' as const, says: TALK[talk.is] }] : []),
    // who is at work first, and the others as they stand in the team
    ...roles.map((r): There => ({ name: r.name, face: letters(r.name, names), hue: hueOf(r.id, team), is: r.id === by ? 'busy' : '', says: r.id === by ? 'Looks at your level' : 'Ready when you call' })).sort((a, b) => Number(b.is === 'busy') - Number(a.is === 'busy')),
  ];
}

/** Who is called in the bar, and what is asked. `as`: the role to answer in; the maker is how the bar answers anyway. */
export function callIn(words: string, team: Team): { by: Helper; ask: { words: string; as?: { name: string; does: string } }; signed: (say: string) => string } {
  const called = calledIn(words, team), as = called && called.role !== 'maker' ? rolesNow(true, team).find((r) => r.id === called.role) : undefined;
  return { by: called?.role ?? 'maker', ask: { words: called ? called.words || 'What do you see here?' : words, ...(as ? { as: { name: as.name, does: as.does } } : {}) }, signed: (say) => (as && say ? `${as.name}: ${say}` : say) };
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
      else if (now - this.at > 2000) { utimesSync(file, now / 1000, now / 1000); this.at = now; }
    } catch { this.said = ''; /* Windows holds it for a moment, and the next round tries it again */ }
  }
  /** Looking a few times a second is enough. `job`: how the agent of the talk stands with what was asked here, if anything was. */
  look(now: Works['now'] | null, team: () => Team, job: { is?: 'busy' | 'wait' | 'asks' | 'put' } | undefined, talk: () => { title: string; busy: boolean }) {
    if (!now || Date.now() - this.asked < 250) return;
    this.asked = Date.now();
    const { title, busy } = talk(), is = job ? job.is ?? 'wait' : busy ? 'elsewhere' : null;
    this.tell(whoIsThere({ team: team(), now, by: this.by, talk: is && { title, is } }));
  }
  gone() { this.said = ''; rmSync(join(this.folder, 'who.json'), { force: true, maxRetries: 3, retryDelay: 50 }); }
}
