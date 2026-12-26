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
  /** Files the person pastes here, or drops anywhere on the page. */
  onFiles?: ((files: File[]) => void) | undefined;
  /** Files are still coming in. The words wait for them. */
  adding?: boolean;
  /** Stands at the left of the words. */
  before?: ReactNode;
  /** Stands on a line of its own under the box, so the words keep the width: how the agent works and with which model. */
  under?: ReactNode;
  /** Stands in the box already, to read and change before it is sent. */
  first?: string;
  /** Words that came in from elsewhere while it is open, added to what stands there. */
  draft?: { text: string } | undefined;
  /** They stand in the box now, so they don't come again. */
  onDraft?: () => void;
  /** Under this name words that weren't sent stay, also when the box goes away for a moment or stands on another page. */
  keep?: string;
  /** The words as they stand now, for a page that sends them with buttons of its own. Then Enter only makes a new line. */
  onWords?: (text: string) => void;
  /** All of it can be cleared with one press, for words that were spoken. */
  clearable?: boolean;
  /** It is what the page is for, so typing can start right away. */
  focus?: boolean;
}

/** Words that weren't sent yet, also after the program closed. */
const PLACE = 'unsent';
const unsent = new Map<string, string>((() => { try { return Object.entries(JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Record<string, string>); } catch { return []; } })());
export const keepUnsent = (name: string, text: string) => {
  if (text) unsent.set(name, text); else unsent.delete(name);
  try { localStorage.setItem(PLACE, JSON.stringify(Object.fromEntries(unsent))); } catch { /* full: then they stay until the program closes */ }
};
export const hasUnsent = (name: string) => unsent.has(name);
/** The box that stands there now under a name, for words that come back after the page changed. */
const boxes = new Map<string, (back: string) => void>();

export function Composer({ placeholder, onSend, onStop, pointed = [], onDrop, onFiles, adding = false, before, under, first = '', draft, onDraft, keep, focus, clearable, onWords }: Props) {
  const [text, setText] = useState(() => first || (keep && unsent.get(keep)) || '');
  const back = (was: string) => setText((now) => (now.trim() ? `${was}\n${now}` : was));
  useEffect(() => { if (!keep) return; boxes.set(keep, back); return () => { if (boxes.get(keep) === back) boxes.delete(keep); }; });
  const kept = useRef(keep), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => {
    if (kept.current && kept.current !== keep) keepUnsent(kept.current, '');
    kept.current = keep;
    if (keep) keepUnsent(keep, text);
  }, [keep, text]);
  useEffect(() => { onWords?.(text); }, [text]);
  const field = useRef<HTMLTextAreaElement>(null);
  /** Clearing asks first, and what went can come back. */
  const [clears, setClears] = useState(false), [gone, setGone] = useState('');
  const send = () => {
    const all = text;
    if (adding || !all.trim()) return;
    const going = onSend(all);
    setText(''); setClears(false); setGone('');
    if (going instanceof Promise) going.catch(() => { const box = here.current ? back : keep && boxes.get(keep); if (box) box(all); else if (keep) keepUnsent(keep, [all, unsent.get(keep)].filter(Boolean).join('\n')); });
  };
  useEffect(() => { if (pointed.length) field.current?.focus(); }, [pointed.length]);
  useEffect(() => { if (draft?.text) { setText((t) => (t.trim() ? `${t.trimEnd()}\n${draft.text}` : draft.text)); field.current?.focus(); onDraft?.(); } }, [draft]);
  const [over, setOver] = useState(false);
  const take = useRef(onFiles);
  take.current = onFiles;
  const takes = Boolean(onFiles);
  useEffect(() => {
    if (!takes) return;
    const files = (e: DragEvent) => !e.defaultPrevented && e.dataTransfer?.types.includes('Files');
    const on = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true); } else setOver(false); };
    const off = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => { setOver(false); if (!files(e)) return; e.preventDefault(); take.current?.([...e.dataTransfer!.files]); };
    window.addEventListener('dragover', on); window.addEventListener('dragleave', off); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', on); window.removeEventListener('dragleave', off); window.removeEventListener('drop', drop); };
  }, [takes]);
  const hint = over ? 'Drop it here' : pointed.length ? (pointed.every((p) => p.scan) ? 'Say what to do with it' : 'Say what should change about it') : placeholder;
  return (<>
    <div className={over ? 'composer over' : 'composer'}>
      {(pointed.length > 0 || adding) && (
        <ul className="points">
          {pointed.map((p) => (
            <li key={p.id}>{p.picture ? <img src={p.picture} alt="" /> : <span className={p.scan ? undefined : 'amber'}><Icon name={p.scan ? 'docs' : 'alert'} size={14} /></span>}<span className="name">{p.label}</span><button onClick={() => onDrop?.(p.id)} aria-label={`Leave out ${p.label}`}><Icon name="close" size={13} /></button></li>
          ))}
          {adding && <li role="status"><span className="spin" /><span className="name">Adding</span></li>}
        </ul>
      )}
      {before}
      <textarea
        ref={field} autoFocus={focus} rows={1} value={text} placeholder={hint} aria-label={hint} onChange={(e) => { setText(e.target.value); setClears(false); setGone(''); }}
        // words copied from a document come with a picture of them: then the words are meant
        onPaste={(e) => { const all = [...e.clipboardData.files]; if (onFiles && all.length && !e.clipboardData.types.includes('text/plain')) { e.preventDefault(); onFiles(all); } }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !onWords) { e.preventDefault(); send(); } }}
      />
      {clearable && text.trim() && !clears && <button className="button small quiet" onClick={() => setClears(true)}>Clear</button>}
      {onStop && <button className={text.trim() ? 'round second' : 'round'} onClick={() => { send(); onStop(); }} aria-label="Stop" title={text.trim() ? 'Stop it, and let it hear this first' : 'Stop'}><Icon name="stop" /></button>}
      {!onWords && (!onStop || text.trim()) && <button className="round" onClick={() => send()} disabled={!text.trim() || adding} aria-label="Send" title="Send"><Icon name="up" /></button>}
      {clears && text.trim() ? <div className="clears" role="status"><span>Clear the text?</span><button className="button small main" onClick={() => { setGone(text); setText(''); setClears(false); field.current?.focus(); }}>Yes, clear it</button><button className="button small" onClick={() => setClears(false)}>No</button></div>
        : gone && !text && <div className="clears soft" role="status">Cleared the text.<button className="link" onClick={() => { setText(gone); setGone(''); }}>Bring it back</button></div>}
    </div>
    {under && <div className="boxline">{under}</div>}
  </>);
}
