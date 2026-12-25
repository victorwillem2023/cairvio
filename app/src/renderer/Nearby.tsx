import { useEffect, useRef, useState } from 'react';
import type { Nearby as Found } from '../shared/types';
import { Icon } from './Icon';
import { Address, Arrived, OnlineRows, useBringing } from './Online';
import { day } from './Scripts';
import { said } from './Studio';

const { cairvio } = window;
/** What was found last time, so the list is there at once while it is looked through again. */
let before: Found[] = [];

/** The projects on this computer that aren't open here yet. */
export function Nearby({ onOpen }: { onOpen: (path: string) => Promise<void> }) {
  const way = useBringing(), [many, setMany] = useState(0);
  const [list, setList] = useState(before);
  const [state, setState] = useState<'looking' | 'all' | 'part'>('looking');
  const [words, setWords] = useState('');
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.nearby().then((n) => { before = n.found; if (here) { setList(n.found); setState(n.all ? 'all' : 'part'); } }, (e) => { if (here) { setState('part'); setWhy(said(e)); } });
    return () => { here = false; };
  }, []);
  const asked = words.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const seen = list.filter((f) => asked.every((w) => f.path.toLowerCase().includes(w)));
  const open = (f: Found | undefined) => { if (f) { setWhy(''); onOpen(f.path).catch((e) => setWhy(said(e))); } };
  if (way.came) return <Arrived came={way.came} onOpen={onOpen} />;
  return (
    <section className="nearby" aria-label="Your projects">
      {(list.length + many > 7 || words) && <label><Icon name="search" /><input autoFocus value={words} placeholder="Find a project" aria-label="Find a project" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (asked.length) open(seen[0]); } }} /></label>}
      {seen.length > 0 && many > 0 && <h3>On this computer</h3>}
      {seen.length > 0 && <ul>{seen.map((f) => <li key={f.path}><button onClick={() => open(f)}><Icon name="folder" /><span className="name">{f.name}<small title={f.path}>{f.path}</small></span><small>{day(f.at)}</small></button></li>)}</ul>}
      <p className="soft" role="status">{why || (state === 'looking' ? <><span className="spin" /> Looking for projects on this computer</>
        : list.length && !seen.length ? 'No project here is called that.'
        : state === 'part' ? 'Not every folder could be looked through. Choose the folder yourself if yours is missing.'
        : list.length ? '' : 'No other projects with git were found on this computer.')}</p>
      <OnlineRows here={list} sure={state === 'all'} words={asked} way={way} onMany={setMany} />
      <Address way={way} />
    </section>
  );
}

/** Opens another project: one that was found, or a folder the person picks. */
export function Opening({ onOpen, onClose }: { onOpen: (path?: string) => Promise<void>; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const other = useRef<HTMLButtonElement>(null);
  useEffect(() => { box.current?.showModal(); if (!box.current?.querySelector('input')) other.current?.focus(); void cairvio.app.cover(true); return () => { void cairvio.app.cover(false); }; }, []);
  return (
    <dialog className="finder opening" ref={box} aria-label="Open a project" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <header><h2>Open a project</h2><button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button></header>
      <Nearby onOpen={onOpen} />
      <footer><button className="button" ref={other} onClick={() => void onOpen()}>Choose a folder</button></footer>
    </dialog>
  );
}
