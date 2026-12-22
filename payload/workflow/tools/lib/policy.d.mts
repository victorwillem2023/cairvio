export { dataAdvice } from './datacheck.mjs';
export function guardLoosenings(ctx: { gitOk: (...args: string[]) => string | null; base: string; readText: (path: string) => string | null; write?: (path: string, text: string) => void }): string[];
export function unacceptedLoosenings(ctx: { config: Record<string, any>; gitOk: (...args: string[]) => string | null; base: string; readText: (path: string) => string | null; write?: (path: string, text: string) => void }): string[];
export function policySteps(ctx: Record<string, any>): (false | [string, () => { ok: boolean; out?: string; note?: string }])[];
