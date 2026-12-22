import { useState } from 'react';
import { Icon } from './Icon';

export function Composer({ placeholder, onSend, onStop }: { placeholder: string; onSend: (text: string) => void; onStop?: (() => void) | undefined }) {
  const [text, setText] = useState('');
  const send = () => { if (text.trim()) { onSend(text); setText(''); } };
  return (
    <div className="composer">
      <textarea
        rows={1} value={text} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
      />
      {onStop && !text.trim()
        ? <button className="round" onClick={onStop} aria-label="Stop"><Icon name="stop" /></button>
        : <button className="round" onClick={send} disabled={!text.trim()} aria-label="Send"><Icon name="up" /></button>}
    </div>
  );
}
