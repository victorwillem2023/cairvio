import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Pointed } from '../shared/types';
import { Icon } from './Icon';

interface Props {
  placeholder: string;
  onSend: (text: string) => void;
  onStop?: (() => void) | undefined;
  /** What the person pointed at in their app, sent along with the words. */
  pointed?: Pointed[];
  onDrop?: (id: string) => void;
  /** Stands at the left of the words. */
  before?: ReactNode;
}

export function Composer({ placeholder, onSend, onStop, pointed = [], onDrop, before }: Props) {
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const send = () => { if (text.trim()) { onSend(text); setText(''); } };
  useEffect(() => { if (pointed.length) field.current?.focus(); }, [pointed.length]);
  const hint = pointed.length ? 'Say what should change about it' : placeholder;
  return (
    <div className="composer">
      {pointed.length > 0 && (
        <ul className="points">
          {pointed.map((p) => (
            <li key={p.id}>{p.picture ? <img src={p.picture} alt="" /> : <span className="amber"><Icon name="alert" size={14} /></span>}<span className="name">{p.label}</span><button onClick={() => onDrop?.(p.id)} aria-label={`Leave out ${p.label}`}><Icon name="close" size={13} /></button></li>
          ))}
        </ul>
      )}
      {before}
      <textarea
        ref={field} rows={1} value={text} placeholder={hint} aria-label={hint} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
      />
      {onStop && !text.trim()
        ? <button className="round" onClick={onStop} aria-label="Stop"><Icon name="stop" /></button>
        : <button className="round" onClick={send} disabled={!text.trim()} aria-label="Send"><Icon name="up" /></button>}
    </div>
  );
}
