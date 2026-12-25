import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChatBlock } from '../shared/types';
import { agentSaid } from '../shared/plain';

const { cairvio } = window;

/** A picture that an agent put on a card. */
export function Shot({ session, card, name, alt, large = false }: { session: string; card: string; name: string; alt: string; /** It opens large when it is pressed. */ large?: boolean }) {
  const [src, setSrc] = useState<string | null>(), [big, setBig] = useState(false);
  useEffect(() => {
    if (!big) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); };
    window.addEventListener('keydown', close);
    void cairvio.app.cover(true);
    return () => { window.removeEventListener('keydown', close); void cairvio.app.cover(false); };
  }, [big]);
  useEffect(() => { let here = true; cairvio.chatCard.picture(session, card, name).then((p) => { if (here) setSrc(p); }, () => { if (here) setSrc(null); }); return () => { here = false; }; }, [session, card, name]);
  if (src && large) return <>
    <button className="larger" onClick={() => setBig(true)} aria-label={`Show the picture large: ${alt}`}><img src={src} alt="" /></button>
    {/* a card holds what stands in it, so this one stands outside it */}
    {big && createPortal(<button className="big" onClick={() => setBig(false)} aria-label="Close the picture" autoFocus><img src={src} alt={alt} /></button>, document.body)}
  </>;
  return src ? <img src={src} alt={alt} /> : <span className="noshot">{src === null && 'This picture isn’t there anymore'}</span>;
}

export function Figure({ session, card, b }: { session: string; card: string; b: Extract<ChatBlock, { is: 'picture' }> }) {
  return <figure><Shot session={session} card={card} name={b.picture} alt={b.say} large />{b.say && <figcaption className="soft">{agentSaid(b.say)}</figcaption>}</figure>;
}
