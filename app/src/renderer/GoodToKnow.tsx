import { useState, type ReactNode } from 'react';
import type { Project } from '../shared/types';
import { FitLine, useFit } from './Fitting';
import { HabitLine, useHabit } from './Habits';
import { Icon } from './Icon';
import { PackageCard, updatesSay, usePackages } from './Packages';
import { PathCard, PathLine, useAct, usePath, type Ways } from './Path';
import { ReviewAdvice, useReview, type ReviewWays } from './Review';
import './ending.css';
import './goodtoknow.css';

/**
 * The one box above the board, made like the one at the end of a piece of work. A security hole has a line of its own, on top. All else waits
 * behind one quiet line, so a new thing to tell about a project goes in there and not under it. With nothing to say there is no box.
 */
export function GoodToKnow({ project, cards, places, walks, onPlace, onOpen, ...ways }: { project: Project; /** How many cards are open. */ cards: number | null; places: readonly string[]; /** The project whose path it is on. */ walks?: string | undefined; onPlace: Ways['onPlace'] } & ReviewWays) {
  const { a, setA, why, again } = useReview(project), { all, setAll } = usePackages(project.path);
  const habit = useHabit(project.path), fit = useFit(project.path);
  const { next, later } = usePath(walks, places, cards), step = useAct(walks ?? project.path, { onPlace, onOpen });
  const [open, setOpen] = useState(false);
  const holes = all.filter((u) => u.closes), rest = all.filter((u) => !u.closes);
  // what it is about is this page itself, so that one is said on the page of the project only
  const path = next && !('to' in next.act && next.act.to === 'board') ? { s: next, busy: step.busy, why: step.why, onAct: () => void step.act(next.act), onLater: () => later(next) } : null, large = cards === 0;
  const quiet: { say: string; line: (alone: boolean) => ReactNode }[] = [
    ...(path && !large ? [{ say: path.s.title, line: (alone: boolean) => <PathLine key={`path ${path.s.id}`} {...path} first={alone} /> }] : []),
    ...(a ? [{ say: a.title, line: (alone: boolean) => <li key="review"><ReviewAdvice project={project} a={a} setA={setA} first={alone} onOpen={onOpen} {...ways} /></li> }] : []),
    ...(rest.length ? [{ say: updatesSay(rest.length), line: (alone: boolean) => <li key="packages"><PackageCard project={project.path} all={rest} only="rest" first={alone} onOpen={onOpen} onLater={() => setAll(holes)} /></li> }] : []),
    ...(habit.idea || habit.kept ? [{ say: habit.idea ? 'Something you said more than once' : 'Remembered', line: (alone: boolean) => <HabitLine key="habit" of={habit} as="li" first={alone} /> }] : []),
    ...(fit.fit || fit.added ? [{ say: fit.added ? `${fit.added.title} is on` : 'A plugin that fits here', line: (alone: boolean) => <FitLine key="fit" project={project.path} of={fit} as="li" first={alone} /> }] : []),
  ];
  return (
    <>
      {path && large && <PathCard {...path} />}
      {(holes.length > 0 || quiet.length > 0) && <section className="report atend goodtoknow" aria-label="Good to know about this project"><ol>
        {holes.length > 0 && <li><PackageCard project={project.path} all={holes} only="holes" onOpen={onOpen} onLater={() => setAll(rest)} /></li>}
        {quiet.length > 0 && <li>
          <button className="head" aria-expanded={open} onClick={() => setOpen(!open)}><span className="soft">Good to know</span><span className="dim cut">{quiet.map((q) => q.say).join(' · ')}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
          {open && <ol className="behind-line">{quiet.map((q) => q.line(quiet.length === 1))}</ol>}
        </li>}
      </ol></section>}
      {why && <p className="soft unmeasured" role="status">{why} <button className="link" onClick={again}>Try again</button></p>}
    </>
  );
}
