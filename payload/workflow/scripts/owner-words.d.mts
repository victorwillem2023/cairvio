import type { SaveScope } from './save-scope.mjs';
/** What the owner's message allows. `clear`: they said wait or not yet, which takes an earlier word back. */
export function saidInPrompt(prompt: unknown): { commit: boolean; push: boolean; clear: boolean; merge?: boolean; noMerge?: boolean; scope?: SaveScope };
