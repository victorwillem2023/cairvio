import type { StudioRules } from '../engine/studio-rules';
import type { StudioRule } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** Only the person's own press changes the rules of their studio. */
export function handleStudioRules(handle: Handle, rules: StudioRules, known: (project: string) => string) {
  handle('studio-rules', (project: string) => rules.now(known(project)));
  handle('studio-rule', (project: string, rule: StudioRule) => rules.set(known(project), rule));
}
