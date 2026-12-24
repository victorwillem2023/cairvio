import type { Suits, Agent, Phase, Pickable, Plans, ReadyList, Paid, Job, Who } from '../shared/types';

// Lists of who does what, ready to pick. A preset only fills in the one list; after that every line can be changed.

interface Three { strong: Pickable; mid: Pickable; small: Pickable }
const SERVICES: Paid[] = ['claude', 'codex', 'antigravity'];

/** The strong, the everyday and the small model of a service, from what it offers now. */
function threeOf(service: Agent, can: Pickable[]): Three | null {
  const all = can.filter((m) => m.agent === service);
  const named = (word: RegExp) => all.find((m) => word.test(m.id));
  const strong = service === 'claude' ? named(/opus/i) : service === 'antigravity' ? named(/carbon|pro/i) : all.find((m) => !/mini|nano|fast|spark/i.test(m.id));
  if (!strong) return null;
  const mid = (service === 'claude' ? named(/sonnet/i) : service === 'antigravity' ? named(/neon/i) : all.find((m) => m !== strong && !/mini|nano|fast|spark/i.test(m.id))) ?? strong;
  return { strong, mid, small: (service === 'claude' ? named(/haiku/i) : service === 'antigravity' ? named(/helium|flash/i) : named(/mini|nano|fast|spark/i)) ?? mid };
}

/** The presets that fit what the person has. `can` holds only what is on this computer; `isLocal` tells which of it runs here. */
export function presetsFor(plans: Plans, can: Pickable[], isLocal: (m: Pickable) => boolean): ReadyList[] {
  const cloud = can.filter((m) => !isLocal(m));
  const have = SERVICES.filter((s) => plans[s]).map((s) => ({ large: plans[s] === 'large', three: threeOf(s, cloud) })).filter((s): s is { large: boolean; three: Three } => s.three !== null)
    // the larger plan does most; the order above decides between two of the same size
    .sort((a, b) => Number(b.large) - Number(a.large));
  const main = have[0]?.three, other = have[1]?.three, own = plans.local ? can.find(isLocal) : undefined;
  const list = (steps: Record<Job, Pickable>) => (Object.entries(steps) as [Job, Pickable][]).map(([step, m]) => ({ step, ...m }));
  const out: ReadyList[] = [];
  if (main) {
    const { strong, mid, small } = main;
    out.push(
      { id: 'best', name: 'Best work', about: 'The strongest model plans and builds everything. It uses the most of your plan.', steps: list({ plan: strong, design: strong, hard: strong, build: strong, review: other?.strong ?? strong, small }) },
      { id: 'balanced', name: 'Balanced', about: 'The strongest model plans and does the creative work, and a faster one writes the code.', steps: list({ plan: strong, design: strong, hard: strong, build: mid, review: other?.strong ?? strong, small }) },
      { id: 'saving', name: 'Makes your plan last', about: other ? 'Everyday models plan and write the code, spread over your plans. The strongest does the creative and the harder work, and reviews.' : 'An everyday model plans and writes the code. The strongest does the creative and the harder work, and reviews.', steps: list({ plan: mid, design: strong, hard: strong, build: other?.mid ?? mid, review: strong, small }) },
    );
  }
  if (own) out.push({ id: 'local', name: 'Writes code on this computer', about: main ? 'Your own model writes the code and does the small jobs. Your plan is only used to plan, for creative and harder work, and to review.' : 'Your own model does everything, so nothing goes to a service.', steps: list({ plan: main?.strong ?? own, design: main?.strong ?? own, hard: main?.strong ?? own, build: own, review: main?.strong ?? own, small: own }) });
  return out;
}

/** Many files means that a mistake reaches further. */
const BIG = 400;
/** Which preset suits this project, and why. */
export function advise(presets: ReadyList[], plans: Plans, phase: Phase, files: number): Suits | null {
  const has = (id: string) => presets.some((p) => p.id === id);
  if (!has('best')) return has('local') ? { id: 'local', why: 'It is the only thing you have, and it costs nothing.' } : null;
  const large = SERVICES.some((s) => plans[s] === 'large'), big = files > BIG;
  if (phase === 'production') return large ? { id: 'best', why: 'People rely on this app, and your plan is large enough for the strongest model.' } : { id: 'balanced', why: 'People rely on this app, so the strongest model plans it. Building with it too would use up your plan fast.' };
  if (big) return { id: 'balanced', why: 'This project is big, so a good plan matters more than a fast one.' };
  if (large) return { id: 'balanced', why: 'Your plan is large enough to let the strongest model plan.' };
  return phase === 'pilot' ? { id: 'balanced', why: 'A few people use it, so the plan and the review get the strongest model.' } : { id: 'saving', why: 'Only you use it now, so you can move fast and keep your plan for later.' };
}

/** The preset that stands in the list now, if nobody changed a line of it. */
export const listInUse = (presets: ReadyList[], who: Who[]): string | undefined => presets.find((p) => p.steps.every((s) => { const w = who.find((x) => x.step === s.step); return w && !w.also && !/^(minimal|low)$/.test(w.effort ?? '') && w.agent === s.agent && (w.ref ?? w.id) === s.id; }))?.id;
