import { useState } from 'react';
import type { Card, CardKey } from '../shared/types';
import { keyOf, type Spot } from './board';
import { said } from './Studio';
import './together.css';

/** Starts all cards that don't get in each other's way with one press. Each makes its own plan and waits for a yes to it. `still`: which of them fit now. */
export function Together({ spots, still, start, onWhy }: { spots: Spot[]; still: () => Promise<CardKey[]>; start: (card: Card) => Promise<string>; onWhy: (why: string) => void }) {
  const [busy, setBusy] = useState(false);
  if (!spots.length) return null;
  const go = async () => {
    setBusy(true);
    onWhy('');
    let at = 0;
    try {
      const fit = await still();
      if (spots.some((s) => !fit.includes(keyOf(s.card)))) { onWhy('Something changed since the board was read, so nothing started. This is how it stands now.'); return; }
      // one after the other, so what stops one doesn't come back for each of them
      for (; at < spots.length; at++) await start(spots[at]!.card);
    } catch (e) { onWhy(`${at ? `${at} of ${spots.length} started. ` : ''}“${spots[at]!.card.title}” didn’t start: ${said(e)}`); } finally { setBusy(false); }
  };
  return (
    <section className="fits-beside" aria-label="Side by side">
      <p><strong>These {spots.length} can run side by side</strong><span className="soft">{spots.map((s) => s.card.title).join(' · ')}</span><span className="dim">Cairvio expects them to change different files. Each makes a plan first and waits for your yes.</span></p>
      <button className="button" disabled={busy} title={spots.map((s) => `#${keyOf(s.card)} ${s.card.title}`).join('\n')} onClick={() => void go()}>{busy && <span className="spin" />}{spots.length === 2 ? 'Start both' : `Start all ${spots.length}`}</button>
    </section>
  );
}
