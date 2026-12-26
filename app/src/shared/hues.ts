import type { Helper, Team } from './roles';
import type { Mind } from './storm';

/** The colour of everybody who works along, the same in every window and in the programs that Cairvio stands on. */
export const HUES: Record<Mind | 'you' | 'found', string> = { you: '#e5ae52', dreamer: '#b9a0f2', user: '#58c3c0', doubter: '#ea9270', found: '#92929c' };
const ALL: Partial<Record<Helper | 'you', string>> = { maker: '#8fc46b', seller: '#e58fb8', ...HUES }, OWN = ['#7ab0ff', '#d8c07a', '#a5cf7a', '#d79be0', '#e0a48c', '#86c5d8'];
/** One that the person made up keeps its own, also when others leave. */
export const hueOf = (by: Helper | 'you', team: Team) => ALL[by] ?? OWN[Math.max(0, team.filter((m) => m.id.startsWith('own-')).findIndex((m) => m.id === by)) % OWN.length]!;
/** The face of somebody: one letter, or two when somebody else starts with the same one. */
export const letters = (name: string, all: string[]) => { const [a, b = ''] = name; return all.filter((n) => n[0]!.toLowerCase() === a!.toLowerCase()).length > 1 ? a!.toUpperCase() + b : a!.toUpperCase(); };
