import { useState } from 'react';
import './likes.css';

/** None of these: three others. Saying what was wrong is never needed. */
export function Others({ label, onOthers }: { label: string; onOthers: (why: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="button" onClick={() => setOpen(true)}>{label}</button>;
  return (
    <form className="others" onSubmit={(e) => { e.preventDefault(); setOpen(false); onOthers(String(new FormData(e.currentTarget).get('why') ?? '')); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}>
      <input name="why" autoFocus maxLength={240} placeholder="What’s wrong with them? (optional)" aria-label="What’s wrong with them?" />
      <button className="button main">Draw three others</button>
    </form>
  );
}
