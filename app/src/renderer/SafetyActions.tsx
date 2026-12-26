import { useEffect, useRef, useState } from 'react';
import { safetyOffer, type SafetyAction, type SafetyButton, type SafetyConfirm, type SafetyResult, type SafetyStatus } from '../shared/safety';
import type { Answer, Project } from '../shared/types';

const { cairvio } = window;
const plainError = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '') : '') || 'Cairvio could not finish this step.';

function ConfirmBox({ confirm, busy, onConfirm, onCancel }: { confirm: SafetyConfirm; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="safety-confirm" data-by-hand role="region" aria-label={confirm.title}>
      <h3>{confirm.title}</h3>
      {confirm.files.length > 0 && <ul className="told">{confirm.files.map((f) => <li key={f}><span className="dot" /><span className="grow">{f}</span></li>)}</ul>}
      <p className="soft">{confirm.note}</p>
      <div className="choices">
        <button className="button" data-by-hand disabled={busy} onClick={onConfirm}>{confirm.go}</button>
        <button className="button quiet" data-by-hand disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** Owner-only action buttons for How it goes → Safety. Every control carries data-by-hand so automation never presses it. */
export function SafetyActions({ project, id, answer, checking, onRefresh }: {
  project: Project; id: string; answer: Answer | null; checking: boolean; onRefresh: () => void;
}) {
  const [status, setStatus] = useState<SafetyStatus | null>(null);
  const [busy, setBusy] = useState<SafetyAction | null>(null);
  const [confirming, setConfirming] = useState<SafetyButton | null>(null);
  const [result, setResult] = useState<SafetyResult | null>(null);
  const req = useRef(0), active = useRef(project.path);
  active.current = project.path;

  const loadStatus = () => {
    const n = ++req.current;
    void cairvio.safety.status(project.path).then(
      (s) => { if (req.current === n) setStatus(s); },
      () => { if (req.current === n) setStatus(null); },
    );
  };
  useEffect(() => { req.current++; setStatus(null); setConfirming(null); setResult(null); }, [project.path]);
  useEffect(() => { setConfirming(null); setResult(null); }, [id]);
  useEffect(() => { loadStatus(); return () => { req.current++; }; }, [project.path, id, answer?.raw]);

  const run = async (action: SafetyAction) => {
    const path = project.path;
    setBusy(action); setConfirming(null); setResult(null);
    try {
      const res = await cairvio.safety.run(path, action);
      if (active.current !== path) return;
      setResult(res); loadStatus();
      if (res.ok && !res.openedTerminal) onRefresh();
    } catch (e) {
      if (active.current === path) setResult({ ok: false, message: plainError(e) });
    } finally {
      if (active.current === path) setBusy(null);
    }
  };

  const offer = answer ? safetyOffer(id, answer, status) : { buttons: [] };
  if (!offer.buttons.length && !result) return null;

  return (
    <section className="safety-actions" data-by-hand aria-label="Owner safety actions">
      {offer.note && <p className="soft">{offer.note}</p>}
      {offer.buttons.length > 0 && (
        <div className="choices">
          {offer.buttons.map((b) => (
            <button key={b.action} className="button" data-by-hand disabled={busy !== null || checking} onClick={() => (b.confirm ? setConfirming(b) : void run(b.action))}>
              {busy === b.action && <span className="spin" />}
              {busy === b.action ? 'Working…' : b.label}
            </button>
          ))}
        </div>
      )}
      {confirming?.confirm && <ConfirmBox confirm={confirming.confirm} busy={busy !== null} onConfirm={() => void run(confirming.action)} onCancel={() => setConfirming(null)} />}
      {result && <p className={result.ok ? 'safety-ok' : 'notice'} role="status">{result.message}</p>}
    </section>
  );
}
