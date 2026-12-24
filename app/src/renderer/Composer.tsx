import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Pointed } from '../shared/types';
import { Icon } from './Icon';

interface Props {
  placeholder: string;
  /** When it answers with a promise that fails, the words come back in the box. */
  onSend: (text: string) => unknown;
  onStop?: (() => void) | undefined;
  /** What the person pointed at in their app, sent along with the words. */
  pointed?: Pointed[];
  onDrop?: (id: string) => void;
  /** Stands at the left of the words. */
  before?: ReactNode;
  /** Stands in the box already, to read and change before it is sent. */
  first?: string;
  /** Words that came in from elsewhere while it is open, added to what stands there. */
  draft?: { text: string } | undefined;
  /** Under this name words that weren't sent stay, also when the box goes away for a moment or stands on another page. */
  keep?: string;
  /** It is what the page is for, so typing can start right away. */
  focus?: boolean;
}

const unsent = new Map<string, string>();
/** The box that stands there now under a name, for words that come back after the page changed. */
const boxes = new Map<string, (back: string) => void>();

export function Composer({ placeholder, onSend, onStop, pointed = [], onDrop, before, first = '', draft, keep, focus }: Props) {
  const [text, setText] = useState(() => first || (keep && unsent.get(keep)) || '');
  const back = (was: string) => setText((now) => (now.trim() ? `${was}\n${now}` : was));
  useEffect(() => { if (!keep) return; boxes.set(keep, back); return () => { if (boxes.get(keep) === back) boxes.delete(keep); }; });
  useEffect(() => { if (keep) { if (text) unsent.set(keep, text); else unsent.delete(keep); } }, [keep, text]);
  const field = useRef<HTMLTextAreaElement>(null);
  const send = () => {
    if (!text.trim()) return;
    const going = onSend(text);
    setText('');
    if (going instanceof Promise) going.catch(() => { const box = keep ? boxes.get(keep) : back; if (box) box(text); else unsent.set(keep!, [text, unsent.get(keep!)].filter(Boolean).join('\n')); });
  };
  useEffect(() => { if (pointed.length) field.current?.focus(); }, [pointed.length]);
  useEffect(() => { if (draft?.text) { setText((t) => (t.trim() ? `${t.trimEnd()}\n${draft.text}` : draft.text)); field.current?.focus(); } }, [draft]);
  const hint = pointed.length ? (pointed.every((p) => p.scan) ? 'Say what to do with it' : 'Say what should change about it') : placeholder;
  return (
    <div className="composer">
      {pointed.length > 0 && (
        <ul className="points">
          {pointed.map((p) => (
            <li key={p.id}>{p.picture ? <img src={p.picture} alt="" /> : <span className={p.scan ? undefined : 'amber'}><Icon name={p.scan ? 'docs' : 'alert'} size={14} /></span>}<span className="name">{p.label}</span><button onClick={() => onDrop?.(p.id)} aria-label={`Leave out ${p.label}`}><Icon name="close" size={13} /></button></li>
          ))}
        </ul>
      )}
      {before}
      <textarea
        ref={field} autoFocus={focus} rows={1} value={text} placeholder={hint} aria-label={hint} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
      />
      {onStop && <button className={text.trim() ? 'round halt' : 'round'} onClick={() => { send(); onStop(); }} aria-label="Stop" title={text.trim() ? 'Stop it, and let it hear this first' : 'Stop'}><Icon name="stop" /></button>}
      {(!onStop || text.trim()) && <button className="round" onClick={send} disabled={!text.trim()} aria-label="Send" title="Send"><Icon name="up" /></button>}
    </div>
  );
}
