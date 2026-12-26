import { useEffect, useRef, useState } from 'react';
import { isFullyProtected, needsProtection, remotePlaceName, type ProtectStatus } from '../../shared/protect';
import type { Project } from '../../shared/types';
import { Icon } from '../Icon';
import { Line } from './rows';

const { cairvio } = window;
const cleanError = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');

/** Badge showing whether one side (this computer or GitHub) is protected. */
function StateMark({ state, unsupported }: { state: ProtectStatus['local'] | ProtectStatus['remote']; unsupported?: boolean }) {
  if (state === 'on') return <span className="green mark"><Icon name="ok" size={14} />Protected</span>;
  if (state === 'no-remote') return <span className="soft">Not connected</span>;
  if (state === 'other') return <span className="amber mark"><Icon name="alert" size={14} />Custom hook</span>;
  if (state === 'unavailable') return unsupported ? <span className="soft">Not managed here</span> : <span className="amber mark"><Icon name="alert" size={14} />Needs setup</span>;
  return <span className="amber mark"><Icon name="alert" size={14} />Not protected</span>;
}

/** Status banner, local/remote rows, and action buttons once protection status is loaded. */
function ProtectBody({ status, busy, onApply, onRecheck }: { status: ProtectStatus; busy: boolean; onApply: () => void; onRecheck: () => void }) {
  return (
    <>
      {isFullyProtected(status)
        ? <p className="green mark"><Icon name="ok" size={14} />{status.summary}</p>
        : <p className="notice" role="status"><span className="amber mark"><Icon name="alert" size={14} />{status.summary}</span></p>}
      <ul className="lines">
        <Line name="On this computer" about={status.localDetail}><StateMark state={status.local} /></Line>
        <Line name={remotePlaceName(status)} about={status.remoteDetail}><StateMark state={status.remote} unsupported={status.host === 'other'} /></Line>
      </ul>
      <div className="choices">
        {needsProtection(status) && (
          <button type="button" className="button main" disabled={busy} onClick={onApply}>
            {busy && <span className="spin" />}Protect this branch
          </button>
        )}
        <button type="button" className="button quiet" disabled={busy} onClick={onRecheck}>Check again</button>
      </div>
    </>
  );
}

/** Branch protection status and one-click guard for the project's default branch. */
export function BranchProtect({ project, refreshKey = 0 }: { project: Project; /** Increment to re-check after saving remote settings. */ refreshKey?: number }) {
  const [status, setStatus] = useState<ProtectStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [why, setWhy] = useState('');
  const lastProject = useRef(project.path);

  useEffect(() => {
    let here = true;
    if (lastProject.current !== project.path) {
      lastProject.current = project.path;
      setStatus(null);
    }
    setLoading(true);
    setWhy('');
    cairvio.protect.status(project.path).then(
      (s) => { if (here) { setStatus(s); setLoading(false); } },
      (e: Error) => { if (here) { setWhy(cleanError(e)); setLoading(false); } },
    );
    return () => { here = false; };
  }, [project.path, refreshKey]);

  const run = async (task: () => Promise<ProtectStatus>) => {
    setBusy(true);
    setWhy('');
    try { setStatus(await task()); } catch (e) { setWhy(cleanError(e)); }
    setBusy(false);
  };

  return (
    <section data-by-hand>
      <h2>Protect {status?.branch ?? 'main'} branch</h2>
      {loading && !status && <p className="soft">Checking branch protection…</p>}
      {why && <p className="notice" role="status">{why}</p>}
      {status && <ProtectBody status={status} busy={busy} onApply={() => void run(() => cairvio.protect.apply(project.path))} onRecheck={() => void run(() => cairvio.protect.status(project.path))} />}
    </section>
  );
}
