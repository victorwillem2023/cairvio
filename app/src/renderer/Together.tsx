import { useState } from 'react';
import type { Card } from '../shared/types';
import { keyOf, type Spot } from './board';
import { said } from './Studio';
import './together.css';

/** Starts all cards that don't get in each other's way with one press. Each makes its own plan and waits for a yes to it. */
export function Together({ spots, start, onWhy }: { spots: Spot[]; start: (card: Card) => Promise<string>; onWhy: (why: string) => void }) {
  const [busy, setBusy] = useState(false);
  if (!spots.length && !busy) return null;
  const go = async () => {
    setBusy(true);
    onWhy('');
    let at = 0;
    // one after the other, so what stops one doesn't come back for each of them
    try { for (; at < spots.length; at++) await start(spots[at]!.card); } catch (e) { onWhy(`${at ? `${at} of ${spots.length} started. ` : ''}“${spots[at]!.card.title}” didn’t start: ${said(e)}`); } finally { setBusy(false); }
  };
  return (
    <section className="fits-beside" aria-label="Side by side">
      <p><strong>These {spots.length} can run side by side</strong><span className="soft">{spots.map((s) => s.card.title).join(' · ')}</span><span className="dim">Cairvio expects them to change different files. Each makes a plan first and waits for your yes.</span></p>
      <button className="button" disabled={busy} title={spots.map((s) => `#${keyOf(s.card)} ${s.card.title}`).join('\n')} onClick={() => void go()}>{busy && <span className="spin" />}{spots.length === 2 ? 'Start both' : `Start all ${spots.length}`}</button>
    </section>
  );
}
