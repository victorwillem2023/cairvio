export interface Graph {
  files: Map<string, string>;
  known: Set<string>;
  imports: Map<string, string[]>;
  nodeImports: Map<string, string[]>;
  importedBy: Map<string, Set<string>>;
  /** what each file names from outside the project, as written (`express`, `std::fs`) */
  uses: Map<string, string[]>;
  /** the project files each file only loads later (`import()`) */
  lazy?: Map<string, Set<string>>;
  /** the project files each file imports only for their types (`import type`) */
  types?: Map<string, Set<string>>;
  /** what each file names from outside only for types, as written (and `node:x` for a Node module) */
  typeUses?: Map<string, Set<string>>;
  /** what each file loads from outside only later (`import('maplibre-gl')`), as written (and `node:x` for a Node module) */
  lazyUses?: Map<string, Set<string>>;
}
export function importsOf(text: string): string[];
export function lazyImportsOf(text: string, opts?: { keepBraces?: boolean }): string[];
export function typeImportsOf(text: string, opts?: { keepBraces?: boolean }): string[];
/** Whether a tsconfig keeps `import { type A } from './x'` as a load (`verbatimModuleSyntax`). */
export function keepsTypeBraces(apps: { root?: string }[] | undefined, read: (path: string) => string | null): boolean;
export function parseJsonc(text: string): any;
export function isNodeModule(spec: string): boolean;
export interface Alias { dir: string; pattern: string; targets: string[] }
export function aliasesFrom(tsconfigText: string, dir?: string): Alias[];
export function projectAliases(apps: { root?: string }[] | undefined, read: (path: string) => string | null): Alias[];
export function aliasesOfFile(file: string, read: (path: string) => string | null, scope?: string): Alias[];
export function aliasTargets(from: string, spec: string, aliases: Alias[]): string[];
/** The files a written path may be: itself, with an extension, its folder's index, a .js path's .ts file. */
export function candidates(base: string): string[];
export function resolveImport(from: string, spec: string, known: Set<string>, aliases?: Alias[]): string | null;
export function rustUses(text: string): string[];
export function resolveRust(from: string, text: string, known: Set<string>): string[];
export function resolvePython(from: string, text: string, known: Set<string>): { files: string[]; uses: string[] };
export function resolveGo(from: string, text: string, known: Set<string>): { files: string[]; uses: string[] };
export function buildGraph(files: Map<string, string>, others?: string[], opts?: { aliases?: Alias[]; keepBraces?: boolean }): Graph;
export function affectedTests(
  graph: Graph,
  changed: string[],
  opts: { isTest: (file: string) => boolean; ignore?: string[]; isCode?: (file: string) => boolean; naming?: Record<string, string | string[]>; depth?: number },
): { tests: string[]; all: boolean };
