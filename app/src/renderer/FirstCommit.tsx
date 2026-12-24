import { useEffect, useState } from 'react';
import { NO_COMMIT, type FirstCommit as Look } from '../shared/first';
import { said } from './Notes';

const { cairvio } = window;

/** Why something didn't go. Where only a first commit is missing, the button that makes it stands under it, and then it goes on. */
export function Refused({ why, project, onDone }: { why: string; project: string; onDone: () => void }) {
  return why.includes(NO_COMMIT) ? <First project={project} onDone={onDone} /> : <p className="notice" role="alert">{why}</p>;
}

function First({ project, onDone }: { project: string; onDone: () => void }) {
  const [look, setLook] = useState<Look | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.first.look(project).then((l) => { if (here) setLook(l); }, (e: unknown) => { if (here) setWhy(said(e)); });
    return () => { here = false; };
  }, [project]);
  const make = async () => { setBusy(true); setWhy(''); try { await cairvio.first.make(project); onDone(); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };
  const { files = 0, left = [] } = look ?? {};
  return (
    <div className="notice held" role="alert">
      <div><p>{NO_COMMIT}</p><p className="soft">{files > 0 && `${files} ${files === 1 ? 'file goes' : 'files go'} in. `}{left.length ? `Left out, because they look private: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}.` : 'Files with keys or passwords, like .env, stay out of it.'} It stays on this computer.</p></div>
      {why && <p className="red">{why}</p>}
      <button className="button main" disabled={busy} onClick={() => void make()}>{busy && <span className="spin" />}Make the first commit</button>
    </div>
  );
}
