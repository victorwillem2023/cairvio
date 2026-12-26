export function mainBranch(cwd?: string): string;
export const MAIN: string;
export const ORIGIN_MAIN: string;
export function changeBase(git: (...args: string[]) => string | null, o?: { main?: string; origin?: string }): string | null;
