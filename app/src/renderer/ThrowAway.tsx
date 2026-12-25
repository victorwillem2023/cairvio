import { useState } from 'react';

/** Throws something away that can't be found back, so it asks once more. */
export function ThrowAway({ what, onDrop }: { what: string; onDrop: () => void }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button className="button quiet" aria-label={`Throw away: ${what}`} onClick={() => setSure(true)}>Throw away</button>;
  return <span className="choices" role="group" aria-label={`Throw away ${what}?`}><button className="button quiet" autoFocus onClick={() => setSure(false)}>Leave it</button><button className="button" onClick={onDrop}>Throw it away</button></span>;
}
