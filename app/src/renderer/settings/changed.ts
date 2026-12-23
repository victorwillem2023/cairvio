import type { Force, Phase, Rules, Settings, Size } from '../../shared/types';
import { CHECKS } from '../../shared/checks';

export const FORCES: [Force, string][] = [['fail', 'Stops'], ['advise', 'Warns'], ['off', 'Off']];
/** The extra steps, as they are called in Settings. */
export const EXTRA: Record<string, string> = { pitch: 'Is it worth it?', spec: 'Written plan', designs: 'Two designs side by side', uiBoard: 'Screen drawn first', review: 'Fresh eyes', reviewAt: 'Fresh eyes on big changes', upkeep: 'Docs in the same change' };

/** What counts for a check: the person's own choice, or else what the phase says. */
export const forceOf = (rules: Rules, s: Settings, check: string, phase: Phase = rules.phase ?? 'production'): Force => rules.checks?.[check] ?? s.presets[phase].checks[check] ?? 'fail';

/** How many checks stop the work, only warn, or are off. */
export function tally(list: string[], force: (check: string) => Force): string {
  const n = (f: Force) => list.filter((c) => force(c) === f).length;
  return [n('fail') && `${n('fail')} stop you`, n('advise') && `${n('advise')} warn`, n('off') && `${n('off')} off`].filter(Boolean).join(', ');
}
export const SIZE: Record<Size, string> = { always: 'For every card', small: 'From small cards', medium: 'From medium cards', large: 'For large cards', never: 'Never' };
/** From which size of card someone who didn't build it looks for mistakes. */
export const freshEyes = ({ rules, presets }: Settings) => SIZE[(rules.process?.review ?? presets[rules.phase ?? 'production'].process.review ?? 'never') as Size] ?? SIZE.never;

/** What saving would change, in words. */
export function differences(read: Settings, now: Rules): string[] {
  const was = read.rules;
  const out: string[] = [];
  if ((was.phase ?? 'production') !== (now.phase ?? 'production')) out.push(`${{ prototype: 'Prototype', pilot: 'Pilot', production: 'Production' }[now.phase ?? 'production']} phase`);
  for (const c of new Set([...Object.keys(was.checks ?? {}), ...Object.keys(now.checks ?? {})])) {
    if (was.checks?.[c] !== now.checks?.[c]) out.push(`${CHECKS[c]?.label ?? c}: ${FORCES.find(([f]) => f === forceOf(now, read, c))![1].toLowerCase()}`);
  }
  for (const k of new Set([...Object.keys(was.process ?? {}), ...Object.keys(now.process ?? {})])) if (was.process?.[k] !== now.process?.[k]) out.push(EXTRA[k] ?? k);
  if (was.replies !== now.replies) out.push('How it talks to you');
  if (was.reach !== now.reach || was.cache !== now.cache) out.push('Which tests run');
  return out;
}
