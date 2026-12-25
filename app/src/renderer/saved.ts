import { useEffect, useState } from 'react';

const { cairvio } = window;
/** Saves a version as a picture, and says where it stands now. Those words go when another version is opened. */
export function useSaved(id: string, version: string | null) {
  const [kept, setKept] = useState('');
  useEffect(() => setKept(''), [id, version]);
  const save = async (how: Parameters<typeof cairvio.studio.save>[2]) => { setKept(''); const at = version && await cairvio.studio.save(id, version, how); if (at) setKept(`Saved as ${at}.`); };
  return [kept, save] as const;
}
