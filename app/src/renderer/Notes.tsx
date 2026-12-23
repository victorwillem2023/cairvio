import { useState } from 'react';
import type { Drawing, Note } from '../shared/types';
import { Icon } from './Icon';

/** What every kind of drawing shares: you point at something, and say what should change there. */
const { cairvio } = window;
export const said = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '') : 'That didn’t work.');

/** Leaves a note at a part, and with `go` has it done at once. */
export function leaveNote(d: Drawing, note: Omit<Note, 'id'>, go: boolean, onTrouble: (why: string) => void) {
  const left = cairvio.studio.note(d.id, note);
  (go ? left.then(() => cairvio.studio.again(d.id, note.version, '', false)) : left).catch((e) => onTrouble(said(e)));
}

export function Ask({ drawing, onNote }: { drawing: boolean; onNote: (text: string, go: boolean) => void }) {
  const [note, setNote] = useState('');
  const leave = (go: boolean) => { if (note.trim()) { onNote(note, go); setNote(''); } };
  return (
    <>
      <textarea rows={2} value={note} placeholder="What should change here?" aria-label="What should change here?" onChange={(e) => setNote(e.target.value)} />
      <div className="choices"><button className="button main" disabled={!note.trim() || drawing} onClick={() => leave(true)}>Change it</button><button className="button" disabled={!note.trim()} onClick={() => leave(false)}>Leave as note</button></div>
    </>
  );
}

export function Notes({ d, notes }: { d: Drawing; notes: Note[] }) {
  if (!notes.length) return null;
  return <ol className="notes">{notes.map((n, i) => <li key={n.id}><b>{i + 1}</b><span><small>{n.part}</small>{n.text}</span><button className="tool" aria-label="Remove this note" onClick={() => cairvio.studio.unnote(d.id, n.id)}><Icon name="close" size={13} /></button></li>)}</ol>;
}
