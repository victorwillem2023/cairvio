import { useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { cleared } from '../shared/clear';
import { Icon } from './Icon';
import { NeedsModel } from './NeedsModel';
import { useHearing, useTalk } from './talk';

/** Talking into a message box: the words come behind what stands there, and only the person sends them. “Clear everything” or a press empties the box after a yes, and one press brings it back. */
export function useSpoken(text: string, setText: (text: string) => void, field: RefObject<HTMLTextAreaElement | null>) {
  const hearing = useHearing();
  /** The microphone was pressed before there was a model for it. */
  const [asks, setAsks] = useState(false);
  /** Whether to clear the box, not answered yet. `nth`: it was said in the talk that goes on. */
  const [wants, setWants] = useState<{ rest: string; nth?: number } | null>(null);
  /** What a clearing took away. It stays at hand until the words are sent or the next talk begins. */
  const [gone, setGone] = useState('');
  /** Words in the box were spoken, so clearing them is one press away. */
  const [spoke, setSpoke] = useState(false);
  /** What stood in the box before the talking began, what was said since, and what was pressed on a question about it. */
  const stood = useRef(''), words = useRef(''), pressed = useRef<boolean[]>([]);
  const behind = (said: string) => [stood.current.trimEnd(), said].filter(Boolean).join(' ');
  /** Everything said so far, read once more: an earlier word can have changed. */
  const read = (said: string) => {
    words.current = said;
    const c = cleared(said, pressed.current), all = c.gone === undefined ? behind(c.text) : c.text;
    setWants(c.asks ?? null); setGone(c.gone === undefined ? '' : behind(c.gone)); setText(all);
    return { all, asks: Boolean(c.asks) };
  };
  const talk = useTalk((said) => void read(said));
  const on = talk.on !== 'off', last = talk.on === 'last';
  /** Gives nothing back while there is a question: then the words aren't sent yet either. */
  const end = async () => {
    const said = await talk.end();
    if (said === null) return null;
    const { all, asks: open } = read(said);
    setSpoke(true);
    return open ? null : all;
  };
  const press = async () => {
    if (last) return;
    if (on) { await end(); field.current?.focus(); return; }
    if (hearing?.is !== 'ready') { setAsks(!asks); return; }
    setAsks(false); setGone(''); setWants(null); stood.current = text; pressed.current = []; words.current = '';
    void talk.begin(); field.current?.focus();
  };
  const answer = (yes: boolean) => {
    if (on && wants?.nth !== undefined) { pressed.current[wants.nth] = yes; read(words.current); return; }
    if (yes) { setGone(text); setText(wants?.rest ?? ''); }
    setWants(null); field.current?.focus();
  };
  const back = () => { setText([gone.trimEnd(), text].filter(Boolean).join(' ')); setGone(''); field.current?.focus(); };
  /** The words went out, so there is nothing to clear or to bring back. */
  const sent = () => { setGone(''); setSpoke(false); setWants(null); };
  /** Whether the key was for talking. */
  const keys = (e: KeyboardEvent) => {
    if (e.code === 'Space' && e.ctrlKey && !e.shiftKey) { e.preventDefault(); void press(); return true; }
    if (e.key === 'Escape' && on) { e.preventDefault(); e.stopPropagation(); talk.drop(); setText(stood.current); setWants(null); setGone(''); return true; }
    return false;
  };
  const says = on ? 'Stop talking' : 'Talk instead of typing';
  const button = <button className="round speak" aria-pressed={on} disabled={last} style={{ '--loud': talk.loud } as CSSProperties} onClick={() => void press()} aria-label={says} title={on ? says : `${says} (Ctrl Space)`}>{last ? <span className="spin" /> : <Icon name="mic" />}</button>;
  const clears = !on && spoke && text.trim() && !wants ? <button className="button small quiet" onClick={() => setWants({ rest: '' })}>Clear</button> : null;
  const line = wants ? <div className="clears" role="status"><span>Clear the text?{on && <span className="soft"> Say yes or no, or press it.</span>}</span><button className="button small main" disabled={last} onClick={() => answer(true)}>Yes, clear it</button><button className="button small" disabled={last} onClick={() => answer(false)}>No</button></div>
    : !on && gone ? <div className="clears soft" role="status">Cleared the text.<button className="link" onClick={back}>Bring it back</button></div> : null;
  return { on, last, waits: Boolean(wants), end, sent, /** Who types on has answered with that. */ typed: () => setWants(null), keys, button, clears, says: <>{line}{asks && <NeedsModel onReady={() => setAsks(false)} />}{talk.why && <p className="red why">{talk.why}</p>}</> };
}
