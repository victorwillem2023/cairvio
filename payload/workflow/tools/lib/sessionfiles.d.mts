export const FOLDERS_FILE: string;
export function sessionFolders(main: string): string[];
export function noteSessionFolder(main: string, dir: string): void;
export function recordFiles(main: string, since?: Date | null, env?: NodeJS.ProcessEnv): string[];
export function loopEventFiles(main: string, since?: Date | null, commonDir?: string): { file: string; session: string | null }[];
