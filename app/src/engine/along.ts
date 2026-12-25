import { isAsking } from './confirming';
import type { Step } from '../shared/types';

/** Longer than this no one reads in a question, and the window has to hold it. */
const MOST = 20_000;
/** Never cut in silence: a yes to a part is no yes to the rest. */
const whole = (text: string) => (text.length > MOST ? `This is long, so only its begin and its end are shown. ${(text.length - MOST).toLocaleString('en')} characters in the middle are left out.\n\n${text.slice(0, MOST / 2)}\n\n(… left out …)\n\n${text.slice(-MOST / 2)}` : text);
const words = (v: unknown) => (typeof v === 'string' ? v : '');

/** What the person says yes to: all that goes along with the call. Only for the agent's own tools for files is the file enough. */
export function goesAlong(tool: string, input: Record<string, unknown>, s: Step): string {
  if (s.detail) return whole(s.detail);
  if (isAsking(tool) && words(input.asks)) return whole(words(input.asks));
  if (tool === 'Skill') return whole([input.skill, input.args].filter((x) => typeof x === 'string' && x).join(' '));
  // the file itself is enough for these, by its whole path: the end of it alone looks the same for a file outside the project
  if (s.kind === 'change' || s.kind === 'read') return words(input.file_path) || words(input.notebook_path) || s.label;
  if (tool === 'WebFetch' && !words(input.prompt)) return whole(words(input.url) || s.label);
  if (tool === 'WebSearch' && Object.keys(input).length === 1) return whole(words(input.query) || s.label);
  return Object.keys(input).length ? whole(JSON.stringify(input)) : s.label;
}
