import { lazy, Suspense } from 'react';
import { lookLines } from '../shared/think';
import type { SessionInfo, Start } from '../shared/types';

const Storm = lazy(() => import('./Storm').then((m) => ({ default: m.Storm })));
export interface Wall { key: string; id: string; fresh: boolean }
const NOBODY: SessionInfo[] = [], nothing = () => undefined;
/** The ideas board, opened to find out how a new project should look. What they keep there becomes one design. */
export function LookBoard({ s, wall, onBack, onDesign }: { s: Start; wall: Wall; onBack: () => void; onDesign: (ideas: string[]) => void }) {
  return (
    <Suspense>
      <Storm project={{ path: wall.key, name: s.name || 'New project', cairvio: false }} topic="look" about={wall} sessions={NOBODY} onBack={onBack} onSession={nothing} onPage={nothing} onDrawing={nothing}
        onStart={async () => { const { thoughts, ties } = await window.cairvio.storm.get(wall.key); onDesign(lookLines(thoughts, ties)); }} />
    </Suspense>
  );
}
