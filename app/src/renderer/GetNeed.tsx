import { useState } from 'react';
import { said } from './Notes';

const { cairvio } = window;

/** Gets a program that a free tool needs, once the person presses it. `onHere`: it is there now. */
export function GetNeed({ project, tool, need, web, onHere }: { project: string; tool: string; need: string; web: string; onHere: () => void }) {
  const [now, setNow] = useState<'' | 'busy' | 'failed'>('');
  const [why, setWhy] = useState('');
  const get = async () => {
    setNow('busy'); setWhy('');
    try { if (await cairvio.plugins.get(project, tool, need)) { setNow(''); onHere(); return; } } catch (e) { setWhy(said(e)); }
    setNow('failed');
  };
  if (now === 'busy') return <span className="soft thinking"><span className="spin" />Installing {need}, this can take a few minutes</span>;
  return (
    <>
      {now === 'failed' && <span className="amber">{why || `${need} didn’t install.`} You can also <a href={web} target="_blank" rel="noreferrer">get it from its own page</a>. </span>}
      <button className="button small" onClick={() => void get()}>{now === 'failed' ? 'Try again' : `Install ${need}`}</button>
    </>
  );
}
