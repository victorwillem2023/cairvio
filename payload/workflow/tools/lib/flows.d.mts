export interface Flow { name: string; from: string; files: Set<string>; values?: string[]; flags?: string[]; page: string | null }
export function codeFiles(root: string, config: any): string[];
export function mapModuleLib(root: string, file?: string): string;
export function staleMapLines(root: string, changed: string[]): Promise<string[]>;
export function mapKinds(root: string): Promise<{ kinds: Record<string, string[]>; partFiles: Record<string, string[]> }>;
export function flowsOf(root: string, config: any, files?: string[]): Promise<Flow[]>;
export function flowsFor(cardFiles: string[], flows: Pick<Flow, 'name' | 'files' | 'page'>[]): Pick<Flow, 'name' | 'files' | 'page'>[];
export function flowLine(found: Pick<Flow, 'name' | 'page'>[]): string | null;
