import { useEffect, useState, type FormEvent } from 'react';

/** Words that stand there as words, until the person presses them. They are kept on leaving; when that went wrong, what was typed stays. */
export function Words({ text, label, empty, className = '', most = 1000, lines = false, onKeep }: { text: string; label: string; /** Stands there while nothing is written. */ empty: string; className?: string; most?: number; /** Enter makes a new line. */ lines?: boolean; onKeep: (text: string) => Promise<unknown> }) {
  const [now, setNow] = useState(text), [on, setOn] = useState(text);
  // what an agent wrote meanwhile shows, unless the person is typing something else
  useEffect(() => { if (now === on) setNow(text); setOn(text); }, [text]);
  return <textarea className={`pm-words ${className}`} rows={1} value={now} maxLength={most} aria-label={label} placeholder={empty} spellCheck={false} onChange={(e) => setNow(e.target.value)}
    onBlur={() => { if (now.trim() !== text.trim()) void onKeep(now.trim()); }}
    onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setNow(text); const el = e.currentTarget; requestAnimationFrame(() => el.blur()); } else if (e.key === 'Enter' && !lines && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }} />;
}

/** One line to add something with. It empties once that worked. */
export function AddLine({ label, button, most = 200, onAdd }: { label: string; button?: string; most?: number; onAdd: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const send = (e: FormEvent) => { e.preventDefault(); if (text.trim()) void onAdd(text.trim()).then((ok) => { if (ok) setText(''); }); };
  return <form className="addline" onSubmit={send}><input value={text} maxLength={most} placeholder={label} aria-label={label} onChange={(e) => setText(e.target.value)} />{button && <button className="button small" disabled={!text.trim()}>{button}</button>}</form>;
}
