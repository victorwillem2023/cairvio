import { useEffect, useRef, useState } from 'react';
import type { Goes, Thought } from '../shared/storm';
import { Composer } from './Composer';
import { Icon, type IconName } from './Icon';
import { said } from './Studio';

export const wordsOf = (t: Thought) => [t.text, t.more].filter(Boolean).join(': ');
/** Where the thought goes from here: the words stand in the box first, and nothing starts before they are sent. */
export const ONWARD: Record<Goes | 'say', [title: string, icon: IconName, hint: string, after: string]> = {
  try: ['Try it out first', 'light', 'What do you want to find out?', 'It is built quickly in a folder of its own. You see what it taught you, and the code goes away again.'],
  real: ['Make it real', 'run', 'Say what you want to have', 'Your agent makes a plan first, and waits for your yes before it builds.'],
  keep: ['Keep it for later', 'board', 'What should the card say?', 'Your agent puts it with your cards, unless it is there already.'],
  say: ['Change the words', 'change', 'Say it in your own words', ''],
};
export function Onward({ thought, to, onSend, onClose }: { thought: Thought; to: Goes | 'say'; onSend: (words: string) => Promise<void>; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [why, setWhy] = useState('');
  const [title, icon, hint, after] = ONWARD[to];
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog className="trycard" ref={box} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <h2><Icon name={icon} />{title}</h2>
      <p className="soft">{after}</p>
      <Composer placeholder={hint} first={wordsOf(thought)} onSend={(words) => { setWhy(''); const going = onSend(words); going.catch((e) => setWhy(said(e))); return going; }} />
      {why && <p className="red why">{why}</p>}
    </dialog>
  );
}
