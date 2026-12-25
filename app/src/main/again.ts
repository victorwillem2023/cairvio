import { cpSync, existsSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isSeen, shelfOf } from '../../../src/parts.mjs';
import type { Matcher, Thing } from '../engine/again';
import { takeEffectHow } from '../engine/effects';
import { takeHow, takeLooseHow, takeSystemHow } from '../engine/parts';
import { nowHave } from '../engine/toolbox';
import { alikeName } from '../engine/wanted';
import { buildsOn } from '../shared/again';
import type { Start } from '../shared/types';
import type { Worth } from './worth';

interface Needs { home: string; notes: string; worth: () => Worth; match: Matcher }

/** What a new project can build on: what is on the shelf, and what was found in the other projects. */
export function againTools({ home, notes, worth, match }: Needs) {
  const kept = (): Thing[] => shelfOf(home).map((p) => ({
    key: `shelf:${p.name}`, name: p.title, app: p.from || 'your collection', does: p.description, kind: p.system ? 'system' : isSeen(p.kind) ? 'media' : p.kind ?? 'part',
    ...(p.mine || !p.license ? {} : { licence: p.license }),
  }));
  return {
    unseen: () => worth().unseen(),
    look: () => worth().scan(),
    async fits(idea: string) {
      const things = [...kept(), ...worth().have('').map((h): Thing => ({ key: `find:${h.id}`, name: h.name, app: h.app, does: h.does, kind: h.kind ?? 'part' }))];
      if (!things.length) return [];
      return Promise.all((await match(idea, things)).map(async ({ key, why }) => {
        const t = things.find((x) => x.key === key)!;
        // its licence is only looked up for what is really shown
        const licence = t.licence ?? (key.startsWith('find:') ? await worth().terms(key.slice(5)).then((l) => (l === null ? 'its own' : l), () => undefined) : undefined);
        const loose = key.startsWith('find:') && await worth().hangs(key.slice(5)).catch(() => false);
        return { ...t, why, ...(licence ? { licence } : {}), ...(loose ? { loose: true as const } : {}) };
      }));
    },
    /** Has the loose copies made of what the person picked and hangs on much of its project. One that can't be made now comes as it is. */
    copies: (s: Start) => buildsOn(s).flatMap((a) => { if (!a.loose || a.into) return []; try { return [{ key: a.key, into: worth().save(a.key.slice(5)) }]; } catch { return []; } }),
    /** Lays what the project builds on beside a piece of work. Gives what its agent has to know, for the session that starts, or null when there is nothing. */
    async bring(s: Start): Promise<((session: string) => string) | null> {
      const all = buildsOn(s), shelf = shelfOf(home), waiting = `start-${s.id}`;
      const how = await Promise.all(all.map(async (a): Promise<(session: string) => string> => {
        const id = a.key.slice(a.key.indexOf(':') + 1);
        const take = (p: (typeof shelf)[number]) => () => `“${p.name}”:\n${p.system ? takeSystemHow(p.name, Boolean(p.mine)) : isSeen(p.kind) ? takeEffectHow(p.name, p.kind) : p.kind ? takeLooseHow(p.name, p.kind, Boolean(p.mine)) : takeHow(p.name)}`;
        const gone = () => `“${a.name}”: it isn't there anymore. Say so in one sentence, and build here what this work needs of it.`;
        if (a.key.startsWith('shelf:')) { const p = shelf.find((x) => x.name === id); return p ? take(p) : gone; }
        const lent = await worth().lend(id, waiting).catch(() => null);
        // it can have come on the shelf in another way meanwhile
        if (!lent?.files.length) { const p = shelf.find((x) => alikeName(x.name, a.name) || alikeName(x.title, a.name)); return p ? take(p) : gone; }
        return (session) => {
          const there = (f: string) => join(notes, session, relative(join(notes, waiting), f));
          return `“${a.name}”:\n${nowHave({ what: 'have', name: a.name, app: a.app, why: a.why, gives: a.does, reach: [], needs: [] }, lent.files.map(there), lent.terms.map(there), !s.quick)}${a.into && worth().copying(a.into) !== 'stopped' ? '\nA loose copy of it is being made in the other project, and goes on the shelf when I keep it. Look with `cairvio parts` whether it is there when you need it, and take that one instead. When it isn\'t there, go on from these files and don\'t wait for it.' : ''}`;
        };
      }));
      if (!how.length) return null;
      return (session) => {
        if (existsSync(join(notes, waiting))) { cpSync(join(notes, waiting), join(notes, session), { recursive: true }); rmSync(join(notes, waiting), { recursive: true, force: true }); }
        return `${s.quick ? '- Cairvio found these in what I made before. I didn\'t pick them, but you may use them without asking me. Use one only when it really saves work here, and leave the rest.\n- Say at the end, in one line, which one you used and which project it came from. When you used none, say nothing about it.' : '- I picked these for this project when I started it, so I said yes to them already. Take only what this work needs, name it in the plan, and leave one that stands in this project already as it is.\n- When one doesn\'t fit after all, say so in one sentence and build it here.'}\n\n${how.map((h) => h(session)).join('\n\n')}`;
      };
    },
  };
}
export type AgainTools = ReturnType<typeof againTools>;
