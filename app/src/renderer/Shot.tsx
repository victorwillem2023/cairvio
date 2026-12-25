import { useEffect, useState } from 'react';
import type { ChatBlock } from '../shared/types';
import { agentSaid } from '../shared/plain';

const { cairvio } = window;

/** A picture that an agent put on a card. */
export function Shot({ session, card, name, alt }: { session: string; card: string; name: string; alt: string }) {
  const [src, setSrc] = useState<string | null>();
  useEffect(() => { let here = true; cairvio.chatCard.picture(session, card, name).then((p) => { if (here) setSrc(p); }, () => { if (here) setSrc(null); }); return () => { here = false; }; }, [session, card, name]);
  return src ? <img src={src} alt={alt} /> : <span className="noshot">{src === null && 'This picture isn’t there anymore'}</span>;
}

export function Figure({ session, card, b }: { session: string; card: string; b: Extract<ChatBlock, { is: 'picture' }> }) {
  return <figure><Shot session={session} card={card} name={b.picture} alt={b.say} />{b.say && <figcaption className="soft">{agentSaid(b.say)}</figcaption>}</figure>;
}
