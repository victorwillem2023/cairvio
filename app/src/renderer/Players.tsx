import type { Start } from '../shared/types';
import { steamGame, type Lesson } from '../shared/lessons';
import { daysOld } from '../shared/scout';
import './players.css';

const SIDES = [['praise', 'Players like'], ['complaint', 'Players complain about']] as const;

/** What players say about the games that come close. Only for a game: elsewhere there is nothing to read. */
export function Players({ s, onRead, onStop, onTake }: { s: Start; onRead: () => void; onStop: () => void; onTake: (lesson: string, on: boolean) => void }) {
  const p = s.scout?.players, f = p?.found, over = Boolean(s.path || s.doing), games = s.scout!.found!.rivals.filter((r) => steamGame(r.link));
  if (!f && (over || !games.length)) return null;
  const of = (l: Lesson) => f?.games.find((g) => g.name === l.game)?.read;
  return (
    <section className="players">
      <h2>What players say</h2>
      {!f && !p?.busy && <p className="soft">Cairvio can read what players praise and complain about in {games.slice(0, 3).map((g) => g.name).join(', ')}. The reviews come from Steam, and Claude reads them, which uses a little of your Claude plan.</p>}
      {f && SIDES.map(([side, title]) => {
        const all = f.lessons.filter((l) => l.side === side);
        return all.length > 0 && <div key={side}><h3 className={side}>{title}</h3><ul>{all.map((l) => {
          const mine = Boolean(p.took?.includes(l.id));
          return (
            <li key={l.id} className={mine ? 'mine' : ''}>
              <div className="words"><strong>{l.what}</strong><p>{l.use}</p>{l.quote && <q className="soft">{l.quote}</q>}<small className="dim">{of(l) ? `In ${l.said} of the ${of(l)} reviews read of ` : 'About '}<a href={l.link} target="_blank" rel="noreferrer">{l.game}</a></small></div>
              {over ? mine && <span className="soft">You took this</span> : <button className="button" aria-pressed={mine} onClick={() => onTake(l.id, !mine)}>{mine ? 'Leave it' : 'Take this along'}</button>}
            </li>
          );
        })}</ul></div>;
      })}
      {f && <p className="soft">{f.games.map((g) => `${g.name}: ${g.all ? `${Math.round((g.good / g.all) * 100)}% of ${g.all.toLocaleString('en')} reviews in English recommend it` : 'no score'}.`).join(' ')} Read {daysOld(f.at) ? `${daysOld(f.at)} days ago` : 'today'}: the ones that others found most helpful, as many good as bad where there were enough. So the numbers above don’t say how many players think so.{f.missed.length ? ` ${f.missed.join(' ')}` : ''}{f.cost ? ` If you paid per use it would have cost about $${f.cost.toFixed(2)}.` : ''}</p>}
      {p?.failed && <p className="notice" role="status">That didn’t work: {p.failed}</p>}
      {p?.busy ? <p className="thinking soft" role="status"><span className="spin" /><span className="grow">Reading what players say</span><button className="button" onClick={onStop}>Stop</button></p>
        : !over && games.length > 0 && <button className="button" disabled={Boolean(s.scout!.busy)} onClick={onRead}>{f ? 'Read them again' : p?.failed ? 'Try again' : 'Read what players say'}</button>}
    </section>
  );
}
