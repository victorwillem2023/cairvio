import { useEffect, useRef, useState } from 'react';
import { answers, cleared } from '../shared/clear';
import type { PhoneSays } from '../shared/phone-talk';
import type { Do } from '../shared/spoken';
import { pick, type Next } from '../shared/talking';
import { handsNow } from './hands';
import { asksSure, CLEAR, type Shown, type useOrders } from './useOrders';

type AllOrders = ReturnType<typeof useOrders>;
interface Press { id: string; label: string; main?: true; to: Next }

/** What the phone can press under an answer. The same as in the window, so nobody has to walk back to the computer. */
function pressesOf({ asks, undo, free, heard, typed }: Shown, { scene }: AllOrders): Press[] {
  const order = (id: string, label: string, d: Do): Press => ({ id, label, to: { then: 'do', all: [d] } }), no = (label: string): Press => ({ id: 'no', label, to: { then: 'let go' } });
  if (asks?.ask === 'which') return [...asks.of.map((n) => ({ id: `pick ${n.id}`, label: n.name, to: pick(n.id, scene(), asks) })), no('None')];
  if (asks?.ask === 'sure') return [{ id: 'yes', label: 'Yes', main: true, to: { then: 'do', all: asks.all } }, no('No')];
  if (asks) return [no('Never mind')];
  if (free) return [...(handsNow()?.can.idea ? [order('idea', 'Keep it as an idea', { do: 'idea', text: heard })] : []), order('type', 'Type it', { do: 'type', text: heard })];
  return [...(undo ? [order('undo', 'Undo', { do: 'undo' })] : []), ...(typed ? [{ id: 'clear', label: 'Clear all', to: CLEAR }] : [])];
}
function saysOf(shown: Shown, orders: AllOrders): PhoneSays {
  const { asks, free, heard, says, tone } = shown;
  const words = asks?.ask === 'which' ? (asks.unsure ? 'Did you mean this?' : 'Which one?') : asks?.ask === 'sure' ? asksSure(asks.all, orders.nameOf) : asks ? asks.say : free ? 'I don’t know what to do with that.' : says;
  return { heard, ...(words ? { says: words } : {}), ...(tone ? { tone } : {}), press: pressesOf(shown, orders).map(({ id, label, main }) => ({ id, label, ...(main ? { main } : {}) })) };
}

/** The person's phone as the microphone: what it hears goes the way of what is said here, and the answer goes back to it. */
export function usePhoneTalk(orders: AllOrders) {
  const { phoneTalk } = window.cairvio, [phone, setPhone] = useState<string | null>(null), [shut, setShut] = useState(0), [words, setWords] = useState('');
  const now = useRef(orders);
  now.current = orders;
  /** Talked into the box. “Clear everything” is asked about there, and what was said after it stays. */
  const typed = async (text: string) => {
    const { shown, hear, go } = now.current;
    if (shown?.asks?.ask === 'sure' && answers(text) !== null) { hear(answers(text) ? 'Yes' : 'No'); return; }
    const c = cleared(text), type = (words: string): Do[] => (words ? [{ do: 'type', text: words }] : []);
    if (c.gone !== undefined) return go({ then: 'do', all: [{ do: 'clear' }, ...type(c.text)] }, text);
    if (c.text) await go({ then: 'do', all: type(c.text) }, text);
    if (c.asks) await go({ then: 'ask', asks: { ask: 'sure', all: [{ do: 'clear' }, ...type(c.asks.rest)], hard: false } }, text);
  };
  useEffect(() => phoneTalk.onTalk((what) => {
    const { shown, setShown, hear, go } = now.current;
    if (what.is === 'phone') { setPhone(what.name); setWords(''); if (what.shut) setShut((n) => n + 1); }
    // a question stays: these words can be the answer to it
    else if (what.is === 'talks') { setWords(''); if (!shown?.asks) setShown(null); }
    else if (what.is === 'words') setWords(what.text);
    else if (what.is === 'said') { setWords(''); if (what.mode === 'type') void typed(what.text); else hear(what.text); }
    else if (shown) { const to = pressesOf(shown, now.current).find((p) => p.id === what.id)?.to; if (to) void go(to, shown.heard); }
  }), []);
  const { shown } = orders;
  // what stood on the phone stays there until something new comes: it is looked at later than the window
  useEffect(() => { if (phone && shown) void phoneTalk.show(saysOf(shown, now.current)); }, [phone, shown]);
  useEffect(() => {
    if (!phone) return;
    let were = '';
    const tell = () => { const n = now.current.onPage(); if (n.join('\n') !== were) { were = n.join('\n'); void phoneTalk.names(n); } };
    tell();
    const t = setInterval(tell, 1500);
    return () => clearInterval(t);
  }, [phone]);
  return { phone, shut, words };
}
