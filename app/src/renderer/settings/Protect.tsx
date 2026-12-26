import { useEffect, useState } from 'react';
import { isFullyProtected, needsProtection, remotePlaceName, type ProtectStatus } from '../../shared/protect';
import type { Project } from '../../shared/types';
import { Icon } from '../Icon';
import { Line } from './rows';

const { cairvio } = window;
const cleanError = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');

/** Badge showing whether one side (this computer or GitHub) is protected. */
function StateMark({ state }: { state: ProtectStatus['local'] | ProtectStatus['remote'] }) {
  if (state === 'on') return <span className="green mark"><Icon name="ok" size={14} />Protected</span>;
  if (state === 'no-remote') return <span className="soft">Not connected</span>;
  if (state === 'other') return <span className="amber mark"><Icon name="alert" size={14} />Custom hook</span>;
  if (state === 'unavailable') return <span className="amber mark"><Icon name="alert" size={14} />Needs setup</span>;
  return <span className="amber mark"><Icon name="alert" size={14} />Not protected</span>;
}

/** Branch protection status and one-click guard for the project's default branch. */
export function BranchProtect({ project, refreshKey = 0 }: { project: Project; /** Increment to re-check after saving remote settings. */ refreshKey?: number }) {
  const [status, setStatus] = useState<ProtectStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [why, setWhy] = useState('');

  useEffect(() => {
    let here = true;
    setLoading(true);
    setWhy('');
    cairvio.protect.status(project.path).then(
      (s) => { if (here) { setStatus(s); setLoading(false); } },
      (e: Error) => { if (here) { setWhy(cleanError(e)); setLoading(false); } },
    );
    return () => { here = false; };
  }, [project.path, refreshKey]);

  const apply = async () => {
    setBusy(true);
    setWhy('');
    try { setStatus(await cairvio.protect.apply(project.path)); } catch (e) { setWhy(cleanError(e)); }
    setBusy(false);
  };

  const recheck = async () => {
    setBusy(true);
    setWhy('');
    try { setStatus(await cairvio.protect.status(project.path)); } catch (e) { setWhy(cleanError(e)); }
    setBusy(false);
  };

  const branch = status?.branch ?? 'main';
  return (
    <section data-by-hand>
      <h2>Protect {branch} branch</h2>
      {loading && !status && <p className="soft">Checking branch protection…</p>}
      {why && <p className="notice" role="status">{why}</p>}
      {status && (
        <>
          {isFullyProtected(status)
            ? <p className="green mark"><Icon name="ok" size={14} />{status.summary}</p>
            : <p className="notice" role="status"><span className="amber mark"><Icon name="alert" size={14} />{status.summary}</span></p>}
          <ul className="lines">
            <Line name="On this computer" about={status.localDetail}><StateMark state={status.local} /></Line>
            <Line name={remotePlaceName(status)} about={status.remoteDetail}><StateMark state={status.remote} /></Line>
          </ul>
          <div className="choices">
            {needsProtection(status) && (
              <button type="button" className="button main" disabled={busy} onClick={() => void apply()}>
                {busy && <span className="spin" />}Protect this branch
              </button>
            )}
            <button type="button" className="button quiet" disabled={busy} onClick={() => void recheck()}>Check again</button>
          </div>
        </>
      )}
    </section>
  );
}
