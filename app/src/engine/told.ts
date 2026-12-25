import type { CostRow, CostsFigure, JobsFigure, StackFigure, ViewsFigure, Wrong } from '../shared/figures';
import type { ChatBlock, ToldBlock } from '../shared/types';

// Drawings of what only an agent can tell: what advisors think, what it costs, what an app is built with, and where each step of it is done.
// One that isn't whole says something else than the agent meant, so it is taken as it is or not at all.

export const TOLD = ['views', 'costs', 'stack', 'jobs'] as const;
export const isTold = (b: ChatBlock): b is ToldBlock => (TOLD as readonly string[]).includes(b.is);
type Line = (v: unknown, most: number) => string;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const raw = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
const twice = (names: string[]) => new Set(names).size !== names.length;
/** All of them, or null when one isn't whole or there are too few or too many. */
function every<T>(v: unknown, most: number, read: (r: Record<string, unknown>) => T | null, least = 1): T[] | null {
  const all = list(v).map((x) => read(raw(x)));
  return all.length >= least && all.length <= most && !all.includes(null) ? all as T[] : null;
}
/** A sentence that is too long ends at a whole word, and shows that it goes on. */
const short = (v: unknown, most: number, line: Line) => { const all = line(v, 1000); return all.length <= most ? all : `${all.slice(0, most - 1).replace(/\s+\S*$/, '')}…`; };

function toViews(v: unknown, line: Line): ViewsFigure | null {
  const r = raw(v), options = every(r.options, 5, (o) => { const name = line(o.name, 60), says = short(o.says, 160, line); return name ? { name, ...(says ? { says } : {}) } : null; }, 2);
  if (!options) return null;
  const names = options.map((o) => o.name), advise = line(r.advise, 60), why = short(r.why, 300, line);
  const advisors = every(r.advisors, 5, (a) => {
    const role = line(a.role, 60), takes = line(a.takes, 60), sees = every(a.sees, 5, (s) => { const option = line(s.option, 60), says = short(s.says, 200, line); return names.includes(option) && says ? { option, says } : null; });
    return role && sees && !twice(sees.map((s) => s.option)) && (!takes || names.includes(takes)) ? { role, sees, ...(takes ? { takes } : {}) } : null;
  });
  return advisors && !twice(names) && !twice(advisors.map((a) => a.role)) && names.includes(advise) && why ? { options, advisors, advise, why, unsure: list(r.unsure).slice(0, 5).map((u) => short(u, 200, line)).filter(Boolean) } : null;
}

const sum = (v: unknown, least = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= least && v < 1e9 ? v : null);
function toCosts(v: unknown, line: Line): CostsFigure | null {
  const r = raw(v), money = line(r.money, 3), today = sum(r.today);
  const rows = every(r.rows, 24, (c): CostRow | null => {
    const what = short(c.what, 100, line), who = line(c.who, 40), now = sum(c.now, -1e9), later = sum(c.later, -1e9), once = sum(c.once), checked = line(c.checked, 10);
    if (!what || now === null || later === null || (c.once !== undefined && once === null)) return null;
    return { what, now, later, ...(who ? { who } : {}), ...(once ? { once } : {}), ...(/^\d{4}-\d\d-\d\d$/.test(checked) ? { checked } : {}) };
  });
  // a bill of today that can't be read would make the sum say something else
  return rows && money && (r.today === undefined || today !== null) ? { money, rows, ...(today !== null ? { today } : {}) } : null;
}

function toStack(v: unknown, line: Line): StackFigure | null {
  const r = raw(v);
  const rows = every(r.rows, 20, (x) => { const part = line(x.part, 60), choice = short(x.choice, 100, line), why = short(x.why, 260, line), until = short(x.until, 200, line); return part && choice && why ? { part, choice, why, ...(until ? { until } : {}) } : null; });
  const left = every(r.left, 10, (x) => { const what = line(x.what, 60), when = short(x.when, 200, line); return what && when ? { what, when } : null; }, 0);
  return rows && left && !twice(rows.map((x) => x.part)) ? { rows, left } : null;
}

const WRONG: Wrong[] = ['two', 'flag', 'none', 'name'];
function toJobs(v: unknown, line: Line): JobsFigure | null {
  const r = raw(v), end = short(r.end, 260, line);
  const jobs = every(r.jobs, 14, (x) => {
    const job = short(x.job, 100, line), home = list(x.home).map((h) => line(h, 60)), to = line(x.to, 60), wrong = WRONG.find((w) => w === x.wrong);
    if (!job || home.includes('') || home.length > 6 || twice(home) || (x.wrong !== undefined && !wrong)) return null;
    // what is said to be wrong has to be there to see
    if ((wrong === 'two' && home.length < 2) || (!home.length && wrong !== 'none')) return null;
    return { job, home, ...(wrong ? { wrong } : {}), ...(to ? { to } : {}) };
  }, 2);
  return jobs && end ? { jobs, end } : null;
}

export function toTold(r: Record<string, unknown>, line: Line): ToldBlock | null {
  if ('views' in r) { const views = toViews(r.views, line); return views && { is: 'views', views }; }
  if ('costs' in r) { const costs = toCosts(r.costs, line); return costs && { is: 'costs', costs }; }
  if ('stack' in r) { const stack = toStack(r.stack, line); return stack && { is: 'stack', stack }; }
  const jobs = toJobs(r.jobs, line);
  return jobs && { is: 'jobs', jobs };
}
/** Every word on it, to look for what may not be shown. */
export const saidInTold = (b: ToldBlock): string[] => { const all: string[] = [], walk = (v: unknown) => { if (typeof v === 'string') all.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(b); return all; };
