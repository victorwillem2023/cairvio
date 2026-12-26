import { idFields } from './offers';
import type { Named } from './sounds-like';
import type { Do, Scene } from './spoken';

/** The same scene with short ids, and the way back. `t`: a thing, `g`: a place to go, `s`: a setting, `b`: a button. */
export function sameName(s: Scene): { scene: Scene; back: (d: Do) => Do } {
  const real = new Map<string, string>(), short = new Map<string, string>();
  const all = <T extends Named>(list: T[], letter: string): T[] => list.map((x, i) => { const id = `${letter}${i + 1}`; real.set(id, x.id); short.set(`${letter} ${x.id}`, id); return { ...x, id }; });
  const things = all(s.things, 't'), here = (ids: string[]) => ids.flatMap((id) => short.get(`t ${id}`) ?? []);
  const scene: Scene = { ...s, things, places: all(s.places, 'g'), roles: all(s.roles, 'a'), ...(s.staff ? { staff: all(s.staff, 'm') } : {}), ...(s.kinds ? { kinds: all(s.kinds, 'k') } : {}), ...(s.settings ? { settings: all(s.settings, 's') } : {}), ...(s.fields ? { fields: all(s.fields, 'f') } : {}), ...(s.buttons ? { buttons: all(s.buttons, 'b') } : {}), picked: here(s.picked), last: here(s.last) };
  const one = (v: unknown): unknown => (typeof v === 'string' ? real.get(v) ?? v : Array.isArray(v) ? v.map(one) : v);
  /** Only the fields that hold an id: a text is never touched. */
  const IDS = ['on', 'by', 'a', 'b', 'role', 'kind', 'what'];
  const back = (d: Do): Do => {
    if (d.do === 'use') { const o = s.offers?.find((x) => x.full === d.name), keys = o ? idFields(o) : []; return { ...d, fields: Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, keys.includes(k) ? one(v) : v])) }; }
    return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, IDS.includes(k) || (k === 'to' && (d.do === 'go' || d.do === 'into')) ? one(v) : k === 'to' && typeof v === 'object' && 'by' in v ? { by: one(v.by) } : v])) as unknown as Do;
  };
  return { scene, back };
}
