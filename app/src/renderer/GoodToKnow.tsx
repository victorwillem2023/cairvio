import { useState, type ReactNode } from 'react';
import type { Project } from '../shared/types';
import { FitLine, useFit } from './Fitting';
import { HabitLine, useHabit } from './Habits';
import { Icon } from './Icon';
import { holesSay, isDanger, PackageCard, updatesSay, usePackages } from './Packages';
import { PathCard, PathLine, useAct, usePath, type Ways } from './Path';
import { ReviewAdvice, useReview, type ReviewWays } from './Review';
import './ending.css';
import './goodtoknow.css';

/**
 * What is good to know about a project, around its board (`children`), because the person's own next card goes first. Only a dangerous security
 * hole stands above it, in a box like the one at the end of a piece of work. All else, smaller holes too, waits under it behind one quiet line,
 * so a new thing to tell goes in there. With nothing to say there is no box. `off`: only the board, while the person looks for a card.
 */
export function GoodToKnow({ project, cards, places, walks, onPlace, onOpen, off, children, ...ways }: { off: boolean; children: ReactNode; project: Project; /** How many cards are open. */ cards: number | null; places: readonly string[]; /** The project whose path it is on. */ walks?: string | undefined; onPlace: Ways['onPlace'] } & ReviewWays) {
  const { a, setA, why, again } = useReview(project), { all, setAll } = usePackages(project.path);
  const habit = useHabit(project.path), fit = useFit(project.path);
  const { next, later } = usePath(walks, places, cards), step = useAct(walks ?? project.path, { onPlace, onOpen });
  const [open, setOpen] = useState(false);
  const holes = all.filter((u) => u.closes), rest = all.filter((u) => !u.closes), danger = holes.filter(isDanger), small = holes.filter((u) => !isDanger(u));
  // what it is about is this page itself, so that one is said on the page of the project only
  const path = next && !('to' in next.act && next.act.to === 'board') ? { s: next, busy: step.busy, why: step.why, onAct: () => void step.act(next.act), onLater: () => later(next) } : null, large = cards === 0;
  const quiet: { say: string; line: (alone: boolean) => ReactNode }[] = [
    ...(path && !large ? [{ say: path.s.title, line: (alone: boolean) => <PathLine key={`path ${path.s.id}`} {...path} first={alone} /> }] : []),
    ...(a ? [{ say: a.title, line: (alone: boolean) => <li key="review"><ReviewAdvice project={project} a={a} setA={setA} first={alone} onOpen={onOpen} {...ways} /></li> }] : []),
    ...(small.length ? [{ say: holesSay(small.length), line: () => <li key="holes"><PackageCard project={project.path} all={small} only="holes" onOpen={onOpen} onLater={() => setAll([...danger, ...rest])} /></li> }] : []),
    ...(rest.length ? [{ say: updatesSay(rest.length), line: (alone: boolean) => <li key="packages"><PackageCard project={project.path} all={rest} only="rest" first={alone} onOpen={onOpen} onLater={() => setAll(holes)} /></li> }] : []),
    ...(habit.idea || habit.kept ? [{ say: habit.idea ? 'Something you said more than once' : 'Remembered', line: (alone: boolean) => <HabitLine key="habit" of={habit} as="li" first={alone} /> }] : []),
    ...(fit.fit || fit.added ? [{ say: fit.added ? `${fit.added.title} is on` : 'A plugin that fits here', line: (alone: boolean) => <FitLine key="fit" project={project.path} of={fit} as="li" first={alone} /> }] : []),
  ];
  return (
    <>
      {!off && path && large && <PathCard {...path} />}
      {!off && danger.length > 0 && <section className="report atend goodtoknow" aria-label="Needs you now"><ol>
        <li><PackageCard project={project.path} all={danger} only="holes" onOpen={onOpen} onLater={() => setAll([...small, ...rest])} /></li>
      </ol></section>}
      {children}
      {!off && quiet.length > 0 && <section className="report atend goodtoknow upkeep" aria-label="Good to know about this project"><ol><li>
        <button className="head" aria-expanded={open} onClick={() => setOpen(!open)}><span className="soft">Good to know</span><span className="dim cut">{quiet.map((q) => q.say).join(' · ')}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
        {open && <ol className="behind-line">{quiet.map((q) => q.line(quiet.length === 1))}</ol>}
      </li></ol></section>}
      {!off && why && <p className="soft unmeasured" role="status">{why} <button className="link" onClick={again}>Try again</button></p>}
    </>
  );
}
