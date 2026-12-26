import { useEffect } from 'react';
import { callInBar } from './callin';

const { cairvio } = window;

/** Keeps the main process informed of the open project and routes agent clicks from the external-app overlay to the call bar. */
export function useExtOverlay(path: string | null, onProject: (project: string) => void): void {
  useEffect(() => { void cairvio.overlay.project(path).catch(() => undefined); }, [path]);
  useEffect(() => cairvio.overlay.onCall(({ project, role }) => {
    if (project && project !== path) onProject(project);
    setTimeout(() => callInBar(role), project && project !== path ? 150 : 0);
  }), [path, onProject]);
}
