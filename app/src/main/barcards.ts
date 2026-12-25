import { randomUUID } from 'node:crypto';
import { cardOf, type Big } from '../engine/barcards';
import { shortTitle } from '../shared/followup';
import type { AtopOpened, BarCard, ChatCard } from '../shared/types';

interface Game { root: string; session: string; name: string; bar: unknown }
/** `drawn`: what they drew with it. */
type Asked = Big & { words: string; say: string; drawn?: unknown };
interface With<O extends Game> {
  all: () => Iterable<O>;
  say: (o: O, name: string, v: unknown) => void;
  /** Saves the open level. `note`: why that didn't go. */
  keep: (o: O, how: { all: true }) => Promise<{ note?: string }>;
  /** Puts the game of that talk in the place of this one. */
  swap: (o: O, session: string) => Promise<AtopOpened>;
  /** To the agent of the talk this game is open from. */
  passOn: (o: O, words: string, say: string, drawn?: unknown) => Promise<void>;
  cardIn: (session: string, away: (key: string) => boolean) => BarCard | null;
  ask: (session: string, card: ChatCard) => void;
  title: (session: string) => string;
  heard: (session: string, words: string, say: string, note: null) => void;
  back: (session: string) => void;
}
interface Now { offer: Asked | null; away: Set<string>; card: BarCard | null; told: string; which: string; at: number }

/** The big things they ask for in the bar: one question, and after the yes a card with a talk and a copy of the game of its own. */
export function barCards<O extends Game>(w: With<O>) {
  const nows = new WeakMap<O, Now>();
  const of = (o: O) => { let n = nows.get(o); if (!n) nows.set(o, n = { offer: null, away: new Set(), card: null, told: '', which: '', at: 0 }); return n; };
  function show(o: O, soon = false) {
    const n = of(o);
    if (!o.bar || (!soon && Date.now() - n.at < 500)) return;
    n.at = Date.now();
    n.card = n.offer ? { id: '', state: 'offer', text: `“${shortTitle(n.offer.title)}” is big. Make it a card of its own?` } : w.cardIn(o.session, (key) => n.away.has(key));
    // it is open already, and Switch goes there
    if (n.card?.state === 'ready' && [...w.all()].some((x) => x !== o && x.session === n.card!.into)) n.card = null;
    const told = JSON.stringify(n.card);
    if (told !== n.told) { n.told = told; w.say(o, 'card', n.card); }
    // two windows of Godot with the same name on them
    const which = [...w.all()].some((x) => x !== o && x.name === o.name) ? w.title(o.session) : '';
    if (which !== n.which) { n.which = which; w.say(o, 'which', which); }
  }
  /** Without an answer it isn't lost: it stands in the talk. */
  function gone(o: O) {
    const n = of(o), { offer } = n;
    n.offer = null;
    if (offer) w.heard(o.session, offer.words, 'You asked this in Godot. It is big enough for a card of its own, but you didn’t say yes to that yet. Ask it here if you still want it.', null);
  }
  return {
    show, gone,
    offer(o: O, asked: Asked) { gone(o); of(o).offer = asked; show(o, true); },
    async press(o: O, what: unknown) {
      const n = of(o), { offer, card } = n;
      if (what === 'swap') { const same = [...w.all()].filter((x) => x.name === o.name), other = same.length > 1 ? same[(same.indexOf(o) + 1) % same.length] : undefined; if (other) await w.swap(o, other.session); return; }
      if (offer) {
        if (what !== 'yes' && what !== 'here') return;
        n.offer = null;
        try {
          if (what === 'here') await w.passOn(o, offer.words, offer.say, offer.drawn);
          else {
            const { note } = await w.keep(o, { all: true });
            if (note) throw Error(note);
            w.heard(o.session, offer.words, `You said yes in Godot, so “${offer.title}” gets a card of its own.`, null);
            w.ask(o.session, cardOf(randomUUID(), offer, offer.words, o.root));
          }
        } catch (e) { n.offer ??= offer; throw e; } finally { show(o, true); }
        return;
      }
      if (!card) return;
      if (what === 'later') { n.away.add(`${card.id} ${card.state}`); show(o, true); return; }
      if (what === 'see') { w.back(card.into ?? o.session); return; }
      if (what !== 'open' || card.state !== 'ready' || !card.into) return;
      const did = await w.swap(o, card.into);
      // what would run by itself in it is asked in its own talk, where the names of the files stand
      if (!did.ok) w.back(card.into);
    },
  };
}
