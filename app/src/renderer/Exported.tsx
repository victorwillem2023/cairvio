import { useEffect, useState } from 'react';
import type { Exported } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';

const { cairvio } = window;
const day = (at: number) => new Date(at).toLocaleString([], { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** The games of a project that can be played without Cairvio. `turn`: they are looked up again when it changes. `but`: the file of one that stands beside it already. */
export function Games({ project, turn = 0, but = '' }: { project: string; turn?: number | string; but?: string | undefined }) {
  const [all, setAll] = useState<Exported[]>([]), [why, setWhy] = useState('');
  useEffect(() => { let here = true; cairvio.made.games(project).then((l) => { if (here) setAll(l); }, () => undefined); return () => { here = false; }; }, [project, turn]);
  const rest = all.filter((g) => `${g.name}.exe`.toLowerCase() !== but.toLowerCase());
  if (!rest.length) return null;
  return (
    <section className="exported" aria-label="Ready to give away">
      {rest.map((g) => (
        <div key={g.name} className="line-of">
          <Icon name="folder" />
          <div className="grow"><strong>{g.name}</strong><p className="soft">{g.on === 'Windows' ? 'A Windows game you start with a double click' : g.on === 'Linux' ? 'A game for Linux and the Steam Deck' : 'A game for a Mac, packed in a zip'}, from {day(g.at)}. {Math.max(1, Math.round(g.size / 1e6))} MB.</p></div>
          <button className="button" onClick={() => { setWhy(''); cairvio.made.show(project, g.name).catch((e) => setWhy(said(e))); }}>Show it in its folder</button>
        </div>
      ))}
      {why && <p className="notice" role="status">{why}</p>}
    </section>
  );
}
