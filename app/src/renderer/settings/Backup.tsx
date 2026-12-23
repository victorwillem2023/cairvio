import { useEffect, useState } from 'react';
import type { Backup as State } from '../../shared/types';
import { Icon } from '../Icon';
import { Line } from './rows';

const { cairvio } = window;
const when = (at: number) => new Date(at).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Where the copy of what git doesn't keep goes, and how to get it back. */
export function Backup() {
  const [b, setB] = useState<State | null>(null);
  const [why, setWhy] = useState('');
  useEffect(() => { void cairvio.backup.read().then(setB); return cairvio.backup.onChange(setB); }, []);
  if (!b) return null;
  const go = (run: Promise<State | void>) => { setWhy(''); run.then((s) => { if (s) setB(s); }, (e: Error) => setWhy(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''))); };
  return (
    <>
      <p className="soft">Your code is safe in git. This keeps the rest: your sessions and what was said in them, your drawings, each project’s plans and cards, and the keys of the Android apps you made. Keep the folder to yourself: who has such a key can make an app that passes for yours. What you said with OpenCode or Antigravity isn’t in it: those programs keep that in a store of their own.</p>
      <ul className="lines">
        <Line name="Where it goes" about={b.folder ?? 'Pick a folder on another drive, or one that OneDrive or Dropbox keeps.'}>
          {b.folder && <button className="button quiet" onClick={() => go(cairvio.backup.off())}>Stop</button>}
          <button className={b.folder ? 'button' : 'button main'} onClick={() => go(cairvio.backup.choose())}>{b.folder ? 'Change' : 'Pick a folder'}</button>
        </Line>
        {b.folder && (
          <Line name={b.at ? `Last one: ${when(b.at)}` : 'No backup yet'} about="It makes one each day you use Cairvio, and keeps the last ten.">
            <button className="button" disabled={b.busy} onClick={() => go(cairvio.backup.now())}>{b.busy && <span className="spin" />}Back up now</button>
          </Line>
        )}
        {b.why && <li className="missing"><span className="amber mark"><Icon name="alert" size={14} />{b.why}</span></li>}
        <Line name="Put a backup back" about="On a new computer, or when something is gone. It only adds what is missing here."><button className="button" onClick={() => go(cairvio.backup.back())}>Pick a backup</button></Line>
      </ul>
      {why && <p className="notice">{why}</p>}
    </>
  );
}
