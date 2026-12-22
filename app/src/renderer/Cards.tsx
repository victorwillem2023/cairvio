import { useEffect, useState } from 'react';
import type { CardList, Project, SessionInfo } from '../shared/types';
import { Composer } from './Composer';
import { Icon } from './Icon';

const { cairvio } = window;

export function Cards({ project, busy, onOpen }: { project: Project; busy: SessionInfo[]; onOpen: (id: string) => void }) {
  const [list, setList] = useState<CardList | null>(null);
  const [find, setFind] = useState('');
  useEffect(() => { void cairvio.cards(project.path).then(setList); }, [project.path]);

  const words = find.trim().toLowerCase();
  const cards = list?.ok ? list.cards.filter((c) => !words || `#${c.number} ${c.title}`.toLowerCase().includes(words)) : [];
  const sessionFor = (n: number) => busy.find((s) => s.project === project.path && s.card === n);

  return (
    <main className="main">
      <header className="top">
        <h1>What’s next</h1>
        {list?.ok && list.cards.length > 0 && (
          <label className="find"><Icon name="search" size={15} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a card" aria-label="Find a card" /></label>
        )}
      </header>
      <div className="scroll">
        <div className="column">
          {!project.cairvio && <p className="notice">Cairvio isn’t switched on in this project, so a commit won’t wait for your yes here.</p>}
          {!list && <p className="soft">Reading your cards…</p>}
          {list && !list.ok && <p className="notice">{list.why} You can still say below what you want.</p>}
          {list?.ok && !cards.length && <p className="soft">{words ? 'No card with those words.' : 'No open cards. Say below what you want to make.'}</p>}
          <ul className="cards">
            {cards.map((c) => {
              const s = sessionFor(c.number);
              return (
                <li key={c.number}>
                  <button className="card" onClick={async () => onOpen(s ? s.id : await cairvio.begin({ project: project.path, card: c }))}>
                    <span className="meta">#{c.number}{c.labels.slice(0, 2).map((l) => <span key={l} className="tag">{l}</span>)}</span>
                    <strong>{c.title}</strong>
                    <span className="soft">{c.summary}</span>
                    <span className="go">{s ? 'Open' : 'Start'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <footer className="dock"><div className="column">
        <Composer placeholder="Or say what you want to make" onSend={async (text) => onOpen(await cairvio.begin({ project: project.path, text }))} />
      </div></footer>
    </main>
  );
}
