/** Whether the project's main branch is guarded on this computer and on GitHub (or GitLab). */
export interface ProtectStatus {
  /** The project's default branch name (for example "main" or "master"). */
  branch: string;
  /** Local git pre-push hook state: Cairvio's guard is on, missing, or someone else's custom hook is there. */
  local: 'on' | 'off' | 'other';
  /** Remote branch rule state on GitHub/GitLab, or why it isn't set there. */
  remote: 'on' | 'off' | 'unavailable' | 'no-remote';
  /** Whether finished work lands straight on the default branch or through pull requests. */
  flow: 'direct' | 'pr';
  /** Which online host the project uses, when known. */
  host?: 'github' | 'gitlab' | 'other';
  /** Plain-English summary of overall branch protection. */
  summary: string;
  /** Plain-English detail combining local and remote status. */
  detail: string;
  /** Plain-English status of the guard on this computer. */
  localDetail: string;
  /** Plain-English status of the rule on GitHub or GitLab. */
  remoteDetail: string;
}

/** Options when applying branch protection from Settings. */
export interface ProtectApplyOptions {
  /** Only install or update the guard on this computer, without talking to GitHub. */
  localOnly?: boolean;
}

/** Whether there is still protection Cairvio can turn on or retry. */
export const needsProtection = (s: ProtectStatus): boolean => s.local === 'off' || s.remote === 'off' || (s.remote === 'unavailable' && s.host !== 'other');

/** Whether the branch is protected everywhere that applies (on this computer, and online when connected to a supported host). */
export const isFullyProtected = (s: ProtectStatus): boolean => s.local === 'on' && (s.remote === 'on' || s.remote === 'no-remote' || (s.host === 'other' && s.remote === 'unavailable'));

/** Human name for the online service shown beside local protection. */
export const remotePlaceName = (s: ProtectStatus): string => (s.host === 'gitlab' ? 'On GitLab' : s.host === 'other' ? 'On your Git host' : 'On GitHub');
