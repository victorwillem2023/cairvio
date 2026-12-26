import { isOwnGroup, kindName } from '../shared/partmap';
import type { How, Piece } from '../shared/rounds';
import { inOrder, isRule, pairsOf, type Kind, type Pair } from '../shared/together';
import { Chip } from './PartFace';
import { Words } from './PartWords';
import type { PartMapNow } from './usePartMap';

export const HOW_NAMES: Record<Exclude<How, 'said'>, string> = { good: 'They make each other better', bad: 'They get in each other’s way', none: 'Nothing, and that is on purpose' };
const NOBODY = 'Nobody said yet what happens then.';
/** The colour of a pair: the answer, or that it still has to come. */
export const toneOf = (p: Pair): How | Extract<Kind, 'open' | 'old'> | '' => (!p.meet ? (p.via.length || p.direct ? 'open' : '') : p.old.length ? 'old' : p.meet.how);

/** Keeps the answer on the page it stood on already. Without words and without a choice there is none. */
export const answer = (map: PartMapNow, p: Pair, how: How, says: string) => {
  const other = p.holder === p.a.key ? p.b.key : p.a.key, to = how === 'said' && !says.trim() ? null : { how, says };
  return map.edit(p.holder, { meet: other, to, was: p.meet?.at ?? '' }, to ? undefined : 'The answer is gone.');
};

const OPEN = 4;
/** On the page of one part: what happens when it meets others. The answer can stand on the page of the other one. */
export function Meets({ map, p, onOpen }: { map: PartMapNow; p: Piece; onOpen: (key: string) => void }) {
  const groups = map.kept.groups, mine = inOrder(pairsOf(map.pieces, groups).pairs.filter((x) => x.a.key === p.key || x.b.key === p.key), map.next), done = mine.filter((x) => x.meet), open = mine.filter((x) => !x.meet);
  if (!mine.length) {
    if (isRule(p, groups)) return <p className="soft">It meets nothing yet. That comes when another part uses it together with something else.</p>;
    if (isOwnGroup(p.kind)) {
      const name = groups.find((g) => g.key === p.kind)?.name ?? kindName(p.kind, map.kinds);
      return <div className="pm-own-meet"><p className="soft">Parts in “{name}” don’t show up in Together yet.</p><label className="pm-check"><input type="checkbox" checked={false} onChange={() => void map.keep({ group: { key: p.kind, name, meets: true } })} /><span>Do these parts affect each other?</span></label></div>;
    }
    return <p className="soft">Answers are about what somebody does and what runs below, and this part is neither.</p>;
  }
  return (
    <ul className="pm-meets">{[...done, ...open.slice(0, OPEN)].map((x) => <li key={x.id}><Chip p={x.a.key === p.key ? x.b : x.a} onOpen={onOpen} />
      <div>{x.meet && (x.meet.how !== 'said' || x.old.length > 0) && <p className="pm-how"><i className={`m-${toneOf(x)}`} />{x.meet.how === 'said' ? 'What happens' : HOW_NAMES[x.meet.how]}{x.old.length > 0 && <small className="amber">Look at it again</small>}</p>}<Words text={x.meet?.says ?? ''} most={300} label={`What happens when ${x.a.name} meets ${x.b.name}`} empty={x.meet ? 'Say in one line what happens' : NOBODY} onKeep={(says) => answer(map, x, x.meet?.how ?? 'said', says)} /></div></li>)}
      {open.length > OPEN && <li className="dim">And {open.length - OPEN} more that nobody answered. Most never need it.</li>}</ul>
  );
}
