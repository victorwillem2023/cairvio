import { useCallback, useEffect, useState } from 'react';
import type { Project, SessionInfo, SessionView } from '../shared/types';
import { Cards } from './Cards';
import { Session } from './Session';
import { Sidebar } from './Sidebar';

const { cairvio } = window;

export function App() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<SessionView | null>(null);

  useEffect(() => {
    void cairvio.projects().then((p) => { setProjects(p); setPath(p[0]?.path ?? null); });
    void cairvio.sessions().then(setSessions);
    return cairvio.onSessions(setSessions);
  }, []);

  useEffect(() => {
    setView(null);
    if (!openId) return;
    let here = true;
    const off = cairvio.onView((v) => { if (here && v.id === openId) setView(v); });
    void cairvio.open(openId).then((v) => { if (here) setView((now) => now ?? v); });
    return () => { here = false; off(); };
  }, [openId]);

  const addProject = useCallback(async () => {
    const p = await cairvio.addProject();
    if (!p) return;
    setProjects(await cairvio.projects());
    setPath(p.path);
    setOpenId(null);
  }, []);

  if (!projects) return null;
  const project = projects.find((p) => p.path === path);
  if (!project) {
    return (
      <main className="welcome">
        <h1>Open a project</h1>
        <p>Pick the folder of a project you work on, like Trailsmith.</p>
        <button className="button main" onClick={addProject}>Pick a folder</button>
      </main>
    );
  }

  return (
    <div className="shell">
      <Sidebar
        projects={projects} project={project} sessions={sessions.filter((s) => s.project === project.path)} openId={openId}
        onProject={(p) => { setPath(p); setOpenId(null); }} onAdd={addProject} onOpen={setOpenId}
      />
      {openId ? (view && <Session key={view.id} view={view} />)
        : <Cards key={project.path} project={project} busy={sessions} onOpen={setOpenId} />}
    </div>
  );
}
