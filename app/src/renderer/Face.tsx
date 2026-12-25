import type { Placed } from '../shared/tale';

/** A scene as a picture: its drawing, or as long as it has none a plain one in the colours of its mood. */
export function Face({ s }: { s: Placed }) {
  return s.pic ? <img src={s.pic} alt="" draggable={false} /> : <span className={`t-face mood${s.mood}`} aria-hidden="true"><i /></span>;
}
