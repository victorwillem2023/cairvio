import type { CSSProperties, ReactNode } from 'react';
import { boardHue } from '../shared/hues';
import { isMind, MIND_DOES, mindName, MINDS, type Coming, type Voice, type Storm as Board, type Topic } from '../shared/storm';
import { Icon } from './Icon';

/** The three that think along, and the person's own agents. A press lets one of them be quiet, or join. */
function Along({ board, coming, play, topic, onMind }: { topic: Topic | undefined; board: Board | null; coming: Coming[]; play: boolean; onMind: (m: Voice, on: boolean) => void }) {
  const guests = board?.guests ?? [], all = [...MINDS.map((id) => ({ id, on: !board?.off.includes(id), does: topic ? '' : MIND_DOES[id] })), ...guests.filter((g) => !g.away)];
  return <div className="along" role="group" aria-label="Who thinks along">{all.map(({ id, on, does }) => <button key={id} aria-pressed={!!on} className={`${coming.some((c) => c.mind === id) ? 'busy' : ''} ${isMind(id) ? '' : 'guest'}`} title={[does.replace(/[.\s]+$/, ''), !on && (isMind(id) ? 'Quiet now' : 'Press to let it join here. Everybody who thinks along uses some of your Claude plan')].filter(Boolean).join('. ')} style={{ '--hue': boardHue(id, guests) } as CSSProperties} onClick={() => onMind(id, !on)}><i />{mindName(id, play, topic, guests)}</button>)}</div>;
}

/** `own`: the board has no project yet. `kept`: how many ideas the person keeps; `same`: the concept is made of just those. */
interface Props { /** What the board is opened for. */ topic: Topic | undefined; own: boolean; board: Board | null; coming: Coming[]; play: boolean; kept: number; same: boolean; ready: boolean; onBack: () => void; onMind: (m: Voice, on: boolean) => void; onUndrop: () => void; onSurprise: () => void; onConcept: () => void; onStart?: (() => void) | undefined }
export function WallTop({ topic, own, board, coming, play, kept, same, ready, onBack, onMind, onUndrop, onSurprise, onConcept, onStart }: Props) {
  const concept = board?.concept;
  return (
    <header className="top">
      <button className="tool" aria-label={own || topic ? 'Back to the new project' : 'Back to what’s next'} onClick={onBack}><Icon name="back" /></button><h1>{topic ? 'The look' : 'Ideas'}</h1>
      <Along topic={topic} board={board} coming={coming} play={play} onMind={onMind} />
      {board?.back && <button className="button quiet" onClick={onUndrop}><Icon name="undo" size={14} />Put it back</button>}
      {!own && !topic && <button className="button" disabled={!board || coming.some((c) => !c.from.length)} onClick={onSurprise}><Icon name="start" size={14} />Surprise me</button>}
      {!topic && (kept > 0 || concept) && <button className="button" onClick={onConcept}><Icon name="light" size={14} />{!concept || (concept.page && !same && kept) ? `Make one concept of ${kept}` : concept.page ? 'See your concept' : 'Making one concept'}</button>}
      {onStart && <button className="button main" disabled={!ready} onClick={onStart}>{topic ? 'Draw one design from this' : 'Start from this'}</button>}
    </header>
  );
}

export const Zoom = ({ none, onZoom, onAll, children }: { children: ReactNode; none: boolean; onZoom: (by: number) => void; onAll: () => void }) => (
    <div className="tools corner" role="group" aria-label="Zoom">
      <button className="tool" aria-label="Zoom out" onClick={() => onZoom(1 / 1.25)}><Icon name="less" size={15} /></button>
      <button className="tool" aria-label="Zoom in" onClick={() => onZoom(1.25)}><Icon name="plus" size={15} /></button>
      <button className="button quiet" disabled={none} onClick={onAll}>Show all</button>
      {children}
    </div>
);
