import { useEffect, useState } from 'react';
import type { AppState, Pointed } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;

/** Beside the words while the app is open: click what isn't right in it, instead of describing it. A second press stops. */
export function PointButton({ onPointed }: { onPointed: (p: Pointed) => void }) {
  const [app, setApp] = useState<AppState | null>(null);
  useEffect(() => cairvio.app.onState(setApp), []);
  useEffect(() => cairvio.app.onGone(() => setApp(null)), []);
  if (!app?.url || app.drawing) return null;
  const point = async () => { const p = await cairvio.app.point().catch(() => null); if (p) onPointed(p); };
  return <button className={`button small spot ${app.pointing ? 'on' : ''}`} aria-pressed={app.pointing} disabled={app.loading && !app.pointing} title="Click what isn’t right in your app, then say what should change" onClick={() => void point()}><Icon name="point" size={14} />{app.pointing ? 'Click it in your app' : 'Point'}</button>;
}
