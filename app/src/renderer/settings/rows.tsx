import type { ReactNode } from 'react';
import type { Phase, Project, Rules, Settings } from '../../shared/types';
import { Menu, type Item } from '../Menu';

export interface Edit { project: Project; read: Settings; rules: Rules; onRules: (r: Rules) => void }

/** One setting: its name, a line under it only where the name isn't enough, and the control at the right. */
export const Line = ({ name, about, inside, children }: { name: ReactNode; about?: ReactNode; /** It belongs to the heading above it. */ inside?: boolean; children?: ReactNode }) => (
  <li className={inside ? 'line-of under-head' : 'line-of'}><div className="grow"><span>{name}</span>{about && <small>{about}</small>}</div>{children}</li>
);

export const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <button type="button" className="toggle" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button>
);

/** A choice the phase already makes. The person's own one is kept apart, so going back to the phase's leaves nothing behind. */
export function Pick({ name, about, value, normal, options, onPick }: { name: string; about?: string; value: string | undefined; normal: string; options: [string, string][]; onPick: (v: string | undefined) => void }) {
  const items: Item[] = [{ value: '', label: normal, hint: 'As it is normally' }, ...options.filter(([v, l]) => l !== normal || v === value).map(([v, l]) => ({ value: v, label: l }))];
  return <Line name={<>{name}{value !== undefined && <span className="own">your choice</span>}</>} about={about}><Menu label={name} items={items} value={value ?? ''} onPick={(v) => onPick(v || undefined)} className="boxed" /></Line>;
}

/** Leaves out what is empty or as the phase says, so the file holds only what the person chose. */
export const withKey = <T extends string>(all: Record<string, T> | undefined, key: string, value: T | undefined) => {
  const { [key]: _was, ...rest } = all ?? {};
  return (value === undefined ? rest : { ...rest, [key]: value }) as Record<string, T>;
};

export const PHASES: [Phase, string, string][] = [
  ['prototype', 'Only you', 'A prototype. You move fast, and few checks stop you.'],
  ['pilot', 'A few people', 'A pilot. More checks stop a mistake before others see it.'],
  ['production', 'People rely on it', 'Production. Every check stops you until it is right.'],
];
export const nameOfPhase = (p: Phase) => ({ prototype: 'Prototype', pilot: 'Pilot', production: 'Production' })[p];
/** Whether a goes further than b. */
export const later = (a: Phase, b: Phase) => PHASES.findIndex(([p]) => p === a) > PHASES.findIndex(([p]) => p === b);
