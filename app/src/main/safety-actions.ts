import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { binFolder, ownNode } from '../engine/computer';
import { createPracticeSafety, runCairvioCli, runSafetyAction, safetyStatus } from '../engine/safety-actions';
import { isSafetyAction } from '../shared/safety';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

interface Needs {
  program: string;
  demo: boolean;
  known: (path: string) => string;
  mayChange: (path: string) => string;
  terminal: (cwd: string, command: string[]) => void;
  practiceRaw: Record<string, string>;
}

/** Command array that runs Cairvio in the person's own terminal window. */
function cairvioForTerminal(program: string, args: readonly string[]): string[] {
  const node = ownNode();
  if (node) return [node, program, ...args];
  const cmd = join(binFolder(), process.platform === 'win32' ? 'cairvio.cmd' : 'cairvio');
  return existsSync(cmd) ? [cmd, ...args] : ['cairvio', ...args];
}

/** Registers tightly validated IPC endpoints for owner-only actions in How it goes → Safety. */
export function handleSafetyActions(handle: Handle, n: Needs): void {
  const practice = createPracticeSafety(n.practiceRaw);
  const accessTemplate = resolve(dirname(n.program), '..', 'starter', 'docs', 'company', 'ACCESS.md');
  const runCairvio = runCairvioCli(n.program);

  handle('safety-status', (project: string) => {
    const checked = n.known(project);
    return n.demo ? practice.status() : safetyStatus(checked);
  });

  handle('safety-run', (project: string, action: unknown) => {
    if (!isSafetyAction(action)) throw Error('Cairvio doesn’t know this safety action.');
    const checked = n.mayChange(project);
    if (n.demo) return practice.run(action);
    return runSafetyAction(action, checked, {
      runCairvio,
      openTerminal: n.terminal,
      cairvioCommand: (args) => cairvioForTerminal(n.program, args),
      accessTemplate,
    });
  });
}
