import { useState } from 'react';
import type { Pointed, Project } from '../shared/types';
import { ask, SKILLS } from '../shared/skills';
import { Composer } from './Composer';
import { Menu, type Item } from './Menu';
import { ScanButton, useScans } from './Scan';
import { said } from './Studio';

const { cairvio } = window;

/** What the box can do with the words, besides building it. */
const WITH_WORDS: Item[] = [{ value: '', label: 'Build it' }, ...SKILLS.flatMap((s) => (s.box ? [{ value: s.name, label: s.box }] : []))];

/** The box to say something in. It starts a session, and stands at the same place on every page of a project that has no box of its own there. */
export function Say({ project, onOpen }: { project: Project; onOpen: (id: string) => void }) {
  /** The skill the words are for; empty builds it. */
  const [box, setBox] = useState('');
  /** What the phone sent for the words. */
  const [scans, setScans] = useState<Pointed[]>([]);
  useScans({ project: project.path }, setScans);
  const [why, setWhy] = useState('');
  const send = async (text: string) => {
    setWhy('');
    try { onOpen(await cairvio.begin({ project: project.path, ...(box ? ask(box, text) : { text }) }, scans.map((p) => p.id))); } catch (e) { setWhy(said(e)); throw e; }
  };
  return (
    <>
      {why && <p className="notice" role="alert">{why}</p>}
      <Composer placeholder={SKILLS.find((s) => s.name === box)?.needs ?? 'Say what you want to make'} pointed={scans} onDrop={(id) => void cairvio.scan.drop(id)}
        before={<>{project.cairvio && <Menu label="What to do with it" items={WITH_WORDS} value={box} onPick={setBox} className="quiet" />}<ScanButton into={{ project: project.path }} got={scans.length} /></>} onSend={send} />
    </>
  );
}
