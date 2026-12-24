import { useEffect } from 'react';
import type { SessionInfo } from '../shared/types';
import { Box } from './Bin';
import { Icon } from './Icon';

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
