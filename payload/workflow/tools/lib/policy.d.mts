export { dataAdvice } from './datacheck.mjs';
export function unacceptedLoosenings(ctx: { config: Record<string, any>; gitOk: (...args: string[]) => string | null; base: string; readText: (path: string) => string | null }): string[];
export function policySteps(ctx: Record<string, any>): (false | [string, () => { ok: boolean; out?: string; note?: string }])[];
