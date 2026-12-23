import { useEffect, useState } from 'react';
import type { CodePlace, Project, PlaceNow, Service } from '../shared/types';
import { complete, HERE, placeFrom, type Picked } from '../shared/places';
import { Line } from './settings/rows';

const { cairvio } = window;

export function useServices(onFail?: (e: Error) => void): Service[] {
  const [all, setAll] = useState<Service[]>([]);
  useEffect(() => { let here = true; cairvio.places.services().then((s) => { if (here) setAll(s); }, (e: Error) => { if (here) onFail?.(e); }); return () => { here = false; }; }, []);
  return all;
}

/** Two questions: where the code goes, and where the cards live. `cardsStay`: the cards are on GitHub already, which this can't change. */
export function PlacePick({ services, picked, cardsStay, onPick }: { services: Service[]; picked: Picked; cardsStay?: boolean; onPick: (p: Picked) => void }) {
  const service = services.find((s) => s.value === picked.at);
  const to = (at: string) => { if (at !== picked.at) onPick({ at, address: '', cards: cardsStay ? picked.cards : 'cairvio' }); };
  const boards: [CodePlace['cards'], string][] = [['cairvio', 'Cairvio’s own board'], ...(service?.cards || cardsStay ? [['github', 'GitHub'] as [CodePlace['cards'], string]] : [])];
  return (
    <ul className="lines codeplace">
      <Line name="Where does your code go?" about={picked.at === HERE ? 'It is saved in git here. You can choose an online place later in Settings.' : 'Nothing is sent now. That waits until you say yes to a push.'}>
        <span className="switch" role="group" aria-label="Where does your code go?">{[[HERE, 'Only this computer'], ...services.map((s) => [s.value, s.name]), ['other', 'Another address']].map(([v, name]) => <button key={v} type="button" aria-pressed={picked.at === v} onClick={() => to(v!)}>{name}</button>)}</span>
      </Line>
      {picked.at !== HERE && (
        <Line name="Its address there" about={service ? <>First <a href={service.newPage} target="_blank" rel="noreferrer">make an empty project on {service.name}</a>, without a README. Then paste its address here.</> : 'The address of an empty git project, on any service or on a server of your own.'}>
          <input aria-label="Its address there" value={picked.address} maxLength={300} spellCheck={false} placeholder={service?.address ?? 'https://git.example.com/you/project'} onChange={(e) => onPick({ ...picked, address: e.target.value })} />
        </Line>
      )}
      <Line name="Where do your cards live?" about={cardsStay ? 'Ask your agent to copy them if you want them on Cairvio’s own board.' : picked.cards === 'github' ? 'Cairvio makes a board there with your GitHub sign-in.' : 'On this computer. It works without internet and without an account.'}>
        <span className="switch" role="group" aria-label="Where do your cards live?">{boards.map(([v, name]) => <button key={v} type="button" aria-pressed={picked.cards === v} disabled={cardsStay} onClick={() => onPick({ ...picked, cards: v })}>{name}</button>)}</span>
      </Line>
    </ul>
  );
}

const fromNow = (now: PlaceNow, services: Service[]): Picked => ({ at: now.code.value === HERE || services.some((s) => s.value === now.code.value) ? now.code.value : 'other', address: now.code.address ?? '', cards: now.cards ?? 'cairvio' });

/** The same two questions for a project that is there already. */
export function Places({ project }: { project: Project }) {
  const [now, setNow] = useState<PlaceNow | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const fail = (e: Error) => setWhy(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''));
  const services = useServices(fail);
  useEffect(() => { let here = true; cairvio.places.read(project.path).then((n) => { if (here) setNow(n); }, (e: Error) => { if (here) fail(e); }); return () => { here = false; }; }, [project.path]);
  if (!now || !services.length) return why ? <p className="notice">{why}</p> : null;
  const was = fromNow(now, services), p = picked ?? was;
  const changed = JSON.stringify(placeFrom(p)) !== JSON.stringify(placeFrom(was)) || now.cards === null;
  const save = async () => {
    setBusy(true); setWhy('');
    try { setNow(await cairvio.places.save(project.path, placeFrom(p))); setPicked(null); } catch (e) { fail(e as Error); }
    setBusy(false);
  };
  return (
    <>
      <PlacePick services={services} picked={p} cardsStay={now.cards === 'github'} onPick={setPicked} />
      {now.cards === null && <p className="soft">Nobody chose a board here yet, so the cards you see come from GitHub.</p>}
      {now.cards === 'cairvio' && p.cards === 'github' && <p className="soft">New cards go to GitHub from then on. The ones you have stay on this computer.</p>}
      {why && <p className="notice" role="status">{why}</p>}
      {changed && <div className="choices"><button className="button" disabled={busy} onClick={() => { setPicked(null); setWhy(''); }}>Put back</button><button className="button main" disabled={busy || !complete(p)} onClick={() => void save()}>{busy && <span className="spin" />}Save</button></div>}
    </>
  );
}
