import { asChoice, otherShape } from '../engine/divided';
import type { Minds } from '../engine/ideas';
import type { Session } from '../engine/session';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const MOST = 1000;
const typed = (v: unknown) => String(v ?? '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, MOST);

/** The shape an agent chose for the code: the person doubts it, leaves it as it is, or wants another one. */
export function handleChosen(handle: Handle, sessionOf: (id: string) => Session, weigh: Minds['challenge']) {
  const find = (session: string, id: string) => {
    const s = sessionOf(session), card = s.info.cards?.find((c) => c.id === id && c.button === 'chosen' && !c.choice), block = card?.blocks.find((b) => b.is === 'shape');
    if (!card || !block) throw Error('This choice isn’t open anymore.');
    return { s, card, shape: block.shape };
  };
  const busy = new Set<string>();
  handle('chosen-challenge', async (session: string, id: string, said: unknown) => {
    const doubt = typed(said), key = `${session} ${id}`;
    if (!doubt) throw Error('Say first what bothers you.');
    if (busy.has(key)) throw Error('Your last doubt is still being weighed.');
    busy.add(key);
    try {
      const { s, card, shape } = find(session, id), { idea, choice } = asChoice(card.title, shape);
      const found = await weigh(s.cwd, idea, choice, doubt);
      // the person can have put it away meanwhile, or the agent can have chosen again
      find(session, id).s.settleCard(id, { challenge: { at: Date.now(), doubt, ...found } });
    } finally { busy.delete(key); }
  });
  handle('chosen-keep', (session: string, id: string) => { const { s, card } = find(session, id); if (card.challenge) s.settleCard(id, { challenge: { ...card.challenge, kept: true } }); });
  handle('chosen-other', (session: string, id: string, to: unknown) => {
    const { s, card, shape } = find(session, id), other = typed(to);
    if (!other) throw Error('Say first how you want it.');
    s.sayFromCard(otherShape(card.title, shape, other, card.challenge?.doubt));
    s.settleCard(id, { choice: 'yes' });
  });
}
