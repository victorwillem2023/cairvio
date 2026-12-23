export interface JsPackage { scripts: Record<string, string>; packages: Record<string, string> }
export interface JsProject extends JsPackage {
  files: string[]; hasPackage: boolean;
  /** every other package.json in the project */
  workspaces?: (JsPackage & { path: string })[];
  /** each tsconfig, and each jsconfig that checks types, parsed (null: not readable) */
  configs?: Record<string, { references?: { path?: string }[]; extends?: string | string[]; compilerOptions?: Record<string, unknown> } | null>;
  /** a file that asks for a type check in its own text */
  typedFile?: string | null;
}
export interface NodeRun { command: string; files: string[] }
export const DEFAULT_TESTS: string;
export function isUsualTest(path: string): boolean;
export function parsePackage(text: string): Record<string, any>;
export function readPackage(dir: string): Record<string, any> | null;
export function readJsProject(dir: string): JsProject;
export function typesIn(p: Omit<JsProject, 'hasPackage'>): string | null;
export function typecheckCommand(p: Omit<JsProject, 'hasPackage'>): string | null;
export function runsTests(script: unknown): boolean;
export function nodeRun(script: unknown): NodeRun | null;
export function scriptsBehind(command: string, scripts: Record<string, string>): string[];
export function cantPick(dir: string, command: string, known: (path: string) => boolean): string | null;
export function testsGlob(o: { files: string[]; typed: boolean }): string | null;
export function testSettings(project: Omit<JsProject, 'hasPackage'>, run: NodeRun | null, defaultRoots: string[]): { tests?: string; roots?: string[]; all?: true };
