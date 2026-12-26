import { useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { Icon } from './Icon';
import { NeedsModel } from './NeedsModel';
import { useHearing, useTalk } from './talk';

/** Talking into a message box: the words come behind what stands there, and only the person sends them. */
export function useSpoken(text: string, setText: (text: string) => void, field: RefObject<HTMLTextAreaElement | null>) {
  const hearing = useHearing();
  /** The microphone was pressed before there was a model for it. */
  const [asks, setAsks] = useState(false);
  /** What stood in the box before the talking began. */
  const stood = useRef('');
  const after = (words: string) => [stood.current.trimEnd(), words].filter(Boolean).join(' ');
  const talk = useTalk((words) => setText(after(words)));
  const on = talk.on !== 'off', last = talk.on === 'last';
  const press = async () => {
    if (last) return;
    if (on) { await talk.end(); field.current?.focus(); return; }
    if (hearing?.is !== 'ready') { setAsks(!asks); return; }
    setAsks(false); stood.current = text; void talk.begin(); field.current?.focus();
  };
  const end = async () => { const words = await talk.end(); return words === null ? null : after(words); };
  /** Whether the key was for talking. */
  const keys = (e: KeyboardEvent) => {
    if (e.code === 'Space' && e.ctrlKey && !e.shiftKey) { e.preventDefault(); void press(); return true; }
    if (e.key === 'Escape' && on) { e.preventDefault(); e.stopPropagation(); talk.drop(); setText(stood.current); return true; }
    return false;
  };
  const says = on ? 'Stop talking' : 'Talk instead of typing';
  const button = <button className="round speak" aria-pressed={on} disabled={last} style={{ '--loud': talk.loud } as CSSProperties} onClick={() => void press()} aria-label={says} title={on ? says : `${says} (Ctrl Space)`}>{last ? <span className="spin" /> : <Icon name="mic" />}</button>;
  return { on, last, end, keys, button, says: <>{asks && <NeedsModel onReady={() => setAsks(false)} />}{talk.why && <p className="red why">{talk.why}</p>}</> };
}
