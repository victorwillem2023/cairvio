export interface LinkedRepo {
  alias: string;
  path: string;
  absPath: string;
  repo: string | null;
  use: 'cairvio' | 'github'; unsure?: true;
  pkgName: string | null;
}
export interface CardRef {
  number: number;
  repo: string;
  alias: string | null;
  label: string;
}
export interface LocalLinkDep {
  field: string;
  dep: string;
  spec: string;
}
export interface PackageDrift {
  dep: string;
  pinned: string;
  siblingVersion: string | null;
  behind: boolean;
  localLink: boolean;
  next: string | null;
}
export interface SiblingStatus extends LinkedRepo {
  missing: boolean;
  sessions: { branch: string; cards: string[] }[];
  unpushed: number;
  drift: PackageDrift | null;
  kitVersion: string | null;
  kitBehind: boolean;
}
export interface ChatTarget {
  dir: string;
  alias: string | null;
  prompt: string;
}
export function linkedRepos(config: unknown, root?: string, readJson?: (file: string) => unknown): LinkedRepo[];
export function parseCardRef(raw: unknown, boardRepo: string, repos?: LinkedRepo[]): CardRef | null;
export function resolveChatTargets(prompt: string, mainDir: string, repos?: LinkedRepo[], explicitRepo?: string): ChatTarget[];
export function localLinkDeps(pkg: unknown): LocalLinkDep[];
export function localLinkLock(lock: unknown): { dep: string; spec: string }[];
export function packageDrift(appPkg: unknown, siblingPkg: unknown, opts?: { repo?: string | null; pkgName?: string | null }): PackageDrift | null;
export function parseWorktrees(porcelain: string, mainDir: string): { dir: string; branch: string | null }[];
export function siblingStatus(entry: LinkedRepo, opts: { appPkg?: unknown; appKitVersion?: string | null; runGit: (cwd: string, ...args: string[]) => string | null }): SiblingStatus;
export function formatWorkspaceLines(statuses: SiblingStatus[]): string[];
