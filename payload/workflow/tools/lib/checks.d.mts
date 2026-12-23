export interface Check { name: string; command: string; when?: string[]; all?: boolean; setup?: string; ship?: boolean }
export interface Together { name: string; when: string[]; needs: string[] }
export function touchesApp(files: string[], isTest?: (f: string) => boolean, importedBy?: Map<string, Set<string>>): boolean;
export function dueChecks(checks?: Check[], changed?: string[], all?: boolean, ship?: boolean, app?: boolean): { check: Check; due: boolean; why: string }[];
export function missingPartners(rules?: Together[], changed?: string[]): { name: string; changed: string[]; needs: string[] }[];
