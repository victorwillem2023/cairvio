import type { Concept, Thought } from '../shared/storm';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { Art } from './WallCard';

/** One small thing to try, out of what was kept, and where to go from there. `end`: the buttons for that. */
export function OneConcept({ c, thoughts, why, changed, onBack, onAgain, onStop, end }: { c: Concept | undefined; thoughts: Thought[]; why: string; /** Something else is kept by now. */ changed: boolean; onBack: () => void; onAgain: () => void; onStop: () => void; end: ReactNode }) {
  const busy = c && !c.page, from = c ? c.of.flatMap((id) => thoughts.find((t) => t.id === id) ?? []) : [];
  return (
    <main className="main one">
      <header className="top"><button className="tool" aria-label="Back to the board" onClick={onBack}><Icon name="back" /></button><h1>One concept</h1>{c?.page && <button className="button" onClick={onAgain}><Icon name="reload" size={14} />Make it again</button>}</header>
      <div className="scroll"><div className="concept">
        <section className="try">
          <div className="frame">{c?.page ? <iframe key={c.page} src={c.page} sandbox="allow-scripts" title={`Try “${c.name}”`} />
            : busy ? <p className="soft" role="status">{c.lines ? `Building the sketch, ${c.lines} lines so far` : 'Putting it together'}</p>
            : <div className="none"><p>{why || 'It was stopped before there was something to try.'}</p><button className="button" onClick={onAgain}>Try it again</button></div>}</div>
          {c?.page && <p className="soft">Claude made this quickly. It is a sketch to try, not the app, and it can have mistakes.{changed ? ' You keep something else now, so you can make it again.' : ''}</p>}
          {c?.page && why && <p className="notice" role="alert">{why}</p>}
          {busy && <p className="soft waits">This takes a minute or two. You can go back to the board meanwhile. <button className="link" onClick={onStop}>Stop it</button></p>}
        </section>
        <section className="what">
          <h2>{c?.name || (busy ? 'Putting it together' : 'No concept yet')}</h2>
          {c?.say && <p>{c.say}</p>}
          {from.length > 0 && <><h3>Made from what you kept</h3><ul>{from.map((t) => <li key={t.id}>{t.art ? <Art art={t.art} /> : <span />}{t.text}</li>)}</ul></>}
          <div className="choices">{end}<button className="button quiet" onClick={onBack}>Back to the board</button></div>
        </section>
      </div></div>
    </main>
  );
}
