import { useEffect, useState } from 'react';
import type { Extra, Project } from '../../shared/types';
import { extraAsk } from '../../shared/skills';
import { Line, Toggle } from './rows';

const { cairvio } = window;

/** The parts of Cairvio a project can do without. */
export function Extras({ project, onSession }: { project: Project; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Extra[] | null>();
  useEffect(() => {
    let here = true;
    cairvio.settings.extras(project.path).then((l) => { if (here) setAll(l.length ? l : null); }, () => { if (here) setAll(null); });
    return () => { here = false; };
  }, [project.path]);
  if (all === undefined) return <p className="thinking soft"><span className="spin" />Cairvio is looking</p>;
  if (all === null) return <p className="notice">Cairvio couldn’t say which extras this project has. Open Settings again to try it once more.</p>;
  return (
    <>
      <p className="soft">A press starts a session that does it. It shows you what changes, and waits for your yes.</p>
      <ul className="lines">{all.map((x) => <Line key={x.id} name={x.name} about={x.about}><Toggle label={x.name} on={x.on} onChange={(on) => void cairvio.begin({ project: project.path, ...extraAsk(x.id, x.name, on) }).then(onSession)} /></Line>)}</ul>
    </>
  );
}
