export interface WorktreeLaunchResult {
  cwd: string;
  branch: string;
  created: boolean;
  reused: boolean;
  error?: string;
}

export interface DevServerLaunchResult {
  started: boolean;
  alreadyRunning: boolean;
  noDevScript?: boolean;
  error?: string;
  stop(): Promise<void>;
}

export function readEnvPort(cwd?: string): number | undefined;
export function resolveTargetUrl(cwd: string, opts?: { target?: string; targetExplicit?: boolean }): string;
export function findExistingUiWorktree(cwd: string): { dir: string; branch: string } | null;
export function sessionCommand(cwd: string, opts?: { cliBin?: string; runtimeRoot?: string; fallbackBin?: string; win?: boolean }): { bin: string; args: string[] } | null;
export function ensureUiWorktree(cwd?: string, opts?: { allowMain?: boolean; worker?: boolean; noWorktree?: boolean }): WorktreeLaunchResult;
export function ensureDevServer(cwd: string, targetUrl: string, opts?: { noDev?: boolean; timeoutMs?: number; onStop?: (stop: () => Promise<void>) => void }): Promise<DevServerLaunchResult>;
