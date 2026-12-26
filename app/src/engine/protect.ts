import { protectStatus as buildStatus } from '../../../payload/workflow/tools/lib/protect.mjs';
import type { ProtectApplyOptions, ProtectStatus } from '../shared/protect';
import type { Ask } from './places';
import { lastLine } from './starting';

const LOCAL_STATES = new Set<ProtectStatus['local']>(['on', 'off', 'other']);
const REMOTE_STATES = new Set<ProtectStatus['remote']>(['on', 'off', 'unavailable', 'no-remote']);

/** Parses structured JSON from `cairvio protect --json`, with a safe fallback for older pinned runtimes. */
export function parseProtectOutput(raw: string, fallbackBranch = 'main'): ProtectStatus {
  const trimmed = String(raw ?? '').trim();
  try {
    const parsed = JSON.parse(trimmed) as Partial<ProtectStatus>;
    if (typeof parsed.branch === 'string' && LOCAL_STATES.has(parsed.local as ProtectStatus['local']) && REMOTE_STATES.has(parsed.remote as ProtectStatus['remote'])) {
      return buildStatus({
        branch: parsed.branch,
        flow: parsed.flow === 'pr' ? 'pr' : 'direct',
        local: parsed.local,
        remote: parsed.remote,
        host: parsed.host === 'gitlab' || parsed.host === 'other' ? parsed.host : 'github',
        localDetail: parsed.localDetail ?? '',
        remoteDetail: parsed.remoteDetail ?? '',
      });
    }
  } catch { /* fall back to text parsing for older Cairvio pins */ }
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const localLine = lines.find((l) => l.startsWith('this computer:')) ?? '';
  const remoteLine = lines.find((l) => /^(?:GitHub|GitLab):/.test(l)) ?? '';
  const host: ProtectStatus['host'] = remoteLine.startsWith('GitLab:') ? 'gitlab' : 'github';
  const local: ProtectStatus['local'] = /someone else's hook/.test(localLine) ? 'other'
    : /guard is in place|is refused \(git hook pre-push\)/.test(localLine) ? 'on' : 'off';
  const remote: ProtectStatus['remote'] = /protected already|can no longer be deleted|requires /.test(remoteLine) ? 'on'
    : /is not protected/.test(remoteLine) ? 'off'
    : /only on this computer/.test(remoteLine) ? 'no-remote' : 'unavailable';
  const flow: ProtectStatus['flow'] = /direct push|pull request/.test(localLine + remoteLine) ? 'pr' : 'direct';
  return buildStatus({
    branch: fallbackBranch,
    flow,
    local,
    remote,
    host,
    localDetail: localLine.replace(/^this computer:\s*/, ''),
    remoteDetail: remoteLine.replace(/^(?:GitHub|GitLab):\s*/, ''),
  });
}

/** Reads whether the project's default branch is protected on this computer and on GitHub/GitLab. */
export async function protectStatus(ask: Ask, project: string): Promise<ProtectStatus> {
  try {
    return parseProtectOutput(await ask(project, ['protect', '--check', '--json']));
  } catch (e) {
    throw Error(lastLine(e));
  }
}

/** Applies branch protection (local pre-push hook and, unless `localOnly`, the GitHub default-branch rule). */
export async function protectApply(ask: Ask, project: string, opts?: ProtectApplyOptions): Promise<ProtectStatus> {
  const args = ['protect', ...(opts?.localOnly ? ['--local'] : []), '--json'];
  try {
    return parseProtectOutput(await ask(project, args));
  } catch (e) {
    throw Error(lastLine(e));
  }
}

/** Stateful practice-mode branch protection so demo mode never touches real git hooks or GitHub. */
export function practiceProtect(initial: Partial<Pick<ProtectStatus, 'branch' | 'local' | 'remote' | 'flow' | 'host'>> = {}) {
  const branch = initial.branch ?? 'main';
  const flow = initial.flow ?? 'direct';
  const host = initial.host ?? 'github';
  let local: ProtectStatus['local'] = initial.local ?? 'off';
  let remote: ProtectStatus['remote'] = initial.remote ?? 'off';

  const current = (): ProtectStatus => buildStatus({
    branch,
    flow,
    local,
    remote,
    host,
    localDetail: local === 'on'
      ? `Blocks force-pushes and deleting ${branch} from this computer.`
      : local === 'other'
        ? 'You already have your own push hook here, so Cairvio left it alone.'
        : `Not set up yet. A force-push or delete could still overwrite ${branch}.`,
    remoteDetail: remote === 'on'
      ? `Blocks force-pushes and deleting ${branch} on GitHub.`
      : remote === 'no-remote'
        ? 'This project is only on this computer. Connect it to GitHub to protect it there too.'
        : remote === 'unavailable'
          ? 'Sign in with "gh auth login" to protect it on GitHub too.'
          : `GitHub does not protect ${branch} yet.`,
  });

  return {
    status: (): ProtectStatus => current(),
    apply: (opts?: ProtectApplyOptions): ProtectStatus => {
      if (local === 'off') local = 'on';
      if (!opts?.localOnly && remote === 'off') remote = 'on';
      return current();
    },
  };
}
