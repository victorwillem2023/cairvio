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
  const say = (list: string[]) => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`;
  return (
    <div className="notice first" role="alert">
      <div><p>{NO_COMMIT}</p>{look && <p className="soft">{look.files} {look.files === 1 ? 'file goes' : 'files go'} in, and {look.files === 1 ? 'it stays' : 'they stay'} on this computer.{look.left.length > 0 && ` Left out, because they look private: ${say(look.left)}.`}{look.apart.length > 0 && ` Left out, because they have a history of their own: ${say(look.apart)}.`}</p>}
        {look && look.keys.length > 0 && <p className="amber">There seems to be a key or a password in {say(look.keys)}. It goes in, because your app needs that file.</p>}{why && <p className="red">{why}</p>}</div>
      <button className="button main" disabled={busy || !look} onClick={() => void make()}>{busy && <span className="spin" />}Make the first commit</button>
    </div>
  );
}
