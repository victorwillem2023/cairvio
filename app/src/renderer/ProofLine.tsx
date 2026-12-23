import { useState } from 'react';
import { Icon } from './Icon';

const { cairvio } = window;

/** The page with all proof of this change. Cairvio makes it by itself, so there is only something to open. */
export function ProofLine({ session }: { session: string }) {
  const [why, setWhy] = useState<string | null>(null);
  return (
    <p className="soft">
      <button className="button small" onClick={() => { setWhy(null); void cairvio.proof(session).then(setWhy, () => setWhy('The proof page couldn’t be opened.')); }}><Icon name="read" size={14} />Open the proof page</button>
      {why && <span role="status"> {why}</span>}
    </p>
  );
}
