import { execFile } from 'node:child_process';
import { git } from './changes';

/** Whether everyone can read this project on GitHub. False too when GitHub doesn't say: what needs to be sure of private asks it the other way round. */
export async function everyoneReads(project: string, run = execFile): Promise<boolean> {
  const url = (await git(project, ['remote', 'get-url', 'origin']).catch(() => '')).trim();
  const repo = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url)?.[1];
  if (!repo) return false;
  return new Promise((done) => {
    run('gh', ['repo', 'view', repo, '--json', 'visibility', '--jq', '.visibility'], { cwd: project, windowsHide: true, timeout: 5000 }, (error, out) => done(!error && String(out).trim() === 'PUBLIC'));
  });
}
