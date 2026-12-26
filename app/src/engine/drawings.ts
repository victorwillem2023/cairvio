import { onlyShapes } from './shapes';

/** One drawing, or what is there of it. */
const DRAWING = /<svg\b[\s\S]*?(?:<\/svg>|$)/g;

/**
 * The drawing of each idea, in the order of the ideas. Asked for idea, drawing, idea, drawing, Claude sometimes writes all ideas first and then all drawings.
 * Then the first drawing belongs to the first idea, and not to the last one, which it stands under. When it can't be known whose a drawing is, nobody gets it.
 */
export function drawingsOf(ideas: string[]): string[] {
  const out = ideas.map(() => '');
  let waiting: number[] = [];
  ideas.forEach((idea, i) => {
    waiting.push(i);
    // up to its last whole shape
    const drawn = (idea.match(DRAWING) ?? []).map((svg) => onlyShapes(svg.slice(0, svg.lastIndexOf('>') + 1)));
    if (!drawn.length) return;
    if (waiting.length === 1 || waiting.length === drawn.length) waiting.forEach((w, n) => { out[w] = drawn[n]!; });
    waiting = [];
  });
  return out;
}
