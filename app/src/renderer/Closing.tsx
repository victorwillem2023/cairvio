import { useEffect, useState } from 'react';
import type { DiscardLook, SessionInfo } from '../shared/types';
import { Box } from './Bin';
import { Icon } from './Icon';

const { cairvio } = window;

/** Asks first: the agent still works, runs something, or goes on by itself later. */
export function StopFirst({ s, onYes, onClose }: { s: SessionInfo; onYes: () => void; onClose: () => void }) {
  return (
    <Box label="Close this session" className="throwing" onClose={onClose}>
      <h2>Stop it and close?</h2>
      <p className="soft">“{s.title}” {s.state === 'working' ? 'is still working' : s.wakeAt ? 'goes on by itself later' : s.alarm ? 'set itself an alarm, or watches something' : (s.agent ?? 'claude') !== 'claude' ? 'can still have something running' : 'is in the middle of something'}. What it did stays, and you can open it again.</p>
      <div className="choices"><button className="button" onClick={onClose}>Cancel</button><button className="button main" onClick={onYes}>Stop and close</button></div>
    </Box>
  );
}

/** Asks first before permanently deleting a session's uncommitted files or unmerged commits. */
export function DiscardFirst({ s, look, onYes, onClose }: { s: SessionInfo; look: DiscardLook; onYes: () => void; onClose: () => void }) {
  const parts = [
    look.loose.length ? `${look.loose.length} uncommitted ${look.loose.length === 1 ? 'file' : 'files'}` : '',
    look.unmerged.length ? `${look.unmerged.length} unmerged ${look.unmerged.length === 1 ? 'commit' : 'commits'}` : '',
  ].filter(Boolean).join(' and ');
  return (
    <Box label="Discard this session" className="throwing" onClose={onClose}>
      <h2>Discard this session?</h2>
      <p className="soft">“{s.title}” still has {parts || 'unsaved changes'}. Discarding it removes its folder and branch for good.</p>
      <div className="choices"><button className="button" onClick={onClose}>Cancel</button><button className="button main" data-by-hand onClick={onYes}>Discard for good</button></div>
    </Box>
  );
}

/** Manages discarding a closed session, showing a confirmation box when unsaved or unmerged work would be lost. */
export function useDiscard(sessions: SessionInfo[], setOpenId: (fn: (now: string | null) => string | null) => void) {
  const [ask, setAsk] = useState<{ id: string; look: DiscardLook } | null>(null);
  const run = async (id: string, sure = false) => {
    const res = await cairvio.discard(id, sure);
    if (!res.discarded) { setAsk({ id, look: res }); return; }
    setAsk(null);
    setOpenId((now) => (now === id ? null : now));
  };
  const target = ask && sessions.find((s) => s.id === ask.id);
  const box = target && ask ? <DiscardFirst s={target} look={ask.look} onYes={() => void run(target.id, true)} onClose={() => setAsk(null)} /> : null;
  return { discard: (id: string) => void run(id), box };
}

/** Said after a press on close, with the way back. */
export function Closed({ s, onBack, onClose }: { s: SessionInfo; onBack: () => void; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 10_000); return () => clearTimeout(t); }, []);
  return (
    <div className="thrown" role="status">
      <span>“{s.title}” is closed. You find it under Closed</span>
      <button className="button small" onClick={onBack}><Icon name="undo" size={14} />Undo</button>
      <button className="tool" aria-label="Hide this" onClick={onClose}><Icon name="close" size={14} /></button>
    </div>
  );
}
