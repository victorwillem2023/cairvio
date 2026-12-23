import type { VerdictLine } from './types';

export const MOST = 7;
/** Lights about the same thing, which share one when the row gets too long: first the two readings by an agent, then the two kinds of tests, then the two about the code. */
const TOGETHER: [VerdictLine['id'], VerdictLine['id']][] = [['tests', 'guards'], ['review', 'second'], ['tests', 'tried'], ['tests', 'ran'], ['shape', 'grow'], ['checks', 'reach']];
const WEIGHT: Record<VerdictLine['tone'], number> = { look: 3, busy: 2, note: 1, good: 0 };

/** The row of lights: one per line, or one for two when there are more than fit. A shared light shows the tone that needs the most attention. */
export function lightsOf(lines: VerdictLine[], most = MOST): { id: VerdictLine['id']; tone: VerdictLine['tone']; lines: VerdictLine[] }[] {
  const lights = lines.map((l) => ({ id: l.id, tone: l.tone, lines: [l] }));
  for (const [stays, joins] of TOGETHER) {
    const a = lights.find((l) => l.id === stays), b = lights.find((l) => l.id === joins);
    if (lights.length <= most || !a || !b) continue;
    a.lines.push(...b.lines);
    if (WEIGHT[b.tone] > WEIGHT[a.tone]) a.tone = b.tone;
    lights.splice(lights.indexOf(b), 1);
  }
  return lights;
}
