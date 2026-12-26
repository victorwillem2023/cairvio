import { useEffect, useRef, useState } from 'react';
import type { PhoneWay } from '../shared/types';
import { Icon } from './Icon';
import { LetIn } from './LetIn';
import { said } from './Notes';

const { cairvio } = window;

/** The code that makes the person's phone the microphone. It goes away by itself once a new phone is in. */
export function PhoneMic({ phone, shut, onClose }: { phone: string | null; shut: number; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [way, setWay] = useState<PhoneWay | null>(null), [why, setWhy] = useState(''), first = useRef({ phone, shut });
  useEffect(() => { box.current?.showModal(); void cairvio.app.cover(true); return () => { void cairvio.phoneTalk.leave(); void cairvio.app.cover(false); }; }, []);
  // a phone that came in used the code up, so there is another one
  useEffect(() => { let here = true; cairvio.phoneTalk.open().then((w) => { if (here) { setWay(w); setWhy(''); } }, (e) => { if (here) setWhy(said(e)); }); return () => { here = false; }; }, [phone]);
  useEffect(() => { if (phone && !first.current.phone) { const t = setTimeout(onClose, 1600); return () => clearTimeout(t); } }, [phone]);
  useEffect(() => { if (shut !== first.current.shut) onClose(); }, [shut]);
  return (
    <dialog className="trycard scan phonemic" ref={box} aria-label="Your phone as the microphone" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <h2><Icon name="phone" />Your phone as the microphone</h2>
      <p className="soft">Talking to Cairvio is a try-out. Point your phone’s camera at this code. Your phone has to be on the same Wi-Fi.</p>
      {why && <p className="notice" role="alert">{why}</p>}
      {way?.qr && <div className="way"><img src={way.qr} alt="The code for your phone" />
        <div><p>The first time, your phone warns that it doesn’t know this address. That is your own computer, so you can go on:</p>
          <ul><li>iPhone: Show Details, then “visit this website”</li><li>Android: Advanced, then Proceed</li></ul>
          <p className="soft at">{new URL(way.url).host}</p></div></div>}
      {way?.qr && !phone && <LetIn />}
      {!way && !why && <p className="soft"><span className="spin" /> Making the code</p>}
      <div className="ends"><span className="soft" role="status">{phone ? `Your ${phone} is connected. Talk there.` : 'Your voice stays on your own network.'}</span>
        <span>{phone && <button className="button" onClick={() => void cairvio.phoneTalk.stop()}>Disconnect</button>} <button className="button" onClick={onClose}>Close</button></span></div>
    </dialog>
  );
}
