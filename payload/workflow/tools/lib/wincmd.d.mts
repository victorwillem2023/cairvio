import type { ChildProcess, SpawnOptions } from 'node:child_process';
interface How { env?: NodeJS.ProcessEnv; cwd?: string; there?: (file: string) => boolean }
export function programOf(word: string, how?: How): string | null;
export function cmdWord(word: string, twice?: boolean): string;
export function windowsCommand(command: string[], how?: How): [file: string, args: string[], options: { windowsVerbatimArguments?: true }];
export function startCommand(command: string[], options: SpawnOptions): ChildProcess;
