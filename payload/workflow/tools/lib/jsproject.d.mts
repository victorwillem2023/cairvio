export interface JsProject { files: string[]; scripts: Record<string, string>; packages: Record<string, string>; hasPackage: boolean; tsconfig: string }
export const DEFAULT_TESTS: string;
export function isUsualTest(path: string): boolean;
export function readJsProject(dir: string): JsProject;
export function typesIn(p: Pick<JsProject, 'files' | 'scripts' | 'packages'>): string | null;
export function typecheckCommand(p: Pick<JsProject, 'scripts' | 'packages' | 'tsconfig'>): string | null;
export function runsTests(script: unknown): boolean;
export function testsGlob(o: { files: string[]; typed: boolean }): string | null;
export function testSettings(project: Pick<JsProject, 'files' | 'scripts' | 'packages'>, nodeScript: string | null): { tests?: string; roots?: string[]; all?: true };
