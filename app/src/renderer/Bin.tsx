import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Binned, Project, Throwing } from '../shared/types';
import { Icon } from './Icon';
import { Line } from './settings/rows';
import { said } from './Studio';
import './bin.css';

const { cairvio } = window;
const DAY = 86_400_000;

export function Box({ label, className, onClose, children }: { label: string; className: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  // the person's own app lies above the page, and would hide this
  useEffect(() => { box.current?.showModal(); void cairvio.app.cover(true); return () => { void cairvio.app.cover(false); }; }, []);
  return <dialog className={`trycard ${className}`} ref={box} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>{children}</dialog>;
}

const ONLINE: Record<Throwing['online'], string> = {
  all: 'Everything in git is online too, and stays there.',
  part: 'Some work in it is only on this computer. What is online stays there.',
  none: 'This is the only copy: it isn’t online anywhere.',
};

/** Asks once what should go. After that there is an Undo, and the bin. */
export function ThrowAway({ project, onDone, onClose }: { project: Project; onDone: (path: string) => Promise<void>; onClose: () => void }) {
  const [look, setLook] = useState<Throwing | null>(null);
  const [files, setFiles] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let here = true;
    cairvio.bin.look(project.path).then((l) => { if (here) { setLook(l); setFiles(l.made && !l.stays); } }, (e) => { if (here) setWhy(said(e)); });
    return () => { here = false; };
  }, [project.path]);
  const go = async () => {
    setBusy(true); setWhy('');
    try { await cairvio.bin.put(project.path, files); await onDone(project.path); } catch (e) { setWhy(said(e)); setBusy(false); }
  };
  return (
    <Box label={`Throw away ${project.name}`} className="throwing" onClose={onClose}>
      <h2><Icon name="bin" />Throw away {project.name}?</h2>
      {look ? <>
        <div className="how-far" role="radiogroup" aria-label="What should go?">
          <label><input type="radio" name="goes" checked={!files} onChange={() => setFiles(false)} /><span>Only take it out of Cairvio<small>Its folder stays on your computer. {look.linked ? 'You can put it back as it was for 30 days. Then Cairvio’s own files go out of it too, with one commit on this computer. Nothing is pushed.' : 'You can open it again whenever you want.'}</small></span></label>
          <label><input type="radio" name="goes" checked={files} disabled={Boolean(look.stays)} onChange={() => setFiles(true)} /><span>Throw its folder away too<small>{look.stays ?? `It stays in Cairvio’s bin for 30 days. Then the folder${look.sessions ? ` and the ${look.sessions === 1 ? 'folder of 1 session' : `folders of ${look.sessions} sessions`} beside it go` : ' goes'} to your computer’s own bin, and Cairvio forgets its sessions and drawings.`}</small></span></label>
        </div>
        {files && <p className={`mark ${look.online === 'all' ? 'soft' : 'amber'}`}><Icon name={look.online === 'all' ? 'web' : 'alert'} size={14} />{ONLINE[look.online]}</p>}
        {files && look.whole && <p className="soft">{look.whole.length === 1 ? 'This other project in its folder goes too' : 'These other projects in its folder go too'}: {look.whole.slice(0, 5).join(', ')}{look.whole.length > 5 ? ` and ${look.whole.length - 5} more` : ''}</p>}
        {files && look.apart && <p className="soft">This project had another name or place before. {look.apart.length === 1 ? 'This folder of a session is from then, and stays' : 'These folders of sessions are from then, and stay'}: {look.apart.join(', ')}</p>}
      </> : !why && <p className="soft"><span className="spin" /> Looking at what is in it</p>}
      {why && <p className="notice" role="alert">{why}</p>}
      <div className="choices"><button className="button" onClick={onClose}>Cancel</button><button className="button main" disabled={!look || busy} onClick={() => void go()}>{busy && <span className="spin" />}{files ? 'Throw away' : 'Take it out'}</button></div>
    </Box>
  );
}

const left = (until: number) => { const n = Math.ceil((until - Date.now()) / DAY); return n > 1 ? `${n} days left` : n === 1 ? '1 day left' : 'Goes today'; };

/** What was thrown away, and the way back. */
export function Bin({ all, onBack, onClose }: { all: Binned[]; onBack: (path: string) => Promise<void>; onClose: () => void }) {
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const go = async (path: string, run: Promise<void>) => { setBusy(path); setWhy(''); try { await run; } catch (e) { setWhy(said(e)); } setBusy(null); setSure(null); };
  return (
    <Box label="Bin" className="in-bin" onClose={onClose}>
      <header><h2><Icon name="bin" />Bin</h2><button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button></header>
      {all.length ? <ul className="lines">{all.map((b) => (
        <Line key={b.path} name={b.name} about={<><span className="stands">{b.path}</span><br />{b.why ? <span className="amber">{b.why}</span> : b.away ? 'Its folder isn’t there now' : `${left(b.until)}. ${b.files ? 'Then its folder goes to your computer’s own bin' : sure === b.path ? 'This takes Cairvio’s own files out of it, with one commit on this computer. Its folder stays, and nothing is pushed' : 'Its folder stays'}`}</>}>
          {(sure === b.path
            ? <button className="button" disabled={busy !== null} onClick={() => void go(b.path, cairvio.bin.now(b.path))}>{busy === b.path && <span className="spin" />}{b.files ? 'Yes, throw away' : 'Yes, unlink'}</button>
            : <button className="button quiet" disabled={busy !== null} onClick={() => setSure(b.path)}>{b.files ? 'Throw away now' : 'Unlink now'}</button>)}
          <button className="button" disabled={busy !== null || Boolean(b.away)} onClick={() => void go(b.path, onBack(b.path))}>Put back</button>
        </Line>
      ))}</ul> : <p className="soft">The bin is empty.</p>}
      {why && <p className="notice" role="alert">{why}</p>}
    </Box>
  );
}

/** Right after it: one press brings it back. */
export function Thrown({ one, onBack, onClose }: { one: Binned; onBack: (path: string) => Promise<void>; onClose: () => void }) {
  const [why, setWhy] = useState('');
  useEffect(() => { const t = setTimeout(onClose, 15_000); return () => clearTimeout(t); }, []);
  return (
    <div className="thrown" role="status">
      <span>{why || (one.files ? `${one.name} is in the bin for 30 days` : `${one.name} is out of Cairvio. Its folder is still there`)}</span>
      <button className="button small" onClick={() => onBack(one.path).catch((e) => setWhy(said(e)))}><Icon name="undo" size={14} />Undo</button>
      <button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button>
    </div>
  );
}
