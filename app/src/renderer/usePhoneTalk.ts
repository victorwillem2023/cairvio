import { useEffect, useRef, useState } from 'react';
import type { PhoneSays } from '../shared/phone-talk';
import { setTo, useTo } from './callin';
import type { Shown } from './spoken-answers';
import type { useOrders } from './useOrders';

type AllOrders = ReturnType<typeof useOrders>;
function saysOf(shown: Shown, { choices, question }: AllOrders): PhoneSays {
  const { heard, says, left, alone, tone } = shown, words = [says, left, alone, question(shown)].filter(Boolean).join(' ');
  return { heard, ...(words ? { says: words } : {}), ...(tone ? { tone } : {}), press: choices(shown).map(({ id, label, main }) => ({ id, label, ...(main ? { main } : {}) })) };
}

/** The person's phone as the microphone: what it hears goes the way of what is said here, and the answer goes back to it. */
export function usePhoneTalk(orders: AllOrders) {
  const { phoneTalk } = window.cairvio, [phone, setPhone] = useState<string | null>(null), [shut, setShut] = useState(0), [words, setWords] = useState(''), [on, setOn] = useState(false), to = useTo();
  const now = useRef(orders);
  now.current = orders;
  useEffect(() => phoneTalk.onTalk((what) => {
    const { shown, setShown, hear, go, choices } = now.current;
    if (what.is === 'phone') { setPhone(what.name); setWords(''); if (!what.name) setOn(false); if (what.shut) setShut((n) => n + 1); }
    // a question stays: these words can be the answer to it
    else if (what.is === 'talks') { setOn(what.on); setWords(''); if (what.on && !shown?.asks) setShown(null); }
    else if (what.is === 'words') setWords(what.text);
    else if (what.is === 'to') setTo(what.to);
    else if (what.is === 'said') { setWords(''); hear(what.text, true); }
    else if (shown) { const it = choices(shown).find((p) => p.id === what.id)?.to; if (it) void go(it, shown.heard); }
  }), []);
  const { shown } = orders;
  // what stood on the phone stays there until something new comes: it is looked at later than the window
  useEffect(() => { if (phone && shown) void phoneTalk.show(saysOf(shown, now.current)); }, [phone, shown]);
  useEffect(() => { if (phone) void phoneTalk.to(to); }, [phone, to]);
  useEffect(() => {
    if (!phone) return;
    let were = '';
    const tell = () => { const n = now.current.onPage(); if (n.join('\n') !== were) { were = n.join('\n'); void phoneTalk.names(n); } };
    tell();
    const t = setInterval(tell, 1500);
    return () => clearInterval(t);
  }, [phone]);
  return { phone, shut, words, on, listen: (yes: boolean) => void phoneTalk.listen(yes) };
}
