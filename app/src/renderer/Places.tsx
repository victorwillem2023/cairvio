import { useEffect, useState, type ReactNode } from 'react';
import type { WorkWay } from '../shared/pull-types';
import type { CodePlace, Project, PlaceNow, Service } from '../shared/types';
import { complete, HERE, placeFrom, type Picked } from '../shared/places';
import { BranchProtect } from './settings/Protect';
import { Line } from './settings/rows';

const { cairvio } = window;

export function useServices(onFail?: (e: Error) => void): Service[] {
  const [all, setAll] = useState<Service[]>([]);
  useEffect(() => { let here = true; cairvio.places.services().then((s) => { if (here) setAll(s); }, (e: Error) => { if (here) onFail?.(e); }); return () => { here = false; }; }, []);
  return all;
}

/** Two questions: where the code goes, and where the cards live. `cardsStay`: the cards are on GitHub already, which this can't change. */
export function PlacePick({ services, picked, cardsStay, children, onPick }: { services: Service[]; picked: Picked; /** What else there is to say about the place that is picked. */ children?: ReactNode; cardsStay?: boolean; onPick: (p: Picked) => void }) {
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
      {children}
      <Line name="Where do your cards live?" about={cardsStay ? 'Ask your agent to copy them if you want them on Cairvio’s own board.' : picked.cards === 'github' ? 'Cairvio makes a board there with your GitHub sign-in.' : 'On this computer. It works without internet and without an account.'}>
        <span className="switch" role="group" aria-label="Where do your cards live?">{boards.map(([v, name]) => <button key={v} type="button" aria-pressed={picked.cards === v} disabled={cardsStay} onClick={() => onPick({ ...picked, cards: v })}>{name}</button>)}</span>
      </Line>
    </ul>
  );
}

const fromNow = (now: PlaceNow, services: Service[]): Picked => ({ at: now.code.value === HERE || services.some((s) => s.value === now.code.value) ? now.code.value : 'other', address: now.code.address ?? '', cards: now.cards ?? 'cairvio' });

/** The places that take work through a pull request. GitLab calls it a merge request. */
const TAKE_PULLS = ['github', 'gitlab'];
/** How finished work gets on main, for a project at one of those. */
function WorkPick({ at, work, asks, onPick }: { at: string; work: WorkWay; /** GitHub takes nothing on main without one. */ asks: boolean; onPick: (w: WorkWay) => void }) {
  const pulls = work.by === 'pr', here = (text: string) => (at === 'gitlab' ? text.replaceAll('GitHub', 'GitLab').replace('pull request', 'merge request') : text);
  return (
    <>
      <Line name="How does finished work get on main?" about={here(pulls ? 'Each piece of work gets its own pull request on GitHub. It goes on main after a second yes from you.' : asks ? 'GitHub takes work on main only through a pull request in this project, so a push would be refused.' : 'After your yes it goes on main, and a push sends it to GitHub.')}>
        <span className="switch" role="group" aria-label="How does finished work get on main?">{([['main', 'Straight to main'], ['pr', 'Through a pull request']] as const).map(([by, name]) => <button key={by} type="button" aria-pressed={work.by === by} onClick={() => onPick({ by, approval: by === 'pr' && work.approval })}>{here(name)}</button>)}</span>
      </Line>
      {pulls && (
        <Line name="Does someone else look at it first?" about={here(work.approval ? 'It waits until another person approves it on GitHub, and the checks there pass.' : 'You merge it yourself, once the checks on GitHub pass.')}>
          <span className="switch" role="group" aria-label="Does someone else look at it first?">{([[false, 'No, only me'], [true, 'Yes']] as const).map(([approval, name]) => <button key={name} type="button" aria-pressed={work.approval === approval} onClick={() => onPick({ by: 'pr', approval })}>{name}</button>)}</span>
        </Line>
      )}
    </>
  );
}

/** The same two questions for a project that is there already. */
export function Places({ project }: { project: Project }) {
  const [now, setNow] = useState<PlaceNow | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [way, setWay] = useState<WorkWay | null>(null);
  const [asks, setAsks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [refresh, setRefresh] = useState(0);
  const fail = (e: Error) => setWhy(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''));
  const services = useServices(fail);
  useEffect(() => { let here = true; cairvio.places.read(project.path).then((n) => { if (here) setNow(n); }, (e: Error) => { if (here) fail(e); }); return () => { here = false; }; }, [project.path]);
  const online = now?.code.value === 'github';
  useEffect(() => { let here = true; setAsks(false); if (online) void cairvio.places.asksForPulls(project.path).then((a) => { if (here) setAsks(a); }, () => undefined); return () => { here = false; }; }, [project.path, online]);
  if (!now || !services.length) return why ? <p className="notice">{why}</p> : null;
  const was = fromNow(now, services), p = picked ?? was;
  const work: WorkWay = TAKE_PULLS.includes(p.at) ? way ?? now.work : { by: 'main', approval: false };
  const changed = JSON.stringify(placeFrom(p)) !== JSON.stringify(placeFrom(was)) || now.cards === null || JSON.stringify(work) !== JSON.stringify(now.work);
  const save = async () => {
    setBusy(true); setWhy('');
    try { setNow(await cairvio.places.save(project.path, placeFrom(p), work)); setPicked(null); setWay(null); setRefresh((n) => n + 1); } catch (e) { fail(e as Error); }
    setBusy(false);
  };
  return (
    <>
      <PlacePick services={services} picked={p} cardsStay={now.cards === 'github'} onPick={setPicked}>
        {TAKE_PULLS.includes(p.at) && <WorkPick at={p.at} work={work} asks={asks && p.at === 'github'} onPick={setWay} />}
      </PlacePick>
      {now.cards === null && <p className="soft">Nobody chose a board here yet, so the cards you see come from GitHub.</p>}
      {now.cards === 'cairvio' && p.cards === 'github' && <p className="soft">New cards go to GitHub from then on. The ones you have stay on this computer.</p>}
      {why && <p className="notice" role="status">{why}</p>}
      {changed && <div className="choices"><button className="button" disabled={busy} onClick={() => { setPicked(null); setWay(null); setWhy(''); }}>Put back</button><button className="button main" disabled={busy || !complete(p)} onClick={() => void save()}>{busy && <span className="spin" />}Save</button></div>}
      <BranchProtect project={project} refreshKey={refresh} />
    </>
  );
}
