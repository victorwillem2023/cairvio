import type { Colour, Helper, Team } from './roles';
import type { Guest, Mind, Voice } from './storm';

/** The colour of everybody who works along, the same in every window and in the programs that Cairvio stands on. */
export const HUES: Record<Mind | 'you' | 'found', string> = { you: '#e5ae52', dreamer: '#b9a0f2', user: '#58c3c0', doubter: '#ea9270', found: '#92929c' };
const ALL: Partial<Record<Helper | 'you', string>> = { maker: '#8fc46b', seller: '#e58fb8', ...HUES }, OWN = ['#7ab0ff', '#d8c07a', '#a5cf7a', '#d79be0', '#e0a48c', '#86c5d8'];
/** The names that stand in the file of an agent, as Cairvio shows them. */
const NAMED: Record<Colour, string> = { blue: '#7ab0ff', yellow: '#d8c07a', red: '#e8808a', purple: '#d79be0', cyan: '#86c5d8', pink: '#f0a8cf', orange: '#e0a48c', green: '#a5cf7a' };
/** One that the person made up keeps its own, also when others leave. */
export const hueOf = (by: Helper | 'you', team: Team) => ALL[by] ?? NAMED[team.find((m) => m.id === by)?.colour as Colour] ?? OWN[Math.max(0, team.filter((m) => m.id.startsWith('own-')).findIndex((m) => m.id === by)) % OWN.length]!;
/** On an ideas board, which knows the colours of who joined it. */
export const boardHue = (by: Voice | 'you' | undefined, guests: readonly Guest[] = []) => HUES[by as Mind] ?? guests.find((g) => g.id === by)?.hue ?? HUES.found;
/** The face of somebody: one letter, or two when somebody else starts with the same one. */
export const letters = (name: string, all: string[]) => { const [a, b = ''] = name; return all.filter((n) => n[0]!.toLowerCase() === a!.toLowerCase()).length > 1 ? a!.toUpperCase() + b : a!.toUpperCase(); };
